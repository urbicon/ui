// src/routes/api/auth/account/2fa/setup/+server.ts
import { twoFactor } from '#lib/server/two-factor.js';

export const { POST } = twoFactor.setup;
