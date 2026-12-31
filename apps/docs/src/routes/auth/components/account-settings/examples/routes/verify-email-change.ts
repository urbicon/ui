// src/routes/api/auth/verify-email-change/+server.ts
import { createVerifyEmailChangeHandler } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const { POST } = createVerifyEmailChangeHandler(authDeps);
