/**
 * self_update: a compose server has the updater, and the updater takes a patch.
 *
 * On the server, in one SSH session: the timer is enabled and waiting; Traefik
 * is started under a lower patch number (the same image: Docker runs the
 * digest, the updater compares the tag); one run of the updater's own service
 * moves it to the newest listed patch, with a new container, the reference in
 * `.env`, and a line in the history. That run reads the signed list from the
 * channel branch and checks the app through Traefik, as every run does.
 *
 * skip when the mode is not compose or the CLI ships no signing key (then no
 * deploy installs the updater). A compose deploy with no SSH handle FAILS.
 */

import { channelKeys } from '../../../src/lib/channel-keys.js';
import { isComposeTier } from '../../../src/lib/deploy/tier-registry.js';
import { shEscape } from '../../../src/lib/shell.js';
import type { DeployMode, VerificationResult } from '../scenarios/types.js';
import { sshExecOnce } from '../utils/ssh.js';
import { fail, missingHandle, type RemoteRun } from './ha-integrity.js';

const CHECK = 'self_update';
const TIMER = 'carbon8-self-update.timer';
const SERVICE = 'carbon8-self-update.service';
const HISTORY = '/var/lib/carbon8/self-update/history';
/** Two Traefik starts, each with the updater's own waits (60 s, then 10 s). */
const PROBE_TIMEOUT_MS = 300_000;

export interface SelfUpdateOptions {
  mode: DeployMode;
  projectName: string;
  /** The role primary (or the single server). */
  ip: string | null | undefined;
  sshKeyPath: string | null;
  run?: RemoteRun;
  /** The public keys the CLI ships (channelKeys). */
  keys?: readonly string[];
}

/**
 * The probe a server runs. Every line it prints is KEY=value. It puts `.env`
 * back when the updater did not move the reference itself.
 */
export function selfUpdateProbe(projectName: string): string {
  const dir = shEscape(`/opt/${projectName}`);
  return [
    `cd ${dir} || exit 1`,
    'value() { sed -n "s/^$1=//p" .env | head -n 1; }',
    'put() { sed -i "s|^TRAEFIK_IMAGE=.*|TRAEFIK_IMAGE=$1|" .env; }',
    'started() { docker inspect -f \'{{.State.StartedAt}}\' "$(sh vc-compose ps -q traefik | head -n 1)" 2>/dev/null; }',
    'image() { docker inspect -f \'{{.Config.Image}}\' "$(sh vc-compose ps -q traefik | head -n 1)" 2>/dev/null; }',
    'DOMAIN=$(value DOMAIN)',
    'healthy() { [ "$(curl -ksS -o /dev/null -m 5 -w \'%{http_code}\' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health" 2>/dev/null)" = 200 ]; }',
    `echo "TIMER_ENABLED=$(systemctl is-enabled ${TIMER} 2>&1)"`,
    `echo "TIMER_ACTIVE=$(systemctl is-active ${TIMER} 2>&1)"`,
    'WAS=$(value TRAEFIK_IMAGE)',
    'echo "WAS=$WAS"',
    // v3.8.3@sha256:… becomes v3.8.0@sha256:…; a .0 patch has nothing below it.
    "LOWER=$(printf '%s' \"$WAS\" | sed -E 's/^(.*:v?[0-9]+\\.[0-9]+)\\.[0-9]+(@sha256:[0-9a-f]{64})$/\\1.0\\2/')",
    'echo "LOWER=$LOWER"',
    'if [ "$LOWER" != "$WAS" ]; then',
    '  put "$LOWER"',
    '  sh vc-compose up -d --no-deps traefik >/dev/null 2>&1; echo "LOWERED_EXIT=$?"',
    '  for _ in $(seq 1 30); do healthy && break; sleep 2; done',
    '  healthy && echo LOWERED_HEALTHY=1',
    '  echo "LOWERED_IMAGE=$(image)"',
    'fi',
    'echo "STARTED_BEFORE=$(started)"',
    `LINES=$(wc -l < ${HISTORY} 2>/dev/null || echo 0)`,
    `systemctl start ${SERVICE}; echo "RUN_EXIT=$?"`,
    'echo "NOW=$(value TRAEFIK_IMAGE)"',
    'echo "IMAGE=$(image)"',
    'echo "STARTED_AFTER=$(started)"',
    `echo "HISTORY=$(tail -n +$((LINES + 1)) ${HISTORY} 2>/dev/null | tail -n 1)"`,
    'healthy && echo HEALTHY=1',
    'if [ "$(value TRAEFIK_IMAGE)" = "$LOWER" ] && [ "$LOWER" != "$WAS" ]; then',
    '  put "$WAS"; sh vc-compose up -d --no-deps traefik >/dev/null 2>&1; echo PUT_BACK=1',
    'fi',
    `journalctl -u ${SERVICE} -n 12 --no-pager -o cat 2>/dev/null | sed 's/^/LOG=/'`,
    'exit 0',
  ].join('\n');
}

/** The probe's KEY=value lines; LOG lines are kept in order. */
export function parseSelfUpdateProbe(output: string) {
  const values: Record<string, string> = {};
  const log: string[] = [];
  for (const line of String(output ?? '').split('\n')) {
    const at = line.indexOf('=');
    if (at <= 0) continue;
    const key = line.slice(0, at);
    if (key === 'LOG') log.push(line.slice(at + 1));
    else if (/^[A-Z_]+$/.test(key)) values[key] = line.slice(at + 1).trim();
  }
  return { values, log };
}

/** `v3.8.3` of `ghcr.io/…/traefik:v3.8.3@sha256:…`, as numbers; null when it is no such reference. */
function versionOf(ref: string | undefined): number[] | null {
  const m = /^ghcr\.io\/hyperformant\/traefik:v?(\d+(?:\.\d+)+)@sha256:[0-9a-f]{64}$/.exec(
    ref ?? '',
  );
  return m ? m[1].split('.').map(Number) : null;
}

function atLeast(a: number[], b: number[]): boolean {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}

/** Why the probe's answer is not a server that took a patch, or null when it is. */
export function selfUpdateProblem(output: string): string | null {
  const { values: v } = parseSelfUpdateProbe(output);
  if (v.TIMER_ENABLED !== 'enabled')
    return `the timer is not enabled (${v.TIMER_ENABLED ?? 'no answer'})`;
  if (v.TIMER_ACTIVE !== 'active')
    return `the timer is not waiting (${v.TIMER_ACTIVE ?? 'no answer'})`;
  const was = versionOf(v.WAS);
  if (!was) return `TRAEFIK_IMAGE is not a channel reference (${v.WAS ?? 'no answer'})`;
  if (v.RUN_EXIT !== '0') return `the updater's run exited ${v.RUN_EXIT ?? 'with no answer'}`;
  const now = versionOf(v.NOW);
  if (!now || !atLeast(now, was))
    return `.env names ${v.NOW ?? 'nothing'} after the run, below ${v.WAS}`;
  if (v.IMAGE !== v.NOW) return `Traefik runs ${v.IMAGE ?? 'nothing'}, .env names ${v.NOW}`;
  if (v.HEALTHY !== '1') return 'the app does not answer through Traefik after the run';
  if (v.LOWER === v.WAS) return null; // a .0 patch: nothing lower to start from, so a clean run is the proof
  if (v.LOWERED_EXIT !== '0' || v.LOWERED_HEALTHY !== '1' || v.LOWERED_IMAGE !== v.LOWER) {
    return `could not start Traefik under the lower patch number (${v.LOWERED_IMAGE ?? 'no container'})`;
  }
  if (v.PUT_BACK === '1') return 'the updater left the lower patch in .env';
  if (!v.STARTED_BEFORE || v.STARTED_AFTER === v.STARTED_BEFORE)
    return 'the updater did not start a new Traefik container';
  if (v.HISTORY?.split(' ').slice(1).join(' ') !== `updated traefik ${v.NOW}`) {
    return `the history does not record the move (${v.HISTORY || 'no new line'})`;
  }
  return null;
}

export async function checkSelfUpdate(opts: SelfUpdateOptions): Promise<VerificationResult> {
  const keys = opts.keys ?? channelKeys();
  if (!isComposeTier(opts.mode) || keys.length === 0) {
    return {
      checkName: CHECK,
      status: 'skip',
      errorMessage: isComposeTier(opts.mode)
        ? 'the CLI ships no signing key, so no deploy installs the updater'
        : 'only a compose server updates itself',
    };
  }
  const missing = missingHandle(opts.ip, opts.sshKeyPath, 'server');
  if (missing) return fail(CHECK, `cannot reach the server: ${missing}`);
  const run: RemoteRun =
    opts.run ??
    (async (ip, remote) => {
      const r = await sshExecOnce(ip, opts.sshKeyPath as string, remote, PROBE_TIMEOUT_MS);
      return r.ok
        ? { ok: true, output: r.stdout }
        : { ok: false, output: r.stdout, error: r.stderr || r.message };
    });
  const start = Date.now();
  const res = await run(opts.ip as string, selfUpdateProbe(opts.projectName));
  const { values, log } = parseSelfUpdateProbe(res.output);
  const details = { ...values, log };
  if (!res.ok)
    return fail(CHECK, `the probe did not run: ${res.error ?? 'no error text'}`, details);
  const problem = selfUpdateProblem(res.output);
  if (problem)
    return fail(CHECK, `${problem}. The updater said: ${log.join(' | ') || '(nothing)'}`, details);
  return { checkName: CHECK, status: 'pass', responseTimeMs: Date.now() - start, details };
}
