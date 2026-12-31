// src/routes/api/auth/reset-password/+server.ts
import { createResetPasswordHandler } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const { POST } = createResetPasswordHandler(authDeps);
