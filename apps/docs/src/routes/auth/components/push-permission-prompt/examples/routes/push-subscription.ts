// src/routes/api/notifications/push-subscription/+server.ts
import { pushRoute } from '#lib/server/notifications.js';

export const { POST, DELETE } = pushRoute;
