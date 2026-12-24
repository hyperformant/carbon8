import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

/**
 * A software authenticator: one ES256 passkey that answers the WebAuthn
 * options the server sends the way a browser and its authenticator do
 * (attestation "none"). `opts` break one thing at a time.
 */
type Break = { origin?: string; rpId?: string; userVerified?: boolean; challenge?: string };

const b64u = (b: Buffer) => b.toString('base64url');
const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest();

/** CBOR byte string (up to 255 bytes) and text string (up to 23). */
const cborBytes = (b: Buffer) => Buffer.concat([Buffer.from([0x58, b.length]), b]);
const cborText = (s: string) => Buffer.concat([Buffer.from([0x60 + s.length]), Buffer.from(s)]);

export class SoftwarePasskey {
  private readonly keys = generateKeyPairSync('ec', { namedCurve: 'P-256' });

  constructor(
    private readonly origin: string,
    readonly id = randomBytes(32)
  ) {}

  private clientData(type: string, challenge: string, opts: Break) {
    return Buffer.from(
      JSON.stringify({
        type,
        challenge: opts.challenge ?? challenge,
        origin: opts.origin ?? this.origin,
        crossOrigin: false,
      })
    );
  }

  /** RP id hash, flags (user present, user verified, plus `extra`), counter 0. */
  private authData(opts: Break, extra = 0) {
    const flags = 0x01 | (opts.userVerified === false ? 0 : 0x04) | extra;
    const rpId = opts.rpId ?? new URL(this.origin).hostname;
    return Buffer.concat([sha256(rpId), Buffer.from([flags, 0, 0, 0, 0])]);
  }

  register(options: { challenge: string }, opts: Break = {}) {
    const jwk = this.keys.publicKey.export({ format: 'jwk' });
    // COSE key: {1: 2 (EC2), 3: -7 (ES256), -1: 1 (P-256), -2: x, -3: y}
    const cose = Buffer.concat([
      Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]),
      cborBytes(Buffer.from(jwk.x as string, 'base64url')),
      Buffer.from([0x22]),
      cborBytes(Buffer.from(jwk.y as string, 'base64url')),
    ]);
    const authData = Buffer.concat([
      this.authData(opts, 0x40),
      Buffer.alloc(16), // AAGUID
      Buffer.from([0, this.id.length]),
      this.id,
      cose,
    ]);
    const attestationObject = Buffer.concat([
      Buffer.from([0xa3]),
      cborText('fmt'),
      cborText('none'),
      cborText('attStmt'),
      Buffer.from([0xa0]),
      cborText('authData'),
      cborBytes(authData),
    ]);
    return {
      id: b64u(this.id),
      rawId: b64u(this.id),
      type: 'public-key',
      response: {
        clientDataJSON: b64u(this.clientData('webauthn.create', options.challenge, opts)),
        attestationObject: b64u(attestationObject),
        transports: ['internal'],
      },
    };
  }

  signIn(options: { challenge: string }, opts: Break = {}) {
    const clientData = this.clientData('webauthn.get', options.challenge, opts);
    const authData = this.authData(opts);
    const signature = sign(
      'sha256',
      Buffer.concat([authData, sha256(clientData)]),
      this.keys.privateKey
    );
    return {
      id: b64u(this.id),
      rawId: b64u(this.id),
      type: 'public-key',
      response: {
        clientDataJSON: b64u(clientData),
        authenticatorData: b64u(authData),
        signature: b64u(signature),
      },
    };
  }
}
