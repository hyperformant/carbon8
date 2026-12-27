/**
 * The updater a server runs, against a real Traefik: it moves to the next
 * patch on a signed list, and goes back when the app stops answering.
 * `.github/workflows/docker-newest.yml` runs it with the Traefik the channel
 * is about to publish (VC_TRAEFIK_IMAGE). One image plays every part, under
 * higher patch numbers: Docker runs the digest, the updater compares the tag.
 *
 * Without VC_TRAEFIK_IMAGE the image is the bundled one from its upstream, so
 * nothing has to be published first, and for that run only the registry the
 * updater accepts is swapped for the upstream's. The unit tests hold the
 * shipped rule. Everything is named vctest-* and removed in afterAll.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signServers } from '../../../scripts/server-list.mjs';
import { TRAEFIK_MIRROR } from '../../../src/lib/images.js';
import { selfUpdateScript } from '../../../src/lib/self-update.js';
import { upstreamRef } from '../../_shared/local-images.js';

const describeDocker = process.env.DOCKER_INTEGRATION === 'true' ? describe : describe.skip;

const PROJECT = `vctest-selfupdate-${process.pid}`;
const offered = process.env.VC_TRAEFIK_IMAGE;
const FROM = offered || upstreamRef(TRAEFIK_MIRROR);
const REF = /^(.+\/)([^/:]+):(v?[0-9.]+)@(sha256:[0-9a-f]{64})$/;
/** The same image under a patch number `by` higher. */
const later = (ref: string, by: number) => {
  const [, registry, name, version, digest] = ref.match(REF) ?? [];
  const parts = version.split('.');
  parts[parts.length - 1] = String(Number(parts.at(-1)) + by);
  return `${registry}${name}:${parts.join('.')}@${digest}`;
};
const TO = later(FROM, 2);
// A patch number of its own: this test's vc-compose stops the app while it is
// up, which is what a patch that breaks routing looks like.
const BROKEN = later(FROM, 1);
/** The shipped updater; with no offered image, taking the upstream's registry for ours. */
const updater = () => {
  const script = selfUpdateScript();
  if (offered) return script;
  const registry = (FROM.match(REF)?.[1] ?? '').replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  const ours = /\/\^\S+?(?=\[a-z0-9\]\[a-z0-9-\]\*:)/;
  expect(script).toMatch(ours);
  return script.replace(ours, `/^${registry}`);
};
const BUSYBOX =
  'busybox:1.36@sha256:73aaf090f3d85aa34ee199857f03fa3a95c8ede2ffd4cc2cdb5b94e566b11662';

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

describeDocker('self-update on a real Traefik', () => {
  let dir = '';
  let port = 0;
  let key = '';
  const docker = (args: string[]) =>
    execFileSync('docker', args, { cwd: dir, encoding: 'utf-8', stdio: 'pipe' });
  const compose = (args: string[]) => docker(['compose', '-p', PROJECT, ...args]);
  const running = () =>
    docker(['inspect', '-f', '{{.Config.Image}}', compose(['ps', '-q', 'traefik']).trim()]).trim();
  const dotenv = () => readFileSync(join(dir, '.env'), 'utf-8');
  const health = () =>
    spawnSync(
      'curl',
      [
        '-ks',
        '-o',
        '/dev/null',
        '-m',
        '5',
        '-w',
        '%{http_code}',
        `https://localhost:${port}/api/health`,
      ],
      { encoding: 'utf-8' },
    ).stdout;
  const update = (refs: string[]) => {
    writeFileSync(
      join(dir, 'servers.txt'),
      signServers(`carbon8-servers 1\n${refs.join('\n')}\n`, key),
    );
    const r = spawnSync('sh', ['-s', '--', dir], {
      input: updater(),
      encoding: 'utf-8',
      env: {
        CARBON8_UPDATE_SOURCE: join(dir, 'servers.txt'),
        CARBON8_UPDATE_KEYS: join(dir, 'keys'),
        CARBON8_UPDATE_STATE: join(dir, 'state'),
        CARBON8_UPDATE_PORT: String(port),
        CARBON8_UPDATE_WAIT: '10',
        CARBON8_UPDATE_SETTLE: '3',
        HOME: process.env.HOME ?? '',
        DOCKER_HOST: process.env.DOCKER_HOST ?? '',
      },
    });
    return { status: r.status, out: r.stdout + r.stderr };
  };

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'vc-selfupdate-'));
    port = await freePort();
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    key = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
    for (const d of ['keys', 'state', 'dynamic']) mkdirSync(join(dir, d));
    writeFileSync(join(dir, 'keys', '1.pem'), publicKey.export({ type: 'spki', format: 'pem' }));
    writeFileSync(join(dir, '.env'), `TRAEFIK_IMAGE=${FROM}\nPORT=${port}\n`);
    writeFileSync(
      join(dir, 'dynamic', 'routes.yml'),
      JSON.stringify({
        http: {
          routers: {
            app: { rule: 'Host(`localhost`)', entryPoints: ['websecure'], service: 'app', tls: {} },
          },
          services: { app: { loadBalancer: { servers: [{ url: 'http://app:3000' }] } } },
        },
      }),
    );
    writeFileSync(
      join(dir, 'docker-compose.yml'),
      JSON.stringify({
        services: {
          traefik: {
            image: '$TRAEFIK_IMAGE',
            command: [
              '--providers.file.directory=/etc/traefik/dynamic',
              '--entrypoints.websecure.address=:443',
            ],
            ports: ['127.0.0.1:$PORT:443'],
            volumes: ['./dynamic:/etc/traefik/dynamic:ro'],
          },
          app: {
            image: BUSYBOX,
            command: [
              'sh',
              '-c',
              'mkdir -p /tmp/api && echo ok > /tmp/api/health && exec httpd -f -p 3000 -h /tmp',
            ],
            stop_grace_period: '1s',
          },
        },
      }),
    );
    // The server's vc-compose, plus the one fault this test injects.
    writeFileSync(
      join(dir, 'vc-compose'),
      [
        'cd "$(dirname "$0")"',
        `dc() { docker compose -p ${PROJECT} "$@"; }`,
        'dc "$@" || exit $?',
        'if [ "$1" = up ]; then',
        `  if [ "\${TRAEFIK_IMAGE:-}" = "${BROKEN}" ]; then dc stop app; else dc start app; fi`,
        'fi',
        '',
      ].join('\n'),
    );
    chmodSync(join(dir, 'vc-compose'), 0o755);
    compose(['up', '-d', '--quiet-pull']);
    for (let i = 0; i < 30 && health() !== '200'; i++) {
      await new Promise((r) => setTimeout(r, 1000));
    }
    expect(health()).toBe('200');
  }, 180_000);

  afterAll(() => {
    if (!dir) return;
    try {
      compose(['down', '-v', '--remove-orphans']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('goes back to the patch it ran when the app stops answering on the new one', () => {
    const r = update([BROKEN]);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toContain('going back');
    expect(running()).toBe(FROM);
    expect(dotenv()).toContain(`TRAEFIK_IMAGE=${FROM}\n`);
    expect(health()).toBe('200');
    expect(readFileSync(join(dir, 'state', 'failed'), 'utf-8')).toBe(`${BROKEN}\n`);
  }, 120_000);

  it('moves to the newest listed patch, and the app answers on it', () => {
    const r = update([BROKEN, TO]);
    expect(r.status, r.out).toBe(0);
    expect(running()).toBe(TO);
    expect(dotenv()).toContain(`TRAEFIK_IMAGE=${TO}\n`);
    expect(health()).toBe('200');
    expect(readFileSync(join(dir, 'state', 'history'), 'utf-8')).toContain(`updated traefik ${TO}`);
  }, 120_000);

  it('does nothing on the next run', () => {
    const before = compose(['ps', '-q', 'traefik']).trim();
    const r = update([BROKEN, TO]);
    expect(r.status, r.out).toBe(0);
    expect(compose(['ps', '-q', 'traefik']).trim()).toBe(before);
  }, 60_000);
});
