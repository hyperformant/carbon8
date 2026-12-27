/**
 * The self-updater as the CLI ships it: one POSIX sh snippet on disk
 * (carbon/cloud-init/_self-update.sh) that installs the updater, the keys
 * it accepts (./channel-keys.js) and its timer on a Docker Compose server.
 * With no key, nothing is installed.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { channelKeys } from './channel-keys.js';
import { CLOUD_INIT_DIR } from './iac/cloud-init.js';

const SELF_UPDATE_SNIPPET = join(CLOUD_INIT_DIR, '..', '_self-update.sh');

/**
 * Waits, for at most five minutes, for a run of the updater to end. A deploy
 * runs it before it writes the project directory and before it starts the
 * stack; the updater stays out of a deploy's way by itself. It takes the lock
 * and lets go at once: a lock held across the deploy would pass to the
 * background jobs the deploy starts. Never fails: no updater, no lock, no wait.
 */
export const SELF_UPDATE_WAIT =
  'flock -w 300 /var/lib/carbon8/self-update/lock true 2>/dev/null || true';

const PROJECT_DIR = /^\/opt\/[A-Za-z0-9][A-Za-z0-9._-]*$/;
const UPDATER_START = "<<'VC_SELF_UPDATE_EOF'\n";
const UPDATER_END = '\nVC_SELF_UPDATE_EOF\n';

/**
 * The updater script the installer writes: the heredoc body.
 * @returns {string}
 */
export function selfUpdateScript() {
  const text = readFileSync(SELF_UPDATE_SNIPPET, 'utf-8');
  const open = text.indexOf(UPDATER_START);
  const close = open === -1 ? -1 : text.indexOf(UPDATER_END, open + UPDATER_START.length);
  if (open === -1 || close === -1) {
    throw new Error(`${SELF_UPDATE_SNIPPET}: the updater heredoc markers are missing`);
  }
  return `${text.slice(open + UPDATER_START.length, close)}\n`;
}

/**
 * The installer for one project directory, or '' when no key ships.
 * @param {string} projectDir e.g. `/opt/<project>`
 * @param {string[]} [keys]
 * @returns {string}
 */
export function selfUpdateInstaller(projectDir, keys = channelKeys()) {
  if (keys.length === 0) return '';
  if (!PROJECT_DIR.test(projectDir)) {
    throw new Error(`self-update: ${JSON.stringify(projectDir)} is not a project directory`);
  }
  return [
    `VC_SELF_UPDATE_DIR='${projectDir}'`,
    `VC_SELF_UPDATE_KEYS='${keys.join('\n')}'`,
    readFileSync(SELF_UPDATE_SNIPPET, 'utf-8'),
  ].join('\n');
}

/**
 * A remote script that installs the updater first. The installer runs in a
 * subshell whose failure cannot stop the script.
 * @param {string} body
 * @param {string} projectDir
 * @param {string[]} [keys]
 * @returns {string}
 */
export function withSelfUpdate(body, projectDir, keys = channelKeys()) {
  const installer = selfUpdateInstaller(projectDir, keys);
  return installer ? `(\n${installer}) >/dev/null 2>&1 || true\n${body}` : body;
}
