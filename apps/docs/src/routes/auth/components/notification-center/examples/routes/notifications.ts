// src/lib/server/notifications.ts
import {
  createNotificationRegistry,
  createNotificationService,
  createNotificationsHandlers,
  createSSEManager
} from '@urbicon-ui/auth/server';
import { repos } from '#lib/server/auth-setup.js';

// One entry for each kind of notification your app sends
const registry = createNotificationRegistry();
registry.register({
  key: 'order_shipped',
  title: (data) => `Order ${data.orderId} has shipped`,
  // body adds a second line and is written the same way
  url: (data) => `/orders/${data.orderId}`,
  // The ids of the users who get it
  recipients: async (data) => [data.userId as string]
});

const { notification } = repos;
if (!notification) throw new Error('The Notification model is missing');

export const sse = createSSEManager();
export const notifications = createNotificationService({
  registry,
  sse,
  repos: { notification }
});
// For the routes that list, read and delete
export const routes = createNotificationsHandlers(notifications);
