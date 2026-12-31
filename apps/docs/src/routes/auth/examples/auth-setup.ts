// src/lib/server/auth-setup.ts
// Never deploy this: its secret and password are public
import { createAuthDeps, hashPassword } from '@urbicon-ui/auth/server';
import { createInMemoryRepos } from '@urbicon-ui/auth/server/adapters/in-memory';
import { createConsoleEmailTransport } from '@urbicon-ui/auth/server/email/console';

export const authDeps = createAuthDeps({
  config: {
    // cookieSecure: false is for http://localhost only
    jwt: { secret: 'dev-secret-change-me', cookieSecure: false },
    appUrl: 'http://localhost:5173' // where links in mails lead
  },
  repos: createInMemoryRepos(), // forgets everything on restart
  email: createConsoleEmailTransport() // prints mails to the terminal
});

// The store starts empty, so create the user you sign in with
await authDeps.repos.user.create({
  email: 'you@example.com',
  name: 'You',
  role: 'ADMIN',
  passwordHash: await hashPassword('dev-password')
});
