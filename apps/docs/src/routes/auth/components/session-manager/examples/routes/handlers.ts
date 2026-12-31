// src/lib/server/sessions.ts
import { createSessionsHandlers } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const sessions = createSessionsHandlers(authDeps);
