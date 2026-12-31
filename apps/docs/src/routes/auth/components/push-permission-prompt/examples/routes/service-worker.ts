// src/service-worker.ts
/// <reference lib="webworker" />
import * as push from '@urbicon-ui/auth/sw';

const sw = globalThis.self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('push', push.handlePushEvent);
sw.addEventListener('notificationclick', push.handleNotificationClick);
