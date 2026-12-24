/**
 * What wal-g really does to a bucket: one database lineage backed up, cleaned
 * up and restored by the wal-g we ship, then by a candidate build.
 *
 * Why it exists: wal-g reports a cleanup as done from the store's answer, and
 * stores differ. Upstream #2734 is a 3.0.9 delete that exits 0 and removes
 * nothing, and 3.0.10 sends every base backup with `If-None-Match: *` and no
 * way to turn it off. So each step is judged by listing the bucket with our
 * own S3 client, never by what wal-g printed.
 *
 * It runs the scripts a deploy runs: compose-backup.sh, wal-archive.sh and
 * composeRestoreScript, on the published db image. Two things are test-only:
 * the candidate binary mounted over the image's, and a `date` whose `+%s` can
 * be moved a day ahead, so RETAIN=1 finds an old backup without waiting a day.
 */
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { ListObjectsV2Command } from '@aws-sdk/client-s3';
import { composeRestoreScript } from '../../../src/lib/deploy/compose/index.js';
import { pushedBackupNames } from '../../../src/lib/walg/backup-result.js';
import { buildRecoveryConfig, renderRecoveryConf } from '../../../src/lib/walg/recovery-config.js';
import type { S3Like } from './state-store.js';

export interface WalgCheckOptions {
  /** Prefix of every container and volume this makes. */
  name: string;
  repoRoot: string;
  dbImage: string;
  /** Path of the candidate wal-g binary. */
  candidate: string;
  s3: S3Like;
  bucket: string;
  endpoint: string;
  region: string;
  accessKey: string;
  secretKey: string;
  /** Docker network, for a store that is itself a container. */
  network?: string;
  /** Address the bucket in the path. Garage needs it; no deploy sets it. */
  pathStyle?: boolean;
  /**
   * Seconds between a backup and the cleanup that reads it. Hetzner can answer
   * 404 for a sentinel written seconds ago; real cleanups come a day later.
   */
  settleSeconds?: number;
  log?: (line: string) => void;
}
export interface CheckResult {
  version: 'shipped' | 'candidate';
  check: string;
  ok: boolean;
  detail: string;
}

const PGDATA = '/var/lib/postgresql/data';
const PREFIX = 'backups/walgcheck/prod/walg';
const DB_PASSWORD = 'walg-bucket-check';
const DAY_SECONDS = 86_400;

/** The WAL segment a base backup starts at, from its name. */
export const walStartOf = (base: string) => /^base_([0-9A-F]{24})/.exec(base)?.[1] ?? '';

/**
 * What a cleanup that keeps `keep` left behind that it should have removed:
 * objects of the `old` bases, and WAL segments before the kept base's start.
 */
export function leftovers(keys: string[], old: string[], keep: string): string[] {
  const start = walStartOf(keep);
  return keys.filter((key) => {
    if (old.some((base) => key.includes(`/${base}/`) || key.includes(`/${base}_backup_`)))
      return true;
    const segment = /\/wal_005\/([0-9A-F]{24})\.[a-z0-9]+$/.exec(key)?.[1];
    return segment !== undefined && start !== '' && segment < start;
  });
}

interface Ran {
  code: number | null;
  out: string;
  stdout: string;
}

export async function runWalgBucketCheck(o: WalgCheckOptions): Promise<CheckResult[]> {
  const log = o.log ?? console.log;
  // Actions masks its own secrets; this holds wherever else the output goes.
  const clean = (s: string) => s.replaceAll(o.secretKey, '***').replaceAll(o.accessKey, '***');
  const results: CheckResult[] = [];
  const dir = mkdtempSync(join(tmpdir(), 'vc-walg-check-'));
  const db = `${o.name}-db`;
  const volume = `${o.name}-data`;
  const containers = new Set<string>();
  const volumes = new Set<string>();

  const env = {
    ...process.env,
    WALG_S3_PREFIX_BASE: `s3://${o.bucket}/${PREFIX}`,
    WALG_PREVENT_WAL_OVERWRITE: 'true',
    AWS_ACCESS_KEY_ID: o.accessKey,
    AWS_SECRET_ACCESS_KEY: o.secretKey,
    AWS_ENDPOINT: o.endpoint,
    AWS_REGION: o.region,
    WALG_COMPRESSION_METHOD: 'lz4',
    AWS_S3_FORCE_PATH_STYLE: o.pathStyle ? 'true' : undefined,
    POSTGRES_PASSWORD: DB_PASSWORD,
    PGPASSWORD: DB_PASSWORD,
  };
  const run = (cmd: string, args: string[], timeoutMs = 600_000, extra = {}): Promise<Ran> =>
    new Promise((resolve) => {
      const child = spawn(cmd, args, {
        env: { ...env, ...extra },
        cwd: dir,
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: timeoutMs,
        killSignal: 'SIGKILL',
      });
      let out = '';
      let stdout = '';
      child.stdout.on('data', (d) => {
        out += d;
        stdout += d;
      });
      child.stderr.on('data', (d) => {
        out += d;
      });
      child.on('error', (e) => resolve({ code: null, out: `${out}${e.message}`, stdout }));
      child.on('close', (code) => resolve({ code, out, stdout }));
    });
  const must = async (cmd: string, args: string[], timeoutMs?: number) => {
    const r = await run(cmd, args, timeoutMs);
    if (r.code !== 0) throw new Error(`${cmd} ${args[0]} exited ${r.code}: ${r.out.slice(-1500)}`);
    return r.stdout.trim();
  };
  const until = async (what: string, fn: () => Promise<boolean>, timeoutMs: number) => {
    const deadline = Date.now() + timeoutMs;
    while (!(await fn())) {
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
      await sleep(2000);
    }
  };

  // The files the containers and the backup script read.
  const template = join(o.repoRoot, 'carbon');
  for (const d of ['role', 'clock', 'backup']) mkdirSync(join(dir, d));
  chmodSync(dir, 0o755);
  writeFileSync(join(dir, 'role/walg-role'), 'primary\n');
  const setClock = (ahead: number) => writeFileSync(join(dir, 'clock/offset'), `${ahead}\n`);
  setClock(0);
  writeFileSync(
    join(dir, 'date'),
    '#!/bin/sh\nif [ "$*" = "+%s" ]; then echo $(($(/bin/date +%s) + $(cat /clock/offset))); else exec /bin/date "$@"; fi\n',
  );
  chmodSync(join(dir, 'date'), 0o755);
  copyFileSync(join(template, 'backup/compose-backup.sh'), join(dir, 'backup/compose-backup.sh'));
  // Stands in for `docker compose exec -T db <cmd>`; the TLS snapshot it also
  // tries has no script here, which compose-backup.sh reports and passes over.
  writeFileSync(join(dir, 'vc-compose'), `shift 3\nexec docker exec ${db} "$@"\n`);

  const dbArgs = (version: CheckResult['version'], vol: string) => [
    ...(o.network ? ['--network', o.network] : []),
    '-v',
    `${vol}:${PGDATA}`,
    ...[
      `${template}/volumes/db/db-guard.sh:/usr/local/bin/db-guard.sh`,
      `${template}/volumes/db/walg-env.sh:/etc/postgresql/walg-env.sh`,
      `${template}/volumes/db/wal-archive.sh:/etc/postgresql/wal-archive.sh`,
      `${dir}/role:/var/lib/carbon8/role`,
      `${dir}/clock:/clock`,
      `${dir}/date:/usr/local/bin/date`,
      ...(version === 'candidate' ? [`${o.candidate}:/usr/local/bin/wal-g`] : []),
    ].flatMap((m) => ['-v', `${m}:ro`]),
    // Names only: values come from this process's env, never from argv.
    ...[
      'WALG_S3_PREFIX_BASE',
      'WALG_PREVENT_WAL_OVERWRITE',
      'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY',
      'AWS_ENDPOINT',
      'AWS_REGION',
      'WALG_COMPRESSION_METHOD',
      ...(o.pathStyle ? ['AWS_S3_FORCE_PATH_STYLE'] : []),
      'POSTGRES_PASSWORD',
      'PGPASSWORD',
    ].flatMap((n) => ['-e', n]),
  ];
  // TCP, not the socket: the entrypoint's init server answers on the socket.
  const psql = (ct: string, sql: string) =>
    must('docker', ['exec', ct, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-tAc', sql]);
  const startDb = async (
    ct: string,
    version: CheckResult['version'],
    vol: string,
    archive: boolean,
  ) => {
    containers.add(ct);
    volumes.add(vol);
    await must('docker', [
      'run',
      '-d',
      '--name',
      ct,
      ...dbArgs(version, vol),
      '--entrypoint',
      'sh',
      o.dbImage,
      '/usr/local/bin/db-guard.sh',
      'postgres',
      ...[
        'config_file=/etc/postgresql/postgresql.conf',
        'wal_level=replica',
        `archive_mode=${archive ? 'on' : 'off'}`,
        'archive_command=bash /etc/postgresql/wal-archive.sh %p',
      ].flatMap((c) => ['-c', c]),
    ]);
    const ready = async () => {
      const r = await run('docker', [
        ...['exec', ct, 'psql', '-h', '127.0.0.1', '-U', 'postgres'],
        ...['-tAc', 'SELECT pg_is_in_recovery()'],
      ]);
      return r.stdout.trim() === 'f';
    };
    try {
      await until(`${ct} to accept writes`, ready, 300_000);
    } catch (e) {
      const logs = await run('docker', ['logs', '--tail', '40', ct]);
      throw new Error(`${(e as Error).message}\n${logs.out}`);
    }
  };
  const drop = async (ct: string) => {
    await run('docker', ['stop', '-t', '120', ct], 180_000);
    await run('docker', ['rm', '-f', ct]);
    containers.delete(ct);
  };

  /** Run one check. A failure is recorded, and the rest still run. */
  const check = async <T>(
    version: CheckResult['version'],
    what: string,
    fn: () => Promise<[string, T]>,
  ): Promise<T | undefined> => {
    const t0 = Date.now();
    try {
      const [detail, value] = await fn();
      results.push({ version, check: what, ok: true, detail });
      log(`PASS ${version}: ${what} (${detail}, ${Math.round((Date.now() - t0) / 1000)} s)`);
      return value;
    } catch (e) {
      const text = clean(e instanceof Error ? e.message : String(e));
      const first = text.split('\n')[0].slice(0, 300);
      results.push({ version, check: what, ok: false, detail: first });
      log(`FAIL ${version}: ${what}\n${text}`);
      return undefined;
    }
  };

  const listKeys = async () => {
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const page = await o.s3.send(
        new ListObjectsV2Command({ Bucket: o.bucket, Prefix: PREFIX, ContinuationToken: token }),
      );
      for (const c of page.Contents ?? []) if (c.Key) keys.push(c.Key);
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return keys;
  };
  const backup = async (clockAhead: number) => {
    setClock(clockAhead);
    const r = await run('bash', ['backup/compose-backup.sh'], 900_000, {
      RETAIN: '1',
      VC_BACKUP_LOCKFILE: join(dir, 'lock'),
    });
    setClock(0);
    return { ...r, name: pushedBackupNames(r.stdout)[0] as string | undefined };
  };
  const mark = async (label: string) => {
    await psql(db, `INSERT INTO marker VALUES ('${label}')`);
    const segment = await psql(db, 'SELECT pg_walfile_name(pg_switch_wal())');
    const archived = async () =>
      (await psql(db, "SELECT coalesce(last_archived_wal, '') FROM pg_stat_archiver")) >= segment;
    try {
      await until(`${segment} to be archived`, archived, 180_000);
    } catch (e) {
      const logs = await run('docker', ['logs', '--tail', '40', db]);
      throw new Error(`${(e as Error).message}\n${logs.out}`);
    }
  };

  const bases: string[] = [];
  let lineage = '';
  const settle = () => sleep((o.settleSeconds ?? 60) * 1000);

  const pushes = (version: CheckResult['version']) =>
    check(version, 'makes a full backup', async () => {
      await mark(`${version}-before`);
      const r = await backup(0);
      if (r.code !== 0 || !r.name)
        throw new Error(`backup exited ${r.code}\n${r.out.slice(-3000)}`);
      const { name } = r;
      bases.push(name);
      const keys = await listKeys();
      const mine = keys.filter((k) => k.includes(`/${name}`));
      if (!mine.some((k) => k.endsWith(`${name}_backup_stop_sentinel.json`)))
        throw new Error(`${name} has no sentinel in the bucket`);
      return [`${mine.length} objects`, name];
    });
  /** Cleanup a day later: everything before `keep` must be gone, `keep` whole. */
  const cleans = (version: CheckResult['version'], keep: string | undefined) =>
    check(version, 'cleanup really deletes old backups', async () => {
      if (!keep) throw new Error('not run: the backup before it failed');
      const old = bases.filter((b) => b !== keep);
      const before = await listKeys();
      const due = leftovers(before, old, keep);
      if (due.length === 0) throw new Error('nothing old in the bucket, so this proves nothing');
      const kept = before.filter((k) => k.includes(`/${keep}`));
      await settle();
      const r = await backup(DAY_SECONDS);
      if (r.name) bases.push(r.name);
      let left: string[] = [];
      const deadline = Date.now() + 60_000;
      for (;;) {
        const now = await listKeys();
        left = leftovers(now, old, keep);
        const lost = kept.filter((k) => !now.includes(k));
        if (lost.length) throw new Error(`cleanup removed ${lost.length} objects of ${keep}`);
        if (left.length === 0 || Date.now() > deadline) break;
        await sleep(5000);
      }
      if (left.length > 0) {
        throw new Error(
          `${left.length} of ${due.length} old objects are still in the bucket; the script exited ${r.code}\n${r.out.slice(-3000)}`,
        );
      }
      if (r.code !== 0)
        throw new Error(
          `old objects are gone but the script exited ${r.code}\n${r.out.slice(-3000)}`,
        );
      return [`${due.length} old objects gone, ${kept.length} kept`, r.name];
    });
  const restores = (
    version: CheckResult['version'],
    what: string,
    base: string | undefined,
    label: string,
  ) =>
    check(version, what, async () => {
      if (!base) throw new Error('not run: the backup before it failed');
      const ct = `${o.name}-restore`;
      const vol = `${o.name}-restore-data`;
      volumes.add(vol);
      try {
        writeFileSync(
          join(dir, 'restore.sh'),
          composeRestoreScript({
            backup: base,
            lineage,
            recoveryConf: renderRecoveryConf(buildRecoveryConfig({ target: 'latest', lineage })),
          }),
        );
        await must('docker', [
          'run',
          '--rm',
          ...dbArgs(version, vol),
          '-v',
          `${dir}/restore.sh:/restore.sh:ro`,
          '-e',
          `RESTORE_BACKUP=${base}`,
          '--entrypoint',
          'sh',
          o.dbImage,
          '/usr/local/bin/db-guard.sh',
          'bash',
          '/restore.sh',
        ]);
        // Archiving off: a promoted copy must not write into the lineage.
        await startDb(ct, version, vol, false);
        const found = await psql(ct, `SELECT count(*) FROM marker WHERE label = '${label}'`);
        if (found !== '1') throw new Error(`the row written after ${base} did not come back`);
        const rows = await psql(ct, 'SELECT count(*) FROM bulk');
        if (rows !== (await psql(db, 'SELECT count(*) FROM bulk')))
          throw new Error(`the bulk table came back with ${rows} rows`);
        return ['data and later writes came back', true];
      } finally {
        await drop(ct);
        await run('docker', ['volume', 'rm', '-f', vol]);
        volumes.delete(vol);
      }
    });

  try {
    await startDb(db, 'shipped', volume, true);
    lineage = await psql(db, 'SELECT system_identifier FROM pg_control_system()');
    await psql(db, 'CREATE TABLE marker (label text)');
    // About 130 MB that lz4 cannot shrink much, so uploads go multipart.
    await psql(
      db,
      'CREATE TABLE bulk AS SELECT md5(random()::text) || md5(random()::text) || md5(random()::text) AS t FROM generate_series(1, 1000000)',
    );

    await pushes('shipped');
    const kept = await pushes('shipped');
    // A cleanup that fails still leaves the backup before it to restore.
    const last = (await cleans('shipped', kept)) ?? kept;
    await mark('after-shipped');
    await restores('shipped', 'restores its own backup', last, 'after-shipped');
    await restores('candidate', 'restores a backup the shipped one made', last, 'after-shipped');

    // The upgrade as a deploy does it: same volume, new binary.
    await drop(db);
    await startDb(db, 'candidate', volume, true);
    const next = await pushes('candidate');
    const newest = (await cleans('candidate', next)) ?? next;
    await mark('after-candidate');
    await restores('candidate', 'restores its own backup', newest, 'after-candidate');
    await restores('shipped', 'restores a backup the candidate made', newest, 'after-candidate');
  } catch (e) {
    throw new Error(clean(e instanceof Error ? e.message : String(e)));
  } finally {
    for (const ct of containers) await run('docker', ['rm', '-f', ct]);
    for (const vol of volumes) await run('docker', ['volume', 'rm', '-f', vol]);
    rmSync(dir, { recursive: true, force: true });
  }
  return results;
}
