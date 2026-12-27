import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { channelKeys } from '../../../src/lib/channel-keys.js';
import { renderReconcileScript } from '../../../src/lib/deploy/bundle.js';
import { setupComposeBackupCron } from '../../../src/lib/deploy/compose/index.js';
import {
  SELF_UPDATE_WAIT,
  selfUpdateInstaller,
  selfUpdateScript,
  withSelfUpdate,
} from '../../../src/lib/self-update.js';
import { createTempDir } from '../../_shared/temp-dir.js';

const shOk = (input: string) => spawnSync('sh', ['-n'], { input }).status;
const pub = () =>
  generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' }) as string;
const KEYS = channelKeys(`${pub()}# a comment between\n${pub()}`);

describe('channelKeys', () => {
  it('reads every PEM block and nothing else', () => {
    expect(KEYS).toHaveLength(2);
    for (const key of KEYS)
      expect(key).toMatch(
        /^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=\n]+-----END PUBLIC KEY-----$/,
      );
  });
  it('takes no block that could close a quoted string', () => {
    expect(
      channelKeys("-----BEGIN PUBLIC KEY-----\nab'; touch /x; '\n-----END PUBLIC KEY-----"),
    ).toEqual([]);
  });
});

describe('self-update installer', () => {
  const installer = selfUpdateInstaller('/opt/proj', KEYS);
  it('installs nothing while the CLI ships no key', () => {
    expect(selfUpdateInstaller('/opt/proj', [])).toBe('');
    expect(withSelfUpdate('echo hi', '/opt/proj', [])).toBe('echo hi');
  });
  it('names the project directory, the keys, the service and the timer', () => {
    expect(installer).toContain("VC_SELF_UPDATE_DIR='/opt/proj'");
    for (const key of KEYS) expect(installer).toContain(key);
    expect(installer).toContain(
      'ExecStart=/usr/local/lib/carbon8/self-update.sh $VC_SELF_UPDATE_DIR',
    );
    expect(installer).toContain('systemctl restart carbon8-self-update.timer');
  });
  it('first runs six hours after the timer starts, never when the deploy installs it', () => {
    expect(installer).toMatch(/^OnActiveSec=6h$/m);
    expect(installer).toMatch(/^OnUnitActiveSec=6h$/m);
    expect(installer).toMatch(/^RandomizedDelaySec=1h$/m);
    expect(installer).not.toMatch(/systemctl (start|restart) [^\n]*carbon8-self-update\.service/);
    expect(installer).not.toContain('OnBootSec');
  });
  it('bounds a run', () => {
    expect(installer).toMatch(/^TimeoutStartSec=900$/m);
  });
  it('forgets the versions the server went back from: a deploy is a fresh start', () => {
    expect(installer).toContain('rm -f /var/lib/carbon8/self-update/failed');
  });
  it('has no brace placeholders for renderScript to substitute', () => {
    expect(installer).not.toMatch(/\$\{[a-zA-Z0-9_]+\}/);
  });
  it('parses as sh, and so does the updater it writes', () => {
    expect(shOk(installer)).toBe(0);
    expect(shOk(selfUpdateScript())).toBe(0);
    expect(selfUpdateScript().startsWith('#!/bin/sh')).toBe(true);
  });
  it.each(['/opt/a b', '/opt/x;id', "/opt/x'", '/etc', '/opt/', '/opt/a/b'])(
    'refuses the directory %j',
    (dir) => {
      expect(() => selfUpdateInstaller(dir, KEYS)).toThrow(/not a project directory/);
    },
  );
  it('runs in a failure-proof subshell before the script', () => {
    const out = withSelfUpdate('echo hi', '/opt/proj', KEYS);
    expect(out).toMatch(/^\(\n[\s\S]*\n\) >\/dev\/null 2>&1 \|\| true\necho hi$/);
    expect(shOk(out)).toBe(0);
  });

  it.skipIf(process.getuid?.() === 0)('does nothing as a non-root user', () => {
    const targets = [
      '/usr/local/lib/carbon8/self-update.sh',
      '/usr/local/lib/carbon8/channel-keys',
      '/etc/systemd/system/carbon8-self-update.timer',
    ];
    const before = targets.map((t) => existsSync(t));
    const dir = createTempDir('vc-self-update-installer-');
    const log = join(dir, 'calls');
    writeFileSync(join(dir, 'systemctl'), `#!/bin/sh\necho "$@" >> ${log}\n`);
    chmodSync(join(dir, 'systemctl'), 0o755);
    const r = spawnSync('sh', ['-s'], {
      input: installer,
      encoding: 'utf-8',
      env: { PATH: `${dir}:/usr/bin:/bin` },
    });
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(log) ? readFileSync(log, 'utf-8') : '').toBe('');
    expect(targets.map((t) => existsSync(t))).toEqual(before);
  });
});

describe('the session every compose deploy and scale opens', () => {
  it('carries the self-update installer for the project directory when a key ships', async () => {
    const runScript = vi.fn().mockResolvedValue(undefined);
    await setupComposeBackupCron('203.0.113.1', '/k', 'proj', {}, { runScript, updateKeys: KEYS });
    const script = runScript.mock.calls[0][2] as string;
    expect(script).toContain(selfUpdateInstaller('/opt/proj', KEYS));
    expect(script).toContain('crontab "$TMP_CRON"');
    expect(shOk(script)).toBe(0);
  });
  it('carries none when no key ships', async () => {
    const runScript = vi.fn().mockResolvedValue(undefined);
    await setupComposeBackupCron('203.0.113.1', '/k', 'proj', {}, { runScript, updateKeys: [] });
    expect(runScript.mock.calls[0][2]).not.toContain('self-update');
  });
});

describe('a deploy waits for a run of the updater to end', () => {
  it('waits at most five minutes, lets go at once, and never fails', () => {
    expect(SELF_UPDATE_WAIT).toBe(
      'flock -w 300 /var/lib/carbon8/self-update/lock true 2>/dev/null || true',
    );
    // No lock file, as on a server with no updater: no wait, no failure.
    const r = spawnSync('sh', ['-ec', `${SELF_UPDATE_WAIT}; echo went-on`], { encoding: 'utf-8' });
    expect(r.stdout.trim()).toBe('went-on');
  });
  it('is the lock the updater holds for its whole run', () => {
    expect(selfUpdateScript()).toMatch(
      /^STATE=\$\{CARBON8_UPDATE_STATE:-\/var\/lib\/carbon8\/self-update\}$/m,
    );
    expect(selfUpdateScript()).toMatch(/exec 9>"\$STATE\/lock"\nflock -n 9 \|\|/);
  });
  it('reconcile.sh waits before any container change', () => {
    const script = renderReconcileScript('proj');
    expect(script).toContain(SELF_UPDATE_WAIT);
    expect(script.indexOf(SELF_UPDATE_WAIT)).toBeLessThan(script.indexOf('vc-compose'));
    expect(shOk(script)).toBe(0);
  });
  it('the bundle upload waits before it writes the project directory', () => {
    const source = readFileSync('src/lib/deploy/compose/index.js', 'utf-8');
    expect(source).toMatch(/mkdir -p \$4\/backups && \{ \$\{SELF_UPDATE_WAIT\}; \} && tar /);
  });
  it('the updater stays out of the way of a deploy that is running', () => {
    expect(selfUpdateScript()).toContain('pgrep -f "$DIR/reconcile.sh"');
  });
});
