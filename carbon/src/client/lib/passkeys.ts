/** Whether this browser can create and use passkeys (it needs https or localhost). */
export function passkeysSupported(): boolean {
  return typeof window.PublicKeyCredential === 'function';
}
