// src/routes/api/auth/passkey/authentication-verify/+server.ts
import { passkey } from '#lib/server/passkey.js';

export const { POST } = passkey.authenticationVerify;
