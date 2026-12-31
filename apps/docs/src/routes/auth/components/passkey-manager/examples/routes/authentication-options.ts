// src/routes/api/auth/passkey/authentication-options/+server.ts
import { passkey } from '#lib/server/passkey.js';

export const { POST } = passkey.authenticationOptions;
