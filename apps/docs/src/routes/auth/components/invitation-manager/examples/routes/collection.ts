// src/routes/api/invitations/+server.ts
import { invitations } from '#lib/server/invitations.js';

export const { GET, POST } = invitations;
