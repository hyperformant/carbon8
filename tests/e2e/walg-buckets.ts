/**
 * Runs the wal-g bucket check (utils/walg-bucket-check.ts) against one
 * provider's real object storage, in a bucket it makes and deletes.
 *
 * The bucket goes where the e2e state bucket already is, the one place the
 * provider's e2e keys are known to work, and carries a scratch name, so a
 * bucket a killed run left is found by the residue audit and the sweeps.
 *
 * Usage: tsx tests/e2e/walg-buckets.ts --provider <name> --candidate <wal-g binary>
 * Exit 1 when any check failed, or when the bucket could not be deleted.
 */
import { randomBytes } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { resolveDbImage } from '../../src/lib/images.js';
import { applyNetworkDefaults } from '../../src/lib/net-defaults.js';
import { getProviderClass } from '../../src/lib/providers/index.js';
import { readE2EEnv } from './utils/e2e-env-file.js';
import { scratchNamePrefix } from './utils/namespace.js';
import { e2eStateStore, type S3Like } from './utils/state-store.js';
import { type CheckResult, runWalgBucketCheck } from './utils/walg-bucket-check.js';

applyNetworkDefaults();

const { values } = parseArgs({
  options: { provider: { type: 'string' }, candidate: { type: 'string' } },
});
const { provider, candidate } = values;
if (!provider || !candidate) throw new Error('--provider and --candidate are required');

const repoRoot = join(import.meta.dirname, '..', '..');
const env = readE2EEnv(join(repoRoot, 'tests', '.env.e2e'));
const Provider = getProviderClass(provider);
const [accessEnv, secretEnv] = Provider.OBJECT_STORAGE_ENV;
const accessKey = env[accessEnv];
const secretKey = env[secretEnv];
if (!accessKey || !secretKey) throw new Error(`${accessEnv} and ${secretEnv} are required`);

const at = await e2eStateStore(provider, env)?.where();
if (!at) throw new Error(`${provider}: the e2e state bucket was not found, so no region is known`);
const Storage = (await Provider.getObjectStorageProviderClass()) as unknown as new (
  accessKey: string,
  secretKey: string,
  region: string,
) => {
  createBucket(name: string): Promise<{ created: boolean }>;
  bucketExists(name: string): Promise<boolean>;
  emptyAndDeleteBucket(name: string): Promise<{ deleted: boolean }>;
  getClient(): S3Like;
};
const storage = new Storage(accessKey, secretKey, at.region);

const id = randomBytes(3).toString('hex');
const bucket = `${scratchNamePrefix(env as NodeJS.ProcessEnv)}walg-${Date.now()}-${id}`;
let results: CheckResult[] = [];
let error = '';
try {
  console.log(`${provider}: creating ${bucket} in ${at.region}`);
  const made = await storage.createBucket(bucket);
  if (!made.created) throw new Error(`${bucket} already exists`);
  results = await runWalgBucketCheck({
    name: `vcwalg${id}`,
    repoRoot,
    dbImage: resolveDbImage().ref,
    candidate: resolve(candidate),
    s3: storage.getClient(),
    bucket,
    endpoint: at.endpoint,
    region: at.region,
    accessKey,
    secretKey,
  });
} catch (e) {
  error = e instanceof Error ? e.message : String(e);
  console.error(`${provider}: stopped early: ${error}`);
}

let bucketNote = 'The bucket was deleted.';
try {
  if (await storage.bucketExists(bucket)) {
    const gone = await storage.emptyAndDeleteBucket(bucket);
    if (!gone.deleted) bucketNote = `The bucket is empty but not gone yet: ${bucket}`;
  }
} catch (e) {
  error ||= `could not delete ${bucket}`;
  bucketNote = `**Bucket left behind:** ${bucket} (${e instanceof Error ? e.message : e})`;
}

const cell = (s: string) => s.replaceAll('|', '/');
const summary = [
  `## wal-g on ${provider} (${at.region})`,
  '',
  '| wal-g | check | result | detail |',
  '| --- | --- | --- | --- |',
  ...results.map(
    (r) => `| ${r.version} | ${r.check} | ${r.ok ? 'pass' : '**FAIL**'} | ${cell(r.detail)} |`,
  ),
  '',
  ...(error ? [`**Stopped early:** ${error.split('\n')[0]}`, ''] : []),
  bucketNote,
  '',
].join('\n');
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
process.exit(error || results.length === 0 || results.some((r) => !r.ok) ? 1 : 0);
