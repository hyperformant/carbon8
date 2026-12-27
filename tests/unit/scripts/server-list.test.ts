import { spawnSync } from 'node:child_process';
import { createPublicKey, generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  bodyOf,
  KEY_SLOTS,
  SERVER_REF,
  servedOnly,
  serversBody,
  serversVerify,
  signingKeys,
  signList,
  signServers,
} from '../../../scripts/server-list.mjs';
import { channelKeys } from '../../../src/lib/channel-keys.js';
import { createTempDir } from '../../_shared/temp-dir.js';

const pair = (type: 'ed25519' | 'ec' = 'ed25519') => {
  const { publicKey, privateKey } =
    type === 'ec'
      ? generateKeyPairSync('ec', { namedCurve: 'P-256' })
      : generateKeyPairSync('ed25519');
  return {
    pub: publicKey.export({ type: 'spki', format: 'pem' }) as string,
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
  };
};
const ref = (name: string, v: string, c: string) =>
  `ghcr.io/hyperformant/${name}:${v}@sha256:${c.repeat(64)}`;
const digest = (c: string) => `sha256:${c.repeat(64)}`;
const A = ref('traefik', 'v3.8.3', 'a');
const B = ref('socat', '1.8.1.3', 'b');

describe('the signer runs on Node alone', () => {
  // The job that runs it holds the private keys and installs nothing.
  it('imports only node: modules and files that do the same', () => {
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const text = readFileSync(file, 'utf-8');
      expect(text, file).not.toMatch(/\bimport\s*\(|\brequire\s*\(/);
      for (const [, from] of text.matchAll(/^import\s[^;]*?from\s+'([^']+)';/gms)) {
        if (from.startsWith('node:')) continue;
        expect(from.startsWith('.'), `${file} imports ${from}`).toBe(true);
        walk(resolve(dirname(file), from));
      }
    };
    walk(resolve('scripts/server-list.mjs'));
    expect([...seen].map((f) => f.split('/').slice(-2).join('/')).sort()).toEqual([
      'lib/channel-keys.js',
      'scripts/server-list.mjs',
    ]);
  });
});

describe('serversBody', () => {
  it('is the header, then every image of every set once, sorted', () => {
    const body = serversBody([{ images: { traefik: A, socat: B } }, { images: { traefik: A } }]);
    expect(body).toBe(`carbon8-servers 1\n${B}\n${A}\n`);
  });
  it('leaves the Kubernetes set out: it stays with its cluster', () => {
    const set = { images: { traefik: A }, kubernetes: { k3s: 'v1.37.2+k3s1', kubectl: B } };
    expect(serversBody([set])).toBe(`carbon8-servers 1\n${A}\n`);
  });
  it('checks nothing itself: servedOnly decides what is signed', () => {
    expect(serversBody([{ images: { t: 'anything' } }, {}])).toBe('carbon8-servers 1\nanything\n');
  });
  it('SERVER_REF takes a two-part version, as docker-socket-proxy 3.4 was', () => {
    expect(SERVER_REF.test(ref('docker-socket-proxy', '3.4', 'c'))).toBe(true);
  });
});

describe('signServers and serversVerify', () => {
  const ours = pair();
  const body = serversBody([{ images: { traefik: A } }]);
  const signed = signServers(body, ours.key);

  it('ends the file with one sig line a key, each over the body', () => {
    expect(signed.startsWith(body)).toBe(true);
    expect(signed.slice(body.length)).toMatch(/^sig [A-Za-z0-9+/]{86}==\n$/);
    expect(bodyOf(signServers(body, [ours.key, pair().key]))).toBe(body);
    expect(bodyOf(signed)).toBe(body);
  });
  it('verifies with the key that signed, among others', () => {
    expect(serversVerify(signed, [pair().pub, ours.pub])).toBe(true);
  });
  it('verifies a list two keys signed with either public key', () => {
    const next = pair();
    const both = signServers(body, [ours.key, next.key]);
    expect(both.match(/^sig /gm)).toHaveLength(2);
    expect(serversVerify(both, [ours.pub])).toBe(true);
    expect(serversVerify(both, [next.pub])).toBe(true);
    expect(serversVerify(both, [pair().pub])).toBe(false);
  });
  it('does not verify a line added between the body and its signature', () => {
    expect(serversVerify(signed.replace('\nsig ', `\n${B}\nsig `), [ours.pub])).toBe(false);
  });
  it('does not verify with another key, a changed body, or no signature', () => {
    expect(serversVerify(signed, [pair().pub])).toBe(false);
    expect(serversVerify(signed, [])).toBe(false);
    expect(serversVerify(signed.replace('v3.8.3', 'v3.8.4'), [ours.pub])).toBe(false);
    expect(serversVerify(body, [ours.pub])).toBe(false);
    expect(serversVerify(null, [ours.pub])).toBe(false);
  });
  it('refuses a key that is not Ed25519: the server verifies no other kind', () => {
    expect(() => signServers(body, pair('ec').key)).toThrow(/not Ed25519/);
  });
  it("is what a server's openssl call accepts, and a changed body is not", () => {
    const dir = createTempDir('vc-server-list-');
    writeFileSync(join(dir, 'pub.pem'), ours.pub);
    writeFileSync(join(dir, 'body'), body);
    writeFileSync(join(dir, 'other'), body.replace('v3.8.3', 'v3.8.4'));
    writeFileSync(join(dir, 'sig'), Buffer.from(signed.slice(body.length + 4).trim(), 'base64'));
    const check = (file: string) =>
      spawnSync(
        'openssl',
        [
          'pkeyutl',
          '-verify',
          '-pubin',
          '-inkey',
          'pub.pem',
          '-rawin',
          '-in',
          file,
          '-sigfile',
          'sig',
        ],
        { cwd: dir },
      ).status;
    expect(check('body')).toBe(0);
    expect(check('other')).not.toBe(0);
  });
});

describe('servedOnly', () => {
  const body = serversBody([{ images: { traefik: A, socat: B } }]);
  it('keeps every line the registry serves under its tag', async () => {
    const asked: string[] = [];
    const out = await servedOnly(body, async (repo, tag) => {
      asked.push(`${repo}:${tag}`);
      return digest(repo.endsWith('traefik') ? 'a' : 'b');
    });
    expect(out).toEqual({ body, left: [] });
    expect(asked.sort()).toEqual(['hyperformant/socat:1.8.1.3', 'hyperformant/traefik:v3.8.3']);
  });
  it('leaves out a tag the registry gives another digest for, and says so', async () => {
    const out = await servedOnly(body, async (repo) =>
      digest(repo.endsWith('traefik') ? 'c' : 'b'),
    );
    expect(out.body).toBe(`carbon8-servers 1\n${B}\n`);
    expect(out.left).toEqual([`"${A}": the registry gives ${digest('c')}`]);
  });
  it('of two digests under one tag, keeps the one the registry gives now', async () => {
    const rebuilt = ref('socat', '1.8.1.3', 'd');
    const both = serversBody([{ images: { socat: B } }, { images: { socat: rebuilt } }]);
    const out = await servedOnly(both, async () => digest('d'));
    expect(out.body).toBe(`carbon8-servers 1\n${rebuilt}\n`);
    expect(out.left).toHaveLength(1);
  });
  it('leaves out a tag the registry does not have', async () => {
    const out = await servedOnly(body, async () => null);
    expect(out.body).toBe('carbon8-servers 1\n');
    expect(out.left).toEqual([
      `"${B}": the registry has no such tag`,
      `"${A}": the registry has no such tag`,
    ]);
  });
  it.each([
    `docker.io/library/traefik:v3.8.3@${digest('a')}`,
    'ghcr.io/hyperformant/traefik:v3.8.3',
    `ghcr.io/hyperformant/traefik:latest@${digest('a')}`,
    `${A} --privileged`,
    'rm -rf /',
  ])('leaves out %j without asking the registry: not a reference a server takes', async (bad) => {
    const asked = vi.fn(async () => digest('a'));
    const out = await servedOnly(`carbon8-servers 1\n${A}\n${bad}\n`, asked);
    expect(out.body).toBe(`carbon8-servers 1\n${A}\n`);
    expect(out.left).toEqual([`${JSON.stringify(bad)}: not a reference a server takes`]);
    expect(asked).toHaveBeenCalledTimes(1);
  });
  it('fails when the registry cannot be read: nothing is signed on a guess', async () => {
    const down = async () => {
      throw new Error('503 reading ghcr.io/hyperformant/traefik:v3.8.3');
    };
    await expect(servedOnly(body, down)).rejects.toThrow(/503/);
  });
});

describe('signingKeys', () => {
  const a = pair();
  const b = pair();
  it('signs with every held key the CLI ships', () => {
    const env = { CHANNEL_SIGNING_KEY_A: a.key, CHANNEL_SIGNING_KEY_B: b.key };
    expect(signingKeys(env, [a.pub, b.pub])).toEqual({ keys: [a.key, b.key], skipped: [] });
  });
  it('skips, by name, a key whose public half is not shipped yet', () => {
    const env = { CHANNEL_SIGNING_KEY_A: a.key, CHANNEL_SIGNING_KEY_B: b.key };
    expect(signingKeys(env, [a.pub])).toEqual({
      keys: [a.key],
      skipped: ['CHANNEL_SIGNING_KEY_B'],
    });
  });
  it('reads no other variable, and an empty secret is no key', () => {
    const env = { CHANNEL_SIGNING_KEY_A: '', CHANNEL_SIGNING_KEY: a.key };
    expect(signingKeys(env, [a.pub])).toEqual({ keys: [], skipped: [] });
    expect(KEY_SLOTS).toEqual(['CHANNEL_SIGNING_KEY_A', 'CHANNEL_SIGNING_KEY_B']);
  });
});

describe('signList', () => {
  const ours = pair();
  const lists = () => {
    const dir = createTempDir('vc-sign-list-');
    writeFileSync(join(dir, 'channel.json'), JSON.stringify({ schema: 1, images: { socat: B } }));
    writeFileSync(
      join(dir, 'lines.json'),
      JSON.stringify({ schema: 2, sets: [{ images: { traefik: A }, kubernetes: { kubectl: B } }] }),
    );
    return dir;
  };
  const digestOf = async (repo: string) => digest(repo.endsWith('traefik') ? 'a' : 'b');
  const quiet = { log: () => {}, digestOf };

  it('writes the images of both lists, signed, with what the registry serves', async () => {
    const dir = lists();
    const env = { CHANNEL_SIGNING_KEY_A: ours.key };
    expect(await signList(dir, { ...quiet, env, shipped: [ours.pub] })).toBe(true);
    const text = readFileSync(join(dir, 'servers.txt'), 'utf-8');
    expect(bodyOf(text)).toBe(`carbon8-servers 1\n${B}\n${A}\n`);
    expect(serversVerify(text, [ours.pub])).toBe(true);
  });
  it('leaves out, and names, a line the registry does not serve', async () => {
    const dir = lists();
    const notes: string[] = [];
    await signList(dir, {
      env: { CHANNEL_SIGNING_KEY_A: ours.key },
      shipped: [ours.pub],
      digestOf: async (repo) => (repo.endsWith('traefik') ? digest('a') : null),
      log: (line) => notes.push(line),
    });
    expect(bodyOf(readFileSync(join(dir, 'servers.txt'), 'utf-8'))).toBe(
      `carbon8-servers 1\n${A}\n`,
    );
    expect(notes).toEqual([`note: servers.txt leaves out "${B}": the registry has no such tag`]);
  });
  it('writes nothing, and passes, while the CLI ships no key', async () => {
    const dir = lists();
    expect(await signList(dir, { ...quiet, env: {}, shipped: [] })).toBe(false);
    expect(
      await signList(dir, { ...quiet, env: { CHANNEL_SIGNING_KEY_A: ours.key }, shipped: [] }),
    ).toBe(false);
    expect(existsSync(join(dir, 'servers.txt'))).toBe(false);
  });
  it('fails when servers accept a key and the job holds none of them', async () => {
    const dir = lists();
    const held = { CHANNEL_SIGNING_KEY_A: pair().key };
    await expect(signList(dir, { ...quiet, env: {}, shipped: [ours.pub] })).rejects.toThrow(
      /holds none/,
    );
    await expect(signList(dir, { ...quiet, env: held, shipped: [ours.pub] })).rejects.toThrow(
      /holds none/,
    );
    expect(existsSync(join(dir, 'servers.txt'))).toBe(false);
  });
  it('never prints a key', async () => {
    const dir = lists();
    const notes: string[] = [];
    const env = { CHANNEL_SIGNING_KEY_A: ours.key, CHANNEL_SIGNING_KEY_B: pair().key };
    await signList(dir, { env, shipped: [ours.pub], digestOf, log: (line) => notes.push(line) });
    expect(notes).toEqual([
      'note: CHANNEL_SIGNING_KEY_B is not a key the CLI ships yet, not signing with it',
    ]);
  });
  it('every key the CLI ships is an Ed25519 public key, one a signing secret at most', () => {
    const shipped = channelKeys();
    expect(shipped.length).toBeGreaterThan(0);
    expect(shipped.length).toBeLessThanOrEqual(KEY_SLOTS.length);
    expect(new Set(shipped).size).toBe(shipped.length);
    for (const pem of shipped) expect(createPublicKey(pem).asymmetricKeyType).toBe('ed25519');
  });
});
