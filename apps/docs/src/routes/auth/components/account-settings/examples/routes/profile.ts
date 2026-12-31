// src/routes/api/auth/account/profile/+server.ts
import { createUpdateProfileHandler } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const { POST } = createUpdateProfileHandler(authDeps);
