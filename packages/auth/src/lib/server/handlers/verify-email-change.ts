import type { RequestHandler } from '@sveltejs/kit';
import { hashToken } from '../auth.js';
import { voidResetToken } from '../credential-generation.js';
import type { AuthDeps } from '../deps.js';
import { enforceRateLimit, sharedLimiter } from '../rate-limit.js';
import { validateTokenInput } from '../validation.js';
import { notifyHook, parseBody, privateEndpoints } from './_shared.js';
import { authError } from './errors.js';

/**
 * Confirm a pending email change from the link sent to the new address. Not
 * session-gated — the link may be opened in a different browser than the one
 * that requested the change; control of the token (delivered to the new inbox)
 * is the proof. Existing sessions are intentionally left intact: an email change
 * is not a credential compromise, and `me`/the handle hook read the address from
 * the row, so the stale `email` claim in live access tokens is cosmetic. An
 * outstanding password-reset link does end: it was sent to the previous address,
 * which no longer speaks for the account.
 */
export function createVerifyEmailChangeHandler<R extends string>(
  deps: AuthDeps<R>
): { POST: RequestHandler } {
  // Shares the verify-email bucket — both are token-consume endpoints, and
  // `sharedLimiter` puts every factory reading one key on one counter, so the
  // configured `verifyEmail` budget is the budget across both.
  const rateLimiter = sharedLimiter(deps.config, 'verifyEmail');

  return privateEndpoints({
    POST: async ({ request, getClientAddress }) => {
      const limited = await enforceRateLimit(rateLimiter, getClientAddress());
      if (limited) return limited;

      const body = await parseBody(request, validateTokenInput);
      if (body instanceof Response) return body;
      const { token } = body.data;

      const tokenHash = hashToken(token);
      // Atomic claim: swaps email→pendingEmail + marks verified, or returns null
      // on an unknown/expired token or a target taken since the request.
      const user = await deps.repos.user.consumeEmailChangeToken(tokenHash);
      if (!user) {
        return authError('invalid_token', {
          message: 'Invalid or expired link, or the email is no longer available.'
        });
      }

      // Post-commit, like the hook below: the swap is done and its token spent,
      // so a failure here must not report the change as failed.
      try {
        const row = await deps.repos.user.findById(user.id);
        if (row) await voidResetToken(deps.repos.user, row);
      } catch (err) {
        deps.logger.error(
          `[auth] verify-email-change: failed to void the outstanding reset link (user ${user.id})`,
          err
        );
      }

      // user.email is the freshly-applied new address — the swap has already
      // committed.
      await notifyHook(
        deps,
        { site: 'verify-email-change', subject: user.id },
        'onEmailChanged',
        user.id,
        user.email
      );

      return Response.json({ success: true });
    }
  });
}
