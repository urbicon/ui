// src/routes/api/auth/sessions/revoke/+server.ts
import { sessions } from '#lib/server/sessions.js';

export const { POST } = sessions.revoke;
