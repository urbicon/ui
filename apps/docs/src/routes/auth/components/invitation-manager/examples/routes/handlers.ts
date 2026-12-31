// src/lib/server/invitations.ts
import { createInvitationHandlers } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const invitations = createInvitationHandlers(authDeps, {
  // Who may list, send and delete invitations. Everyone else gets a 403.
  authorize: (user) => user.role === 'ADMIN',
  // The roles an invitation may carry. Any other is refused.
  roles: ['ADMIN', 'USER']
});
