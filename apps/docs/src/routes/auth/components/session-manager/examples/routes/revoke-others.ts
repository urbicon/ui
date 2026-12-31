// src/routes/api/auth/sessions/revoke-others/+server.ts
import { sessions } from '#lib/server/sessions.js';

export const { POST } = sessions.revokeOthers;
