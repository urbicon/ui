// src/lib/server/orders.ts
import { notifications } from '#lib/server/notifications.js';

export async function shipOrder(order: { id: string; userId: string }) {
  // ...your own code, then:
  await notifications.send('order_shipped', {
    orderId: order.id,
    userId: order.userId
  });
}
