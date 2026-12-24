/** The judgment the wal-g bucket check rests on: what a cleanup should have removed. */
import { describe, expect, it } from 'vitest';
import { leftovers, walStartOf } from '../../e2e/utils/walg-bucket-check.js';

const root = 'backups/walgcheck/prod/walg/7401';
const OLD = 'base_000000010000000000000005';
const KEEP = 'base_00000001000000000000000A';
const base = (name: string) => [
  `${root}/basebackups_005/${name}/tar_partitions/part_001.tar.lz4`,
  `${root}/basebackups_005/${name}_backup_stop_sentinel.json`,
];
const wal = (segment: string) => `${root}/wal_005/${segment}.lz4`;

describe('leftovers', () => {
  it('names the old base, its sentinel and the WAL before the kept base', () => {
    const due = [...base(OLD), wal('000000010000000000000005'), wal('000000010000000000000009')];
    const kept = [
      ...base(KEEP),
      wal('00000001000000000000000A'),
      wal('00000001000000000000000B'),
      `${root}/wal_005/00000001000000000000000A.00000028.backup.lz4`,
    ];
    expect(leftovers([...kept, ...due], [OLD], KEEP)).toEqual(due);
    expect(leftovers(kept, [OLD], KEEP)).toEqual([]);
  });

  it('reads the start segment out of a base name', () => {
    expect(walStartOf(KEEP)).toBe('00000001000000000000000A');
    expect(walStartOf('not a base')).toBe('');
  });
});
