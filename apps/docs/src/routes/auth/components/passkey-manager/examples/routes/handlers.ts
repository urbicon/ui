// src/lib/server/passkey.ts
import { createPasskeyHandlers } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

// Taken from your `appUrl`: localhost and production each get their own
const { hostname, origin } = new URL(authDeps.config.appUrl);

export const passkey = createPasskeyHandlers(authDeps, {
  rpName: 'Acme', // your product's name
  rpId: hostname, // the domain the passkeys belong to
  origin // has to match the address in the browser exactly
});
