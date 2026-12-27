/**
 * The updater a server runs, as shipped, with compose, docker and curl
 * replaced by recording stubs. openssl, awk and flock are the real ones.
 * The real Traefik run is tests/integration/docker/self-update.test.ts.
 */
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { serversBody, signServers } from '../../../scripts/server-list.mjs';
import { selfUpdateScript } from '../../../src/lib/self-update.js';
import { createTempDir } from '../../_shared/temp-dir.js';

const pair = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    pub: publicKey.export({ type: 'spki', format: 'pem' }) as string,
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
  };
};
const OURS = pair();
const digest = (c: string) => `sha256:${c.repeat(64)}`;
const traefik = (v: string, c: string) => `ghcr.io/hyperformant/traefik:${v}@${digest(c)}`;
const proxy = (v: string, c: string) =>
  `ghcr.io/hyperformant/docker-socket-proxy:${v}@${digest(c)}`;
const RUNNING = traefik('v3.8.1', '1');
const PROXY = proxy('v0.5.0', '2');

let dir: string;
let stub: string;

const exe = (path: string, body: string) => {
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
};
const read = (name: string) =>
  existsSync(join(stub, name)) ? readFileSync(join(stub, name), 'utf-8') : '';
const dotenv = () => readFileSync(join(dir, 'project', '.env'), 'utf-8');

beforeEach(() => {
  dir = createTempDir('vc-self-update-');
  stub = join(dir, 'stub');
  for (const d of ['project', 'stub', 'bin', 'keys', 'state']) mkdirSync(join(dir, d));
  writeFileSync(join(dir, 'keys', '1.pem'), OURS.pub);
  writeFileSync(
    join(dir, 'project', '.env'),
    `# kept\nDOMAIN=app.example.com\nTRAEFIK_IMAGE=${RUNNING}\nDOCKER_SOCKET_PROXY_IMAGE=${PROXY}\nSECRET="a b"\n`,
  );
  chmodSync(join(dir, 'project', '.env'), 0o600);
  // What a service runs is the shell's value when set, .env's otherwise, as Compose reads it.
  exe(
    join(dir, 'project', 'vc-compose'),
    [
      `echo "T=\${TRAEFIK_IMAGE:-} P=\${DOCKER_SOCKET_PROXY_IMAGE:-} $*" >> ${stub}/calls`,
      'case "$1" in',
      '  ps) echo cid ;;',
      `  pull) ! grep -qxF "\${TRAEFIK_IMAGE:-}\${DOCKER_SOCKET_PROXY_IMAGE:-}" ${stub}/unpullable 2>/dev/null ;;`,
      '  up)',
      '    for last; do :; done',
      '    case "$last" in traefik) key=TRAEFIK_IMAGE; now=$TRAEFIK_IMAGE ;; *) key=DOCKER_SOCKET_PROXY_IMAGE; now=$DOCKER_SOCKET_PROXY_IMAGE ;; esac',
      '    [ -n "$now" ] || now=$(sed -n "s/^$key=//p" "$(dirname "$0")/.env")',
      `    echo "$now" > ${stub}/up-$last ;;`,
      'esac',
    ].join('\n'),
  );
  exe(join(dir, 'bin', 'docker'), 'echo "true false 2026-01-01T00:00:00Z"');
  exe(join(dir, 'bin', 'pgrep'), `[ -e ${stub}/deploying ]`);
  // 200 unless a service is up on an image named in `broken`.
  exe(
    join(dir, 'bin', 'curl'),
    `echo "$*" >> ${stub}/curl\nif cat ${stub}/up-* 2>/dev/null | grep -qxFf ${stub}/broken 2>/dev/null; then printf 502; else printf 200; fi`,
  );
});

function run(list: string | null, env: Record<string, string> = {}) {
  const source = join(dir, 'servers.txt');
  if (list !== null) writeFileSync(source, list);
  const script = selfUpdateScript().replace(
    /^PATH=.*$/m,
    `PATH=${join(dir, 'bin')}:/usr/bin:/bin; export PATH`,
  );
  const r = spawnSync('sh', ['-s', '--', join(dir, 'project')], {
    input: script,
    encoding: 'utf-8',
    env: {
      CARBON8_UPDATE_SOURCE: source,
      CARBON8_UPDATE_KEYS: join(dir, 'keys'),
      CARBON8_UPDATE_STATE: join(dir, 'state'),
      CARBON8_UPDATE_WAIT: '1',
      CARBON8_UPDATE_SETTLE: '0',
      ...env,
    },
  });
  return { status: r.status, out: r.stdout + r.stderr };
}
const signed = (refs: string[], key = OURS.key) =>
  signServers(serversBody([{ images: Object.fromEntries(refs.map((r, i) => [i, r])) }]), key);
const ups = () =>
  read('calls')
    .split('\n')
    .filter((l) => / up /.test(l));

describe('the updater: what it accepts', () => {
  it('does nothing with a list no accepted key signed, and fails', () => {
    const r = run(signed([traefik('v3.8.3', '3')], pair().key));
    expect(r.status, r.out).toBe(1);
    expect(r.out).toContain('signature does not verify');
    expect(read('calls')).toBe('');
    expect(dotenv()).toContain(`TRAEFIK_IMAGE=${RUNNING}\n`);
  });

  it('does nothing with a signed list whose body was changed', () => {
    const list = signed([traefik('v3.8.3', '3')]).replace('v3.8.3', 'v3.8.4');
    expect(run(list).status).toBe(1);
    expect(read('calls')).toBe('');
  });

  it('does nothing with a list that has no signature line', () => {
    expect(run(serversBody([{ images: { t: traefik('v3.8.3', '3') } }])).status).toBe(1);
    expect(read('calls')).toBe('');
  });

  it('accepts a second key it holds', () => {
    const next = pair();
    writeFileSync(join(dir, 'keys', '2.pem'), next.pub);
    const r = run(signed([traefik('v3.8.3', '3')], next.key));
    expect(r.status, r.out).toBe(0);
    expect(dotenv()).toContain(`TRAEFIK_IMAGE=${traefik('v3.8.3', '3')}\n`);
  });

  it.each([
    ['first', (other: string) => [OURS.key, other]],
    ['last', (other: string) => [other, OURS.key]],
  ])('accepts a list two keys signed when its own is %s: a key being replaced', (_, keys) => {
    const body = serversBody([{ images: { t: traefik('v3.8.3', '3') } }]);
    const r = run(signServers(body, keys(pair().key)));
    expect(r.status, r.out).toBe(0);
    expect(dotenv()).toContain(`TRAEFIK_IMAGE=${traefik('v3.8.3', '3')}\n`);
  });

  it('takes no line written after the signatures', () => {
    const list = `${signed([traefik('v3.8.2', '3')])}${traefik('v3.8.9', '9')}\n`;
    const r = run(list);
    expect(r.status, r.out).toBe(0);
    expect(dotenv()).toContain(`TRAEFIK_IMAGE=${traefik('v3.8.2', '3')}\n`);
  });

  it('does nothing when a line was added between the body and its signature', () => {
    const list = signed([traefik('v3.8.2', '3')]).replace(
      '\nsig ',
      `\n${traefik('v3.8.9', '9')}\nsig `,
    );
    expect(run(list).status).toBe(1);
    expect(read('calls')).toBe('');
  });

  it('leaves the server alone when the list is not reachable', () => {
    const r = run(null);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain('not reachable');
  });

  it('reads the list over https only, at most 64 KiB, with a time limit', () => {
    const script = selfUpdateScript();
    expect(script).toContain("--proto '=https' --max-time 30 --max-filesize 65536");
    expect(script).toContain(
      'https://raw.githubusercontent.com/hyperformant/carbon8/channel/servers.txt',
    );
  });
});

describe('the updater: what it takes from a signed list', () => {
  it('takes the newest patch of its own minor', () => {
    const r = run(
      signed([traefik('v3.8.2', 'a'), traefik('v3.8.10', 'b'), traefik('v3.8.3', 'c')]),
    );
    expect(r.status, r.out).toBe(0);
    expect(dotenv()).toBe(
      `# kept\nDOMAIN=app.example.com\nTRAEFIK_IMAGE=${traefik('v3.8.10', 'b')}\nDOCKER_SOCKET_PROXY_IMAGE=${PROXY}\nSECRET="a b"\n`,
    );
    expect(read('up-traefik').trim()).toBe(traefik('v3.8.10', 'b'));
    expect(read('../state/history')).toMatch(/Z updated traefik \S+v3\.8\.10@/);
  });

  it('leaves docker-socket-proxy alone: nothing here can tell whether it still works', () => {
    const r = run(signed([proxy('v0.5.1', 'd')]));
    expect(r.status, r.out).toBe(0);
    expect(read('calls')).toBe('');
    expect(dotenv()).toContain(`DOCKER_SOCKET_PROXY_IMAGE=${PROXY}\n`);
  });

  it('keeps the mode of .env', () => {
    run(signed([traefik('v3.8.3', 'c')]));
    const mode = spawnSync('stat', ['-c', '%a', join(dir, 'project', '.env')], {
      encoding: 'utf-8',
    });
    expect(mode.stdout.trim()).toBe('600');
  });

  it('restarts one service only, and nothing it depends on', () => {
    run(signed([traefik('v3.8.3', 'c')]));
    expect(ups()).toEqual([`T=${traefik('v3.8.3', 'c')} P= up -d --no-deps traefik`]);
  });

  it.each([
    ['a new minor', traefik('v3.9.0', 'a')],
    ['a new major', traefik('v4.0.0', 'a')],
    ['a lower version', traefik('v3.8.0', 'a')],
    ['the version it runs, on another digest', traefik('v3.8.1', 'a')],
  ])('does not take %s', (_, ref) => {
    const r = run(signed([ref]));
    expect(r.status, r.out).toBe(0);
    expect(read('calls')).toBe('');
    expect(dotenv()).toContain(`TRAEFIK_IMAGE=${RUNNING}\n`);
  });

  it.each([
    ['another registry', `docker.io/library/traefik:v3.8.3@${digest('a')}`],
    ['another repository of ours', `ghcr.io/hyperformant/traefik-next:v3.8.3@${digest('a')}`],
    ['no digest', 'ghcr.io/hyperformant/traefik:v3.8.3'],
    ['a short digest', 'ghcr.io/hyperformant/traefik:v3.8.3@sha256:abc'],
    ['a tag that is not a version', `ghcr.io/hyperformant/traefik:latest@${digest('a')}`],
    ['text after the reference', `${traefik('v3.8.3', 'a')} --privileged`],
    ['a shell command', `ghcr.io/hyperformant/traefik:v3.8.3@${digest('a')};touch /tmp/x`],
  ])('does not take a line with %s, even signed', (_, line) => {
    const body = `carbon8-servers 1\n${line}\n`;
    const r = run(signServers(body, OURS.key));
    expect(r.status, r.out).toBe(0);
    expect(read('calls')).toBe('');
  });

  it('does not move an image the project set itself', () => {
    const own = `registry.example.com/traefik:v3.8.1@${digest('1')}`;
    writeFileSync(join(dir, 'project', '.env'), `TRAEFIK_IMAGE=${own}\n`);
    run(signed([traefik('v3.8.3', 'c')]));
    expect(read('calls')).toBe('');
  });

  it('does not read a list of another format', () => {
    const r = run(signServers(`carbon8-servers 2\n${traefik('v3.8.3', 'c')}\n`, OURS.key));
    expect(r.status, r.out).toBe(0);
    expect(read('calls')).toBe('');
  });
});

describe('the updater: when it leaves the server alone', () => {
  const list = () => signed([traefik('v3.8.3', 'c')]);

  it('is off with CARBON8_SELF_UPDATE=off in .env', () => {
    writeFileSync(join(dir, 'project', '.env'), `${dotenv()}CARBON8_SELF_UPDATE=off\n`);
    const r = run(list());
    expect(r.status, r.out).toBe(0);
    expect(read('calls')).toBe('');
  });

  it('waits while a deploy is running', () => {
    writeFileSync(join(stub, 'deploying'), '');
    expect(run(list()).out).toContain('a deploy is running');
    expect(read('calls')).toBe('');
  });

  it('changes nothing when the app is not answering before', () => {
    writeFileSync(join(stub, 'up-traefik'), `${RUNNING}\n`);
    writeFileSync(join(stub, 'broken'), `${RUNNING}\n`);
    const r = run(list());
    expect(r.status, r.out).toBe(0);
    expect(ups()).toEqual([]);
  });

  it('changes nothing when the image cannot be pulled', () => {
    writeFileSync(join(stub, 'unpullable'), `${traefik('v3.8.3', 'c')}\n`);
    const r = run(list());
    expect(r.status, r.out).toBe(0);
    expect(ups()).toEqual([]);
    expect(existsSync(join(dir, 'state', 'failed'))).toBe(false);
  });

  it('asks the app through Traefik on this server, by the project domain', () => {
    run(list());
    expect(read('curl')).toContain(
      '--resolve app.example.com:443:127.0.0.1 https://app.example.com:443/api/health',
    );
  });
});

describe('the updater: going back', () => {
  const bad = traefik('v3.8.3', 'c');

  it('goes back to the image it ran when the app stops answering, and fails', () => {
    writeFileSync(join(stub, 'broken'), `${bad}\n`);
    const r = run(signed([bad]));
    expect(r.status, r.out).toBe(1);
    expect(ups()).toEqual([`T=${bad} P= up -d --no-deps traefik`, 'T= P= up -d --no-deps traefik']);
    expect(read('up-traefik').trim()).toBe(RUNNING);
    expect(dotenv()).toContain(`TRAEFIK_IMAGE=${RUNNING}\n`);
    expect(read('../state/history')).toMatch(/Z went-back traefik /);
  });

  it('does not try that version again, and takes the one after it', () => {
    writeFileSync(join(stub, 'broken'), `${bad}\n`);
    run(signed([bad]));
    writeFileSync(join(stub, 'calls'), '');
    const again = run(signed([bad]));
    expect(again.status, again.out).toBe(0);
    expect(read('calls')).toBe('');
    const fixed = traefik('v3.8.4', 'd');
    expect(run(signed([bad, fixed])).status).toBe(0);
    expect(dotenv()).toContain(`TRAEFIK_IMAGE=${fixed}\n`);
  });

  it('leaves .env alone when a deploy wrote it during the update', () => {
    const deployed = traefik('v3.8.5', 'e');
    // The deploy's .env lands while the updater waits for the new image to settle.
    exe(
      join(dir, 'bin', 'docker'),
      `sed -i 's|^TRAEFIK_IMAGE=.*|TRAEFIK_IMAGE=${deployed}|' ${join(dir, 'project', '.env')}\necho "true false 2026-01-01T00:00:00Z"`,
    );
    const r = run(signed([traefik('v3.8.3', 'c')]));
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain('.env changed during the update');
    expect(dotenv()).toContain(`TRAEFIK_IMAGE=${deployed}\n`);
  });
});
