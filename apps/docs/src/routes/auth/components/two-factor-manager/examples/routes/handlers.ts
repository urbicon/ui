// src/lib/server/two-factor.ts
import { createTwoFactorHandlers } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const twoFactor = createTwoFactorHandlers(authDeps);
