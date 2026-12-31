// The modules of the reader's app that the printed examples import. They exist
// nowhere on this site; declaring them lets svelte-check read `examples/routes/*.ts`.

declare module '#lib/server/auth-setup.js' {
  export const authDeps: import('@urbicon-ui/auth/server').AuthDeps<'ADMIN' | 'USER'>;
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
