import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  base64UrlToBuffer,
  bufferToBase64Url,
  createCredential,
  getAssertion
} from './webauthn.js';

describe('webauthn base64url codecs', () => {
  it('round-trips arbitrary bytes', () => {
    const bytes = new Uint8Array([0, 1, 0xfb, 0xff, 0x7e, 128]);
    const encoded = bufferToBase64Url(bytes.buffer as ArrayBuffer);
    expect(encoded).not.toMatch(/[+/=]/);
    expect(new Uint8Array(base64UrlToBuffer(encoded))).toEqual(bytes);
  });

  it('decodes padded input and matches the platform encoding', () => {
    const bytes = new Uint8Array([0xfb, 0xff, 0x7e]);
    expect(bufferToBase64Url(bytes.buffer as ArrayBuffer)).toBe(
      Buffer.from(bytes).toString('base64url')
    );
    expect(new Uint8Array(base64UrlToBuffer(Buffer.from(bytes).toString('base64')))).toEqual(bytes);
  });
});

describe('webauthn ceremonies', () => {
  const buffer = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
  const stub = (credentials: Partial<CredentialsContainer>) =>
    vi.stubGlobal('navigator', { credentials });
  afterEach(() => vi.unstubAllGlobals());

  it('getAssertion hands the browser bytes and the server base64url', async () => {
    const get = vi.fn(async () => ({
      id: 'YzE',
      rawId: buffer('c1'),
      type: 'public-key',
      response: {
        clientDataJSON: buffer('{}'),
        authenticatorData: buffer('data'),
        signature: buffer('sig'),
        userHandle: buffer('user-1')
      }
    }));
    stub({ get } as unknown as CredentialsContainer);

    const assertion = await getAssertion({
      challenge: bufferToBase64Url(buffer('challenge')),
      allowCredentials: [{ id: 'YzE', type: 'public-key' }],
      userVerification: 'required'
    });

    expect(get).toHaveBeenCalledWith({
      publicKey: {
        challenge: buffer('challenge'),
        allowCredentials: [{ id: buffer('c1'), type: 'public-key' }],
        userVerification: 'required'
      }
    });
    expect(assertion).toEqual({
      id: 'YzE',
      rawId: 'YzE',
      type: 'public-key',
      response: {
        clientDataJSON: bufferToBase64Url(buffer('{}')),
        authenticatorData: bufferToBase64Url(buffer('data')),
        signature: bufferToBase64Url(buffer('sig')),
        userHandle: bufferToBase64Url(buffer('user-1'))
      }
    });
  });

  it('createCredential decodes the user id and the excluded credentials too', async () => {
    const create = vi.fn(async () => null);
    stub({ create } as unknown as CredentialsContainer);

    const created = await createCredential({
      challenge: bufferToBase64Url(buffer('challenge')),
      rp: { name: 'App' },
      user: { id: bufferToBase64Url(buffer('user-1')), name: 'a@b.c', displayName: 'A' },
      pubKeyCredParams: [],
      excludeCredentials: [{ id: 'YzE', type: 'public-key' }]
    });

    expect(created).toBeNull();
    expect(create).toHaveBeenCalledWith({
      publicKey: {
        challenge: buffer('challenge'),
        rp: { name: 'App' },
        user: { id: buffer('user-1'), name: 'a@b.c', displayName: 'A' },
        pubKeyCredParams: [],
        excludeCredentials: [{ id: buffer('c1'), type: 'public-key' }]
      }
    });
  });
});
