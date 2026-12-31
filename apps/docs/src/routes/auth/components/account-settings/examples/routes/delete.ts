// src/routes/api/auth/account/delete/+server.ts
import { createDeleteAccountHandler } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const { POST } = createDeleteAccountHandler(authDeps);
