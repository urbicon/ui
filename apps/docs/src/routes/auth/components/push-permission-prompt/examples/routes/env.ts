// src/env.ts
import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
  // ...the variables you already have
  VAPID_PUBLIC_KEY: { public: true },
  VAPID_PRIVATE_KEY: {}
});
