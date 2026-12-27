/**
 * The public keys a server accepts on carbon8's signed list of patches:
 * channel-keys.pem beside this file. Node's own modules only: the job that
 * holds the private keys imports this and installs nothing.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CHANNEL_KEYS_FILE = fileURLToPath(new URL('./channel-keys.pem', import.meta.url));
const PEM_BLOCK = /-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=\n]+-----END PUBLIC KEY-----/g;

/**
 * The public keys in a PEM text. A block holds base64 only, so each is safe
 * inside single quotes.
 * @param {string} [text]
 * @returns {string[]}
 */
export function channelKeys(text = readFileSync(CHANNEL_KEYS_FILE, 'utf-8')) {
  return text.match(PEM_BLOCK) ?? [];
}
