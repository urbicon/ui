// src/routes/api/auth/account/change-email/+server.ts
import { createChangeEmailHandler } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const { POST } = createChangeEmailHandler(authDeps);
