// src/routes/api/auth/verify-email/+server.ts
import { createVerifyEmailHandler } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const { POST } = createVerifyEmailHandler(authDeps);
