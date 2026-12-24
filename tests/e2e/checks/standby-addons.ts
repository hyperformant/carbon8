/**
 * Add-on checks for HA:
 *   - promoted_addons_ready: on k8s-ha, each add-on Deployment reaches
 *     readyReplicas >= 1 within 600 s (failover does not wait on add-ons).
 * Lists come from src/lib/services/standby-policy.js. With no such add-on the
 * check skips; with add-ons but no SSH handle it fails
 * (hollow-pass-census.test.ts). Remote commands are fixed text.
 */

import {
  enabledAddonNames,
  k8sFailoverAddonWorkloads,
} from '../../../src/lib/services/standby-policy.js';
import type { DeployMode, VerificationResult } from '../scenarios/types.js';
import { withBuiltInRedis } from './feature-redis.js';
import { defaultRun, fail, missingHandle, type RemoteRun } from './ha-integrity.js';

const KUBECTL = 'KUBECONFIG=/etc/rancher/k3s/k3s.yaml kubectl -n carbon8';

interface SshArgs {
  mode: DeployMode;
  projectName: string;
  sshKeyPath: string | null;
  /** The enabled feature names (config.features). */
  features: readonly string[];
  run?: RemoteRun;
}

/** The enabled add-ons among a feature list, as the policy module names them. */
export function enabledAddons(features: readonly string[]): string[] {
  return enabledAddonNames(Object.fromEntries(features.map((f) => [f, true])));
}

const skip = (checkName: string, why: string): VerificationResult => ({
  checkName,
  status: 'skip',
  details: { skipped: why },
});

/** Deployment names with readyReplicas >= 1 from `kubectl get deployments -o json`; null if unparseable. */
export function parseReadyDeployments(json: string | null | undefined): Set<string> | null {
  try {
    const parsed = JSON.parse(String(json ?? '')) as {
      items?: Array<{ metadata?: { name?: string }; status?: { readyReplicas?: number } }>;
    };
    if (!Array.isArray(parsed.items)) return null;
    return new Set(
      parsed.items
        .filter((i) => (i.status?.readyReplicas ?? 0) >= 1)
        .map((i) => i.metadata?.name ?? ''),
    );
  } catch {
    return null;
  }
}

/** One deadline for every add-on: failover never waits on them. */
export const PROMOTED_ADDONS_DEADLINE_MS = 600_000;
const PROMOTED_ADDONS_POLL_MS = 10_000;

/**
 * promoted_addons_ready: every failover add-on Deployment becomes ready on the
 * promoted cluster within PROMOTED_ADDONS_DEADLINE_MS. It re-reads only while
 * the answer is "not ready yet"; a failed or unreadable read fails at once.
 */
export async function checkPromotedAddonsReady(
  opts: SshArgs & {
    primaryIp: string | null;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
  },
): Promise<VerificationResult> {
  const checkName = 'promoted_addons_ready';
  const workloads = k8sFailoverAddonWorkloads(
    enabledAddons(withBuiltInRedis(opts.mode, opts.features)),
  );
  if (workloads.length === 0) return skip(checkName, 'no add-on enabled');
  const { mode, projectName, primaryIp, sshKeyPath } = opts;
  const missing = missingHandle(primaryIp, sshKeyPath, 'promoted primary');
  if (missing) return fail(checkName, `cannot reach the promoted primary: ${missing}`);
  const run = opts.run ?? defaultRun(mode, projectName, sshKeyPath as string, 'promoted');
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const deadline = now() + PROMOTED_ADDONS_DEADLINE_MS;
  for (;;) {
    const res = await run(primaryIp as string, `${KUBECTL} get deployments -o json`);
    if (!res.ok) return fail(checkName, `could not list deployments on ${primaryIp}: ${res.error}`);
    const ready = parseReadyDeployments(res.output);
    if (!ready) {
      return fail(
        checkName,
        `unreadable deployment list from ${primaryIp}: ${res.output.slice(0, 200)}`,
      );
    }
    const notReady = workloads.map((w) => w.name).filter((n) => !ready.has(n));
    if (notReady.length === 0) break;
    const left = deadline - now();
    if (left <= 0) {
      return fail(
        checkName,
        `add-on Deployment(s) not ready on the promoted cluster ${primaryIp} after ` +
          `${PROMOTED_ADDONS_DEADLINE_MS / 1000}s: ${notReady.join(', ')}`,
        { primaryIp, notReady },
      );
    }
    await sleep(Math.min(PROMOTED_ADDONS_POLL_MS, left));
  }
  return {
    checkName,
    status: 'pass',
    details: { primaryIp, deployments: workloads.map((w) => w.name) },
  };
}
