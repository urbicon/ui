import type { RequestHandler } from '@sveltejs/kit';
import { endCredentialGeneration, replacePasswordHash } from '../credential-generation.js';
import type { AuthDeps } from '../deps.js';
import { hashPassword } from '../password.js';
import { enforceRateLimit, sharedLimiter } from '../rate-limit.js';
import { establishSession, resolveSessionMeta } from '../session.js';
import { validateChangePasswordInput } from '../validation.js';
import {
  notifyHook,
  parseBody,
  passwordRefusal,
  privateEndpoints,
  requireSessionUser,
  verifyCurrentPassword
} from './_shared.js';
import { authError } from './errors.js';

/**
 * Authenticated password change. Re-auth (current password) is required, the
 * new password must pass the configured strength policy, and on success every
 * *other* session is invalidated while the current device stays signed in. A
 * pending address change ends with the old password too; an outstanding reset
 * link does not, because it belongs to the mailbox.
 */
export function createChangePasswordHandler<R extends string>(
  deps: AuthDeps<R>
): { POST: RequestHandler } {
  const rateLimiter = sharedLimiter(deps.config, 'changePassword');

  return privateEndpoints({
    POST: async (event) => {
      const { request, cookies, getClientAddress } = event;
      const limited = await enforceRateLimit(rateLimiter, getClientAddress());
      if (limited) return limited;

      const user = await requireSessionUser(deps, cookies);
      if (!user) return authError('not_authenticated');

      const body = await parseBody(request, validateChangePasswordInput);
      if (body instanceof Response) return body;
      const { currentPassword, newPassword } = body.data;

      // Re-auth: confirm the current password before allowing the change.
      if (!(await verifyCurrentPassword(user, currentPassword, deps))) {
        return authError('current_password_incorrect');
      }

      const weakPassword = passwordRefusal(newPassword, deps.config.password);
      if (weakPassword) return weakPassword;

      const newHash = await hashPassword(newPassword, deps.config.password);
      // Only over the hash the current password was checked against: a reset
      // that landed while hashing has set a newer password, and that one stands.
      if (!(await replacePasswordHash(deps.repos.user, user, newHash))) {
        return authError('current_password_incorrect');
      }

      // The same teardown reset-password does — but because a voluntary change
      // isn't a compromise, THIS device is signed in again in the new
      // generation while all others drop. Unless the password on the returned
      // row is no longer the one just set: then a reset came right behind, and
      // this device belongs to what it ended.
      const renewed = await endCredentialGeneration(deps, user.id);
      if (renewed?.passwordHash === newHash) {
        // Post-commit like the hook below: a retry would fail on the current
        // password, so a store failure here costs this device its session, not
        // the answer.
        try {
          await establishSession(
            cookies,
            renewed,
            deps.config,
            deps.repos,
            resolveSessionMeta(event, deps.config)
          );
        } catch (err) {
          deps.logger.error(
            `[auth] change-password: the password is changed, but this device could not be signed in again (user ${user.id}); signing in with the new password works`,
            err
          );
        }
      }

      // Post-commit: the password is already changed.
      await notifyHook(
        deps,
        { site: 'change-password', subject: user.id },
        'onPasswordChanged',
        user.id
      );

      return Response.json({ success: true });
    }
  });
}
