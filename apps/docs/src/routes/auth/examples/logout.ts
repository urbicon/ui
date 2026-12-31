// src/routes/api/auth/logout/+server.ts
import { createLogoutHandler } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const { POST } = createLogoutHandler(authDeps);
