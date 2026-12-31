// src/lib/server/notifications.ts
import {
  createNotificationRegistry,
  createNotificationService,
  createNotificationsHandlers,
  createPushService,
  createPushSubscriptionHandler,
  createSSEManager
} from '@urbicon-ui/auth/server';
import { repos } from '#lib/server/auth-setup.js';
import { VAPID_PRIVATE_KEY } from '$app/env/private';
import { VAPID_PUBLIC_KEY } from '$app/env/public';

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

const { notification, pushSubscription } = repos;
if (!notification || !pushSubscription) {
  throw new Error('A model for notifications or push is missing');
}

export const sse = createSSEManager();
export const notifications = createNotificationService({
  registry,
  sse,
  push: createPushService({
    publicKey: VAPID_PUBLIC_KEY,
    privateKey: VAPID_PRIVATE_KEY,
    // Where the browser's push service can reach you
    subject: 'mailto:you@example.com'
  }),
  repos: { notification, pushSubscription }
});
// For the routes that list, read and delete
export const routes = createNotificationsHandlers(notifications);
export const pushRoute = createPushSubscriptionHandler(pushSubscription);
