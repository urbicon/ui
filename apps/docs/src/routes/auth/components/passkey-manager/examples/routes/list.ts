// src/routes/api/auth/passkey/list/+server.ts
import { passkey } from '#lib/server/passkey.js';

export const { GET } = passkey.list;
