/**
 * servers.txt: the list a server reads to update itself, and its signatures.
 *
 *   node scripts/server-list.mjs sign <directory of channel.json and lines.json>
 *
 * A server's updater (carbon/cloud-init/_self-update.sh) is a few lines of sh,
 * so its list is flat: a header, one image reference a line, then one `sig`
 * line a signing key, each over every byte before the first of them. The
 * references are the `images` of every published set. A Kubernetes set stays
 * with its cluster, so it is not here.
 *
 * This file and what it imports use Node's own modules only. The job that
 * runs it holds the private keys, so it installs no package
 * (tests/unit/scripts/server-list.test.ts walks the imports).
 *
 * Why: docs/decisions/2026-12-26-a-server-updates-itself-from-a-signed-list.md
 */
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { channelKeys } from '../src/lib/channel-keys.js';

export const SERVERS_FILE = 'servers.txt';
export const SERVERS_HEADER = 'carbon8-servers 1';
/** The secrets the job may hold: two, so a key is replaced with both signing for a while. */
export const KEY_SLOTS = Object.freeze(['CHANNEL_SIGNING_KEY_A', 'CHANNEL_SIGNING_KEY_B']);

/** Our own packages, a numeric version, a digest. The updater's awk holds the same grammar. */
export const SERVER_REF =
  /^ghcr\.io\/hyperformant\/([a-z0-9][a-z0-9-]*):(v?[0-9]+(?:\.[0-9]+)+)@(sha256:[0-9a-f]{64})$/;

/**
 * The header and every image of every set, once, sorted. Not yet checked:
 * servedOnly decides which lines are signed.
 * @param {Array<{ images?: Record<string, unknown> }>} sets
 * @returns {string}
 */
export function serversBody(sets) {
  const refs = sets.flatMap((set) => Object.values(set?.images ?? {})).map(String);
  return `${[SERVERS_HEADER, ...[...new Set(refs)].sort()].join('\n')}\n`;
}

/**
 * The signed bytes of a servers.txt: everything before its first `sig` line.
 * Null when it has none.
 * @param {string | null} text
 * @returns {string | null}
 */
export function bodyOf(text) {
  if (text?.startsWith('sig ')) return '';
  const at = text?.indexOf('\nsig ') ?? -1;
  return at === -1 ? null : text.slice(0, at + 1);
}

/**
 * The body with only the lines our registry serves now: the tag gives that
 * digest. The lists on the channel branch are what this signs from, so a line
 * someone wrote there by hand (a new tag on an old digest) would otherwise be
 * signed; the registry takes a different credential to write. A tag its maker
 * built again leaves its older digest in an older set: that line is left out
 * too, and a server takes the build the tag gives.
 * @param {string} body
 * @param {(repo: string, tag: string) => Promise<string | null>} digestOf the tag's linux/amd64 digest, null when the registry has no such tag
 * @returns {Promise<{ body: string, left: string[] }>} `left` is what was left out, each with why
 */
export async function servedOnly(body, digestOf) {
  const [header, ...refs] = body.split('\n').filter(Boolean);
  const served = await Promise.all(
    refs.map(async (ref) => {
      const [, name, tag, digest] = ref.match(SERVER_REF) ?? [];
      return name ? { ref, digest, now: await digestOf(`hyperformant/${name}`, tag) } : { ref };
    }),
  );
  const keep = served.filter(({ digest, now }) => digest && now === digest);
  const why = ({ digest, now }) => {
    if (!digest) return 'not a reference a server takes';
    return now ? `the registry gives ${now}` : 'the registry has no such tag';
  };
  return {
    body: `${[header, ...keep.map(({ ref }) => ref)].join('\n')}\n`,
    left: served
      .filter((line) => !keep.includes(line))
      .map((line) => `${JSON.stringify(line.ref)}: ${why(line)}`),
  };
}

/**
 * @param {string} body
 * @param {string | string[]} privateKeyPems Ed25519 private keys
 * @returns {string} the file: the body, then one `sig` line a key
 */
export function signServers(body, privateKeyPems) {
  const sigs = [privateKeyPems].flat().map((pem) => {
    const key = createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('a signing key is not Ed25519');
    return `sig ${sign(null, Buffer.from(body), key).toString('base64')}\n`;
  });
  return body + sigs.join('');
}

/**
 * Whether one of the keys signed the file. What the updater's openssl calls decide.
 * @param {string | null} text
 * @param {string[]} publicKeyPems
 * @returns {boolean}
 */
export function serversVerify(text, publicKeyPems) {
  const body = bodyOf(text);
  if (body === null) return false;
  const sigs = text
    .slice(body.length)
    .split('\n')
    .filter((line) => line.startsWith('sig '))
    .map((line) => Buffer.from(line.slice(4), 'base64'));
  return sigs.some((sig) =>
    publicKeyPems.some((pem) => verify(null, Buffer.from(body), createPublicKey(pem), sig)),
  );
}

/**
 * The private keys to sign with: every one given whose public half the CLI
 * ships. A key servers do not accept yet (its public half is still on its way
 * to main) is skipped and named.
 * @param {Record<string, string | undefined>} env
 * @param {string[]} shipped PEM public keys
 * @returns {{ keys: string[], skipped: string[] }}
 */
export function signingKeys(env, shipped) {
  const der = (key) => createPublicKey(key).export({ type: 'spki', format: 'der' });
  const accepted = shipped.map((pem) => der(pem));
  const held = KEY_SLOTS.filter((slot) => env[slot]);
  const ours = (slot) => accepted.some((pub) => pub.equals(der(createPrivateKey(env[slot]))));
  return {
    keys: held.filter(ours).map((slot) => env[slot]),
    skipped: held.filter((slot) => !ours(slot)),
  };
}

const MANIFEST_TYPES = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

/**
 * What ghcr.io serves under a tag for linux/amd64: the child of an index, or
 * the manifest itself. Null when there is no such tag.
 * @param {string} repo
 * @param {string} tag
 * @returns {Promise<string | null>}
 */
async function ghcrDigest(repo, tag) {
  const get = async (url, headers = {}) => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
    if (!res.ok && res.status !== 404) throw new Error(`${res.status} reading ${url}`);
    return res;
  };
  const { token } = await (await get(`https://ghcr.io/token?scope=repository:${repo}:pull`)).json();
  const res = await get(`https://ghcr.io/v2/${repo}/manifests/${tag}`, {
    Authorization: `Bearer ${token}`,
    Accept: MANIFEST_TYPES,
  });
  if (res.status === 404) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  const { manifests } = JSON.parse(bytes.toString('utf8'));
  if (!manifests) return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  const child = manifests.find(
    (m) => m.platform?.os === 'linux' && m.platform?.architecture === 'amd64',
  );
  return child?.digest ?? null;
}

/**
 * Writes <dir>/servers.txt from the two lists beside it.
 * @param {string} dir
 * @param {{ env?: Record<string, string | undefined>, shipped?: string[], digestOf?: typeof ghcrDigest, log?: (line: string) => void }} [o]
 * @returns {Promise<boolean>} whether a list was written
 */
export async function signList(dir, o = {}) {
  const { env = process.env, shipped = channelKeys(), digestOf = ghcrDigest } = o;
  const log = o.log ?? ((line) => process.stdout.write(`${line}\n`));
  const { keys, skipped } = signingKeys(env, shipped);
  for (const slot of skipped) log(`note: ${slot} is not a key the CLI ships yet, not signing with it`);
  if (keys.length === 0) {
    if (shipped.length > 0) throw new Error('servers accept a key and this job holds none of them');
    log('note: the CLI ships no key, so there is no servers.txt');
    return false;
  }
  const read = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
  const sets = [read('channel.json'), ...(read('lines.json').sets ?? [])];
  const { body, left } = await servedOnly(serversBody(sets), digestOf);
  for (const line of left) log(`note: servers.txt leaves out ${line}`);
  const signed = signServers(body, keys);
  if (!serversVerify(signed, shipped)) throw new Error('the signature does not verify');
  writeFileSync(join(dir, SERVERS_FILE), signed);
  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [command, dir] = process.argv.slice(2);
  if (command !== 'sign' || !dir) {
    throw new Error('usage: server-list.mjs sign <directory of channel.json and lines.json>');
  }
  await signList(dir);
}
