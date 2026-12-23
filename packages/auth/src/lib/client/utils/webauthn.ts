/**
 * The browser half of the WebAuthn ceremonies: challenges and credential ids
 * arrive base64url-encoded from the server and must become ArrayBuffers for
 * `navigator.credentials`, and the credential payloads go back the other way.
 */

/** base64url (padded or not) → ArrayBuffer. */
export function base64UrlToBuffer(b64url: string): ArrayBuffer {
  const padding = '='.repeat((4 - (b64url.length % 4)) % 4);
  const base64 = (b64url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer as ArrayBuffer;
}

/** ArrayBuffer → unpadded base64url. */
export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const decodeIds = (list: PublicKeyCredentialDescriptorJSON[] = []) =>
  list.map((c) => ({ ...c, id: base64UrlToBuffer(c.id) })) as PublicKeyCredentialDescriptor[];

/**
 * Ask the browser to sign the server's request options with a passkey. Returns
 * the assertion as the server expects it, or `null` when the browser hands back
 * nothing; a cancelled prompt throws a `NotAllowedError`.
 */
export async function getAssertion(options: PublicKeyCredentialRequestOptionsJSON) {
  const credential = (await navigator.credentials.get({
    publicKey: {
      ...options,
      challenge: base64UrlToBuffer(options.challenge),
      allowCredentials: decodeIds(options.allowCredentials)
    } as PublicKeyCredentialRequestOptions
  })) as PublicKeyCredential | null;
  if (!credential) return null;
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: bufferToBase64Url(credential.rawId),
    type: credential.type,
    response: {
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      authenticatorData: bufferToBase64Url(response.authenticatorData),
      signature: bufferToBase64Url(response.signature),
      userHandle: response.userHandle ? bufferToBase64Url(response.userHandle) : undefined
    }
  };
}

/** Ask the browser to create a passkey for the server's creation options; see {@link getAssertion}. */
export async function createCredential(options: PublicKeyCredentialCreationOptionsJSON) {
  const credential = (await navigator.credentials.create({
    publicKey: {
      ...options,
      challenge: base64UrlToBuffer(options.challenge),
      user: { ...options.user, id: base64UrlToBuffer(options.user.id) },
      excludeCredentials: decodeIds(options.excludeCredentials)
    } as PublicKeyCredentialCreationOptions
  })) as PublicKeyCredential | null;
  if (!credential) return null;
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    id: credential.id,
    rawId: bufferToBase64Url(credential.rawId),
    type: credential.type,
    response: {
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      attestationObject: bufferToBase64Url(response.attestationObject),
      transports: response.getTransports?.() ?? []
    }
  };
}
