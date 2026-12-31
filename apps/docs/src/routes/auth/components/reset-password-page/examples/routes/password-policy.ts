// src/routes/api/auth/password-policy/+server.ts
import { createPasswordPolicyHandler } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const { GET } = createPasswordPolicyHandler(authDeps);
