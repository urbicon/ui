// src/routes/api/auth/account/2fa/enable/+server.ts
import { twoFactor } from '#lib/server/two-factor.js';

export const { POST } = twoFactor.enable;
