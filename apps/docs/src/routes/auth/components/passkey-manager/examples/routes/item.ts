// src/routes/api/auth/passkey/[credentialId]/+server.ts
import { passkey } from '#lib/server/passkey.js';

export const { DELETE, PATCH } = passkey.item;
