// src/routes/api/auth/account/2fa/disable/+server.ts
import { twoFactor } from '#lib/server/two-factor.js';

export const { POST } = twoFactor.disable;
