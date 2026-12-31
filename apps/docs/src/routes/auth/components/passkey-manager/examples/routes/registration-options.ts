// src/routes/api/auth/passkey/registration-options/+server.ts
import { passkey } from '#lib/server/passkey.js';

export const { POST } = passkey.registrationOptions;
