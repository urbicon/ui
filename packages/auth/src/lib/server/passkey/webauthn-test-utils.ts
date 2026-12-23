// WebAuthn ceremony fixtures: a real, signed ES256 assertion built the way a
// FIDO2 authenticator emits one (COSE EC2 key, DER signature, authData flag
// byte), and a software authenticator that also registers. Shared by the unit
// tests of `verifyAssertion` and by the handler tests that drive complete
// ceremonies, so both sides mint their credentials from one implementation.
//
// Test-only — never imported by published entry points.

import { base64UrlDecode, base64UrlEncode } from '../encoding.js';
import type {
  AuthenticationCredentialJSON,
  RegistrationCredentialJSON,
  WebAuthnConfig
} from './webauthn.js';

/** base64url-encode a string (no padding) — clientDataJSON travels this way. */
export const b64url = (s: string) =>
  btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Minimal CBOR encoder — just enough for a COSE public key. */
export function cborInt(n: number): number[] {
  if (n >= 0) {
    if (n < 24) return [n];
    if (n < 0x100) return [0x18, n];
    return [0x19, (n >> 8) & 0xff, n & 0xff];
  }
  const v = -1 - n;
  if (v < 24) return [0x20 | v];
  if (v < 0x100) return [0x38, v];
  return [0x39, (v >> 8) & 0xff, v & 0xff];
}

export function cborBytes(b: Uint8Array): number[] {
  const len = b.length;
  const head = len < 24 ? [0x40 | len] : len < 0x100 ? [0x58, len] : [0x59, len >> 8, len & 0xff];
  return [...head, ...Array.from(b)];
}

/** COSE_Key for an EC2 / P-256 / ES256 public key: {1:2, 3:-7, -1:1, -2:x, -3:y}. */
export function coseEc2Key(x: Uint8Array, y: Uint8Array): Uint8Array {
  const entries = [
    [...cborInt(1), ...cborInt(2)],
    [...cborInt(3), ...cborInt(-7)],
    [...cborInt(-1), ...cborInt(1)],
    [...cborInt(-2), ...cborBytes(x)],
    [...cborInt(-3), ...cborBytes(y)]
  ];
  return new Uint8Array([0xa0 | entries.length, ...entries.flat()]);
}

/** raw r‖s (64 bytes) → minimal ASN.1 DER, the form a FIDO2 authenticator emits. */
export function rawToDer(raw: Uint8Array): Uint8Array {
  const enc = (bytes: Uint8Array): number[] => {
    let i = 0;
    while (i < bytes.length - 1 && bytes[i] === 0) i++;
    let v = Array.from(bytes.subarray(i));
    if (v[0] & 0x80) v = [0, ...v];
    return [0x02, v.length, ...v];
  };
  const body = [...enc(raw.subarray(0, 32)), ...enc(raw.subarray(32))];
  return new Uint8Array([0x30, body.length, ...body]);
}

export function concatBytes(...arrs: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrs) {
    out.set(a, o);
    o += a.length;
  }
  return out;
}

async function generateEs256Key() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify'
  ]);
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  return {
    privateKey: kp.privateKey,
    publicKey: coseEc2Key(base64UrlDecode(jwk.x ?? ''), base64UrlDecode(jwk.y ?? ''))
  };
}

export interface Es256AssertionOptions {
  challenge: string;
  signCount?: number;
  /** Sign over corrupted data → valid DER but a cryptographically wrong signature. */
  tamper?: boolean;
  /** Emit structurally broken DER bytes. */
  breakDer?: boolean;
  /** Mint the authenticator data for a different RP (rpIdHash mismatch case). */
  rpId?: string;
  /** authData flag byte; defaults to UP|UV (0x05), what a UV-capable authenticator emits. */
  flags?: number;
  /** Credential id echoed in the credential JSON. */
  credentialId?: string;
}

/** Assemble a complete, signed ES256 assertion + the matching stored COSE key. */
export async function buildEs256Assertion(
  config: Pick<WebAuthnConfig, 'rpId' | 'origin'>,
  opts: Es256AssertionOptions
): Promise<{ credential: AuthenticationCredentialJSON; publicKey: Uint8Array }> {
  const { privateKey, publicKey } = await generateEs256Key();
  return { credential: await signEs256Assertion(config, privateKey, opts), publicKey };
}

async function signEs256Assertion(
  config: Pick<WebAuthnConfig, 'rpId' | 'origin'>,
  privateKey: CryptoKey,
  opts: Es256AssertionOptions
): Promise<AuthenticationCredentialJSON> {
  const clientDataBytes = new TextEncoder().encode(
    JSON.stringify({ type: 'webauthn.get', challenge: opts.challenge, origin: config.origin })
  );
  const clientDataHash = new Uint8Array(await crypto.subtle.digest('SHA-256', clientDataBytes));

  // Assertion authenticatorData: rpIdHash(32) ‖ flags(1) ‖ signCount(4).
  const rpIdHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(opts.rpId ?? config.rpId))
  );
  const tail = new Uint8Array(5);
  tail[0] = opts.flags ?? 0x05;
  new DataView(tail.buffer).setUint32(1, opts.signCount ?? 1, false);
  const authData = concatBytes(rpIdHash, tail);

  const signedData = concatBytes(authData, clientDataHash);
  const toSign = signedData.slice();
  if (opts.tamper) toSign[0] ^= 0xff; // verifier reconstructs the untampered data
  const rawSig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, toSign)
  );
  let der = rawToDer(rawSig);
  if (opts.breakDer) der = der.subarray(0, 4); // truncated → unparseable

  const credentialId = opts.credentialId ?? 'test-cred-id';
  return {
    id: credentialId,
    rawId: b64url(credentialId),
    type: 'public-key',
    response: {
      clientDataJSON: base64UrlEncode(clientDataBytes),
      authenticatorData: base64UrlEncode(authData),
      signature: base64UrlEncode(der)
    }
  };
}

const cborText = (s: string): number[] => {
  const bytes = new TextEncoder().encode(s);
  return [0x60 | bytes.length, ...bytes];
};

/**
 * A passkey that registers and signs, as one device holds it: `create` answers
 * creation options with an attestation (format `none`, UP|UV|AT), `get` answers
 * request options with an assertion whose sign counter goes up each time.
 */
export async function createSoftwarePasskey(
  config: Pick<WebAuthnConfig, 'rpId' | 'origin'>,
  name: string
) {
  const { privateKey, publicKey } = await generateEs256Key();
  const rawId = new TextEncoder().encode(name);
  const id = base64UrlEncode(rawId);
  let signCount = 0;

  return {
    id,
    async create({ challenge }: { challenge: string }): Promise<RegistrationCredentialJSON> {
      const rpIdHash = new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(config.rpId))
      );
      // authenticatorData: rpIdHash(32) ‖ flags(1) ‖ signCount(4) ‖ aaguid(16) ‖ idLength(2) ‖ id ‖ key
      const authData = concatBytes(
        rpIdHash,
        new Uint8Array([0x45, 0, 0, 0, 0]),
        new Uint8Array(16),
        new Uint8Array([rawId.length >> 8, rawId.length & 0xff]),
        rawId,
        publicKey
      );
      const attestation = new Uint8Array([
        0xa3,
        ...cborText('fmt'),
        ...cborText('none'),
        ...cborText('attStmt'),
        0xa0,
        ...cborText('authData'),
        ...cborBytes(authData)
      ]);
      return {
        id,
        rawId: id,
        type: 'public-key',
        response: {
          clientDataJSON: base64UrlEncode(
            new TextEncoder().encode(
              JSON.stringify({ type: 'webauthn.create', challenge, origin: config.origin })
            )
          ),
          attestationObject: base64UrlEncode(attestation),
          transports: ['internal']
        }
      };
    },
    get: ({ challenge }: { challenge: string }, opts: Partial<Es256AssertionOptions> = {}) =>
      signEs256Assertion(config, privateKey, {
        challenge,
        credentialId: id,
        signCount: ++signCount,
        ...opts
      })
  };
}
