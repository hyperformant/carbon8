/**
 * Task 7: derive the pilot-light failover scale-up list from what deploy
 * ACTUALLY renders, replacing a former hardcoded failover deployment list.
 *
 * A pilot-light standby runs its db StatefulSet (streaming from the primary)
 * and nothing app-tier: the deploy zeroes the app Deployment and the
 * cluster-autoscaler waits at 0. So `carbon8 failover` brings up exactly
 * those two, the app at the replica count its own manifest declares; the db
 * is already running and never belongs in the list.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  deriveScaleUpList,
  failoverAddonManifests,
} from '../../../src/lib/deploy/k8s/standby-config.js';
import { readRepoFile } from '../../_shared/source-files.js';
import { createTempDir } from '../../_shared/temp-dir.js';

const appManifestText = readRepoFile('carbon/k8s/base/app/deployment.yaml');

describe('deriveScaleUpList', () => {
  it('brings up the app at its manifest replica count, then the autoscaler', () => {
    expect(deriveScaleUpList({ appManifestText })).toEqual([
      { name: 'app', namespace: 'carbon8', replicas: 2 },
      { name: 'cluster-autoscaler', namespace: 'kube-system', replicas: 1 },
    ]);
  });

  it('follows the manifest when its replica count changes', () => {
    const list = deriveScaleUpList({
      // The template declares none (replicas.js); a project may set its own.
      appManifestText: appManifestText.replace(/^spec:\n/m, 'spec:\n  replicas: 4\n'),
    });
    expect(list[0]).toEqual({ name: 'app', namespace: 'carbon8', replicas: 4 });
  });

  it('with no add-ons the list is unchanged (an empty add-on list is the same)', () => {
    expect(deriveScaleUpList({ appManifestText, addons: [] })).toEqual(
      deriveScaleUpList({ appManifestText }),
    );
  });

  it('lists each add-on after the app at its manifest replica count, the autoscaler last', () => {
    const redis = readRepoFile('carbon/k8s/base/redis/deployment.yaml');
    const list = deriveScaleUpList({
      appManifestText,
      addons: [
        {
          name: 'redis',
          namespace: 'carbon8',
          manifestText: redis,
        },
        {
          name: 'worker',
          namespace: 'carbon8',
          manifestText: redis.replace(/^spec:\n/m, 'spec:\n  replicas: 3\n'),
        },
        { name: 'jobs', namespace: 'carbon8', manifestText: 'kind: Deployment\n' },
      ],
    });
    expect(list).toEqual([
      { name: 'app', namespace: 'carbon8', replicas: 2 },
      { name: 'redis', namespace: 'carbon8', replicas: 1, addon: true },
      { name: 'worker', namespace: 'carbon8', replicas: 3, addon: true },
      // No replicas line: one, the Deployment default.
      { name: 'jobs', namespace: 'carbon8', replicas: 1, addon: true },
      { name: 'cluster-autoscaler', namespace: 'kube-system', replicas: 1 },
    ]);
  });
});

describe('failoverAddonManifests', () => {
  const withProject = (addons: Record<string, string | null>, fn: (dir: string) => void) => {
    const dir = createTempDir('vc-scaleup-');
    for (const [name, deployment] of Object.entries(addons)) {
      mkdirSync(join(dir, 'k8s', 'base', name), { recursive: true });
      writeFileSync(join(dir, 'k8s', 'base', name, 'kustomization.yaml'), 'kind: x\n');
      if (deployment !== null) {
        writeFileSync(join(dir, 'k8s', 'base', name, 'deployment.yaml'), deployment);
      }
    }
    fn(dir);
  };

  it('one entry per app-namespace add-on Deployment, observability left out', () => {
    withProject(
      {
        observability: null,
        redis: 'spec:\n  replicas: 1\n',
      },
      (dir) => {
        const entries = failoverAddonManifests(dir);
        expect(entries.map((e) => [e.name, e.namespace])).toEqual([['redis', 'carbon8']]);
        expect(deriveScaleUpList({ appManifestText, addons: entries }).map((e) => e.name)).toEqual([
          'app',
          'redis',
          'cluster-autoscaler',
        ]);
      },
    );
  });

  it('a missing add-on manifest fails naming the add-on, not a raw ENOENT', () => {
    withProject({ redis: null }, (dir) => {
      expect(() => failoverAddonManifests(dir)).toThrow(
        /the redis add-on has no k8s\/base\/redis\/deployment\.yaml/,
      );
    });
  });

  it('no add-on deployed: no entries', () => {
    withProject({}, (dir) => expect(failoverAddonManifests(dir)).toEqual([]));
  });
});
