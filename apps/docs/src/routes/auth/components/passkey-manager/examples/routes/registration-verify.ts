// src/routes/api/auth/passkey/registration-verify/+server.ts
import { passkey } from '#lib/server/passkey.js';

export const { POST } = passkey.registrationVerify;
