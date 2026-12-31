// src/hooks.server.ts
import { createAuthHandle, DEFAULT_PUBLIC_ROUTES } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const handle = createAuthHandle({
  config: authDeps.config,
  repos: authDeps.repos,
  publicRoutes: [
    ...DEFAULT_PUBLIC_ROUTES, // the auth pages and /api/auth/
    { path: '/', exact: true }, // the landing page and nothing below it
    '/pricing' // everything that starts with /pricing
  ]
});
