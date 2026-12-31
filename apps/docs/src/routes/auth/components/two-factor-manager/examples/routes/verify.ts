// src/routes/api/auth/2fa/verify/+server.ts
import { twoFactor } from '#lib/server/two-factor.js';

export const { POST } = twoFactor.verify;
