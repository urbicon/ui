// src/routes/api/notifications/stream/+server.ts
import { createStreamHandler } from '@urbicon-ui/auth/server';
import { sse } from '#lib/server/notifications.js';

export const { GET } = createStreamHandler(sse);
