import type { RequestHandler } from '@sveltejs/kit';
import { hashToken } from '../auth.js';
import { endCredentialGeneration } from '../credential-generation.js';
import type { AuthDeps } from '../deps.js';
import { hashPassword } from '../password.js';
import { enforceRateLimit, sharedLimiter } from '../rate-limit.js';
import { validateResetPasswordInput } from '../validation.js';
import { notifyHook, parseBody, passwordRefusal, privateEndpoints } from './_shared.js';
import { authError } from './errors.js';

/**
 * The address of the account a reset link belongs to, for the `email` prop of
 * `<ResetPasswordPage>`, or `null` when the token is missing, unknown, used or
 * expired. The token stays valid.
 *
 * Whoever opens a valid link learns the address; they could set the password
 * with it as well. Look it up like this rather than put it in the link, which
 * ends up in browser histories and server logs, and answer the page with
 * `cache-control: no-store`.
 *
 * Throws, whatever the token, when the user repository has no
 * `findByResetToken`. Both shipped adapters have it; an adapter of your own may
 * not, because the method is optional.
 */
export async function findResetTokenEmail<R extends string>(
  deps: Pick<AuthDeps<R>, 'repos'>,
  token: string | null | undefined
): Promise<string | null> {
  const users = deps.repos.user;
  if (!users.findByResetToken) {
    throw new Error(
      '[auth] findResetTokenEmail() needs `findByResetToken` on the user repository, and this ' +
        'adapter does not implement it. See docs/AUTH.md, "Adapter Authoring Guide".'
    );
  }
  if (!token) return null;
  return (await users.findByResetToken(hashToken(token)))?.email ?? null;
}

export function createResetPasswordHandler<R extends string>(
  deps: AuthDeps<R>
): { POST: RequestHandler } {
  const rateLimiter = sharedLimiter(deps.config, 'resetPassword');

  return privateEndpoints({
    POST: async ({ request, getClientAddress }) => {
      const limited = await enforceRateLimit(rateLimiter, getClientAddress());
      if (limited) return limited;

      const body = await parseBody(request, validateResetPasswordInput);
      if (body instanceof Response) return body;
      const { token, password } = body.data;

      const weakPassword = passwordRefusal(password, deps.config.password);
      if (weakPassword) return weakPassword;

      // Hash before claiming so the expensive PBKDF2 work sits outside the
      // claim→write window: a successful claim is followed immediately by the
      // password write, keeping the token-consumed and password-changed states
      // in lockstep even if the process dies mid-handler.
      const newHash = await hashPassword(password, deps.config.password);

      const tokenHash = hashToken(token);
      // Atomic single-use claim: clears the reset token and returns its owner.
      // A second concurrent attempt with the same token gets null → 400.
      const user = await deps.repos.user.consumeResetToken(tokenHash);
      if (!user) {
        return authError('invalid_token', { message: 'Invalid or expired reset token.' });
      }

      await deps.repos.user.updatePassword(user.id, newHash);

      // Sessions, pending second-factor steps, a pending address change: whoever
      // held the old password may have started any of them. A step that fails is
      // logged and does not turn the answer into an error.
      await endCredentialGeneration(deps, user.id);

      // Post-commit: the token is spent and the new password is live, so a
      // throwing hook must not report the reset as failed.
      await notifyHook(
        deps,
        { site: 'reset-password', subject: user.id },
        'onPasswordChanged',
        user.id
      );

      return Response.json({ success: true });
    }
  });
}
