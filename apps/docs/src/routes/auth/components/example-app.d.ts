// The modules of the reader's app that the printed examples import. They exist
// nowhere on this site; declaring them lets svelte-check read `examples/routes/*.ts`.

declare module '#lib/server/auth-setup.js' {
  export const authDeps: import('@urbicon-ui/auth/server').AuthDeps<'ADMIN' | 'USER'>;
  export const repos: import('@urbicon-ui/auth/server').Repositories<'ADMIN' | 'USER'>;
}

declare module '#lib/server/invitations.js' {
  export const invitations: ReturnType<
    typeof import('@urbicon-ui/auth/server').createInvitationHandlers
  >;
}

declare module '#lib/server/passkey.js' {
  export const passkey: ReturnType<typeof import('@urbicon-ui/auth/server').createPasskeyHandlers>;
}

declare module '#lib/server/sessions.js' {
  export const sessions: ReturnType<
    typeof import('@urbicon-ui/auth/server').createSessionsHandlers
  >;
}

declare module '#lib/server/two-factor.js' {
  export const twoFactor: ReturnType<
    typeof import('@urbicon-ui/auth/server').createTwoFactorHandlers
  >;
}

declare module '#lib/server/notifications.js' {
  type Server = typeof import('@urbicon-ui/auth/server');
  export const notifications: import('@urbicon-ui/auth/server').NotificationService;
  export const routes: ReturnType<Server['createNotificationsHandlers']>;
  export const sse: import('@urbicon-ui/auth/server').SSEManager;
  export const pushRoute: ReturnType<Server['createPushSubscriptionHandler']>;
}

declare module '#lib/NotificationBell.svelte' {
  const NotificationBell: import('svelte').Component;
  export default NotificationBell;
}

declare module '$app/env/private' {
  export const VAPID_PRIVATE_KEY: string;
}

declare module '$app/env/public' {
  export const VAPID_PUBLIC_KEY: string;
}
