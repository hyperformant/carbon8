/**
 * Each add-on that logs in to the database has its own password, never the
 * superuser's: `carbon8 add` generates it (manifest `generate`), and
 * `carbon8 upgrade` heals a project that lacks one.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatDotenvLine, parseDotenv } from '../../../src/lib/dotenv.js';
import { addonSecretUpgradeNotes, ensureAddonSecrets } from '../../../src/upgrade.js';
import { createTempDir } from '../../_shared/temp-dir.js';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('add-on database passwords', () => {
  describe('carbon8 upgrade heals a project that has the add-on but not its password', () => {
    const project = (services: string[], lines: string) => {
      const dir = createTempDir('vc-addon-pw-');
      const svcs = Object.fromEntries(services.map((s) => [s, { version: '1.0.0' }]));
      writeFileSync(join(dir, '.carbon8.json'), JSON.stringify({ services: svcs }));
      writeFileSync(join(dir, '.env.local'), `PROJECT_NAME=demo\n${lines}`);
      writeFileSync(join(dir, '.env'), `PROJECT_NAME=demo\n${lines}`);
      return dir;
    };
    const env = (dir: string, file: string) => parseDotenv(readFileSync(join(dir, file), 'utf-8'));

    it('generates the missing password into both env files, for installed add-ons only', () => {
      const dir = project(['observability'], '');
      expect(ensureAddonSecrets(dir)).toEqual([
        { key: 'OBSERVABILITY_DB_PASSWORD', status: 'generated' },
      ]);
      const local = env(dir, '.env.local').OBSERVABILITY_DB_PASSWORD;
      expect(local).toHaveLength(32);
      expect(env(dir, '.env').OBSERVABILITY_DB_PASSWORD).toBe(local);
      expect(ensureAddonSecrets(project(['redis'], ''))).toEqual([]);
    });

    it('never rotates one that is set, and copies it to the file that lacks it', () => {
      const dir = project(['observability'], '');
      writeFileSync(
        join(dir, '.env.local'),
        `PROJECT_NAME=demo\n${formatDotenvLine('OBSERVABILITY_DB_PASSWORD', 'k'.repeat(32))}\n`,
      );
      expect(ensureAddonSecrets(dir)).toEqual([
        { key: 'OBSERVABILITY_DB_PASSWORD', status: 'copied' },
      ]);
      expect(env(dir, '.env').OBSERVABILITY_DB_PASSWORD).toBe('k'.repeat(32));
      expect(ensureAddonSecrets(dir)).toEqual([]);
    });

    it('a generated password says how the role gets it; a copied one only names the key', () => {
      const dir = project(['observability'], '');
      const [written] = ensureAddonSecrets(dir);
      const pw = env(dir, '.env.local').OBSERVABILITY_DB_PASSWORD;
      const generated = addonSecretUpgradeNotes(written);
      expect(generated.info).toContain('Generated OBSERVABILITY_DB_PASSWORD');
      expect(generated.info).toContain('\\password');
      expect(generated.info).not.toContain(pw);
      expect(addonSecretUpgradeNotes({ key: 'X', status: 'copied' })).toEqual({
        info: 'Copied X in .env and .env.local',
      });
      expect(addonSecretUpgradeNotes(written, { dryRun: true }).info).toBe(
        'Would set OBSERVABILITY_DB_PASSWORD in .env and .env.local',
      );
    });

    it('writes nothing under -dry, and nothing without a project manifest', () => {
      const dir = project(['observability'], '');
      expect(ensureAddonSecrets(dir, { dryRun: true })).toEqual([
        { key: 'OBSERVABILITY_DB_PASSWORD', status: 'generated' },
      ]);
      expect(env(dir, '.env.local').OBSERVABILITY_DB_PASSWORD).toBeUndefined();
      const bare = createTempDir('vc-addon-pw-');
      mkdirSync(join(bare, 'x'));
      expect(ensureAddonSecrets(bare)).toEqual([]);
    });
  });
});

describe('observability_ro password', () => {
  it('is read with \\getenv, off argv and both statement logs', () => {
    const script = read('services/observability/db/init.sh');
    expect(script).not.toMatch(/-v pw=/);
    expect(script).toContain(
      "SET log_min_error_statement = panic;\nSET log_min_duration_statement = -1;\n\\getenv pw OBSERVABILITY_DB_PASSWORD\nALTER ROLE observability_ro WITH PASSWORD :'pw';",
    );
  });
});
