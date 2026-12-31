import { existsSync } from 'node:fs';

/**
 * The command that deletes the local data. Only the template's own source
 * folder (carbon/ in the carbon8 repo) has no .carbon8.json.
 */
export function resetCommand() {
  return existsSync('.carbon8.json') ? 'carbon8 reset' : 'pnpm dev:reset';
}

/**
 * What to print when the local database migrations fail: the database's own
 * reason. A migration that is already there, or was changed since it ran,
 * usually means the database was made by another version of db/migrations,
 * which these files can't update.
 */
export function migrationFailure(reason) {
  const failed = `\nDatabase migrations failed: ${reason}\n`;
  if (!/already exists|not in the ledger/.test(reason)) return failed;
  return `${failed}
If your local database was made by another version of db/migrations and you don't
need its data, run \`${resetCommand()}\` to delete it, then start again.
`;
}
