// src/routes/api/auth/sessions/+server.ts
import { sessions } from '#lib/server/sessions.js';

export const { GET } = sessions.list;
