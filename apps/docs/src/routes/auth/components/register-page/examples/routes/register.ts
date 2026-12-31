// src/routes/api/auth/register/+server.ts
import { createRegisterHandler } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const { POST } = createRegisterHandler(authDeps);
