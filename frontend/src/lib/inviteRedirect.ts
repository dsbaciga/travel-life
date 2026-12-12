import { safeRedirectPath } from './authRedirect';
import type { TripInvitation } from '../types/collaboration';

/** Share tokens and invitation tokens are 32 random bytes, hex encoded. */
const INVITE_TOKEN_PATTERN = /^[a-f0-9]{64}$/;

export function isInviteToken(value: string | null | undefined): value is string {
  return typeof value === 'string' && INVITE_TOKEN_PATTERN.test(value);
}

/** The page an emailed trip invitation opens. */
export function tripInvitePath(token: string): string {
  return `/trip-invite?token=${encodeURIComponent(token)}`;
}

/** Query string that sends someone back to `path` after signing in or up ('' for no path). */
export function redirectQuery(path: string | null | undefined): string {
  const safe = safeRedirectPath(path, '');
  return safe ? `?redirect=${encodeURIComponent(safe)}` : '';
}

/**
 * Where a new account lands after accepting an app invitation. An explicit, internal `redirect`
 * wins. Otherwise a person who also has a trip waiting is taken to that invitation (one tap to
 * join), and everyone else goes to the dashboard. A failing lookup never blocks the sign-up.
 */
export async function pathAfterInviteSignup(
  redirectParam: string | null | undefined,
  fetchPendingTripInvitations: () => Promise<Pick<TripInvitation, 'token' | 'createdAt'>[]>
): Promise<string> {
  const explicit = safeRedirectPath(redirectParam, '');
  if (explicit) return explicit;

  try {
    const pending = await fetchPendingTripInvitations();
    const newest = [...pending]
      .filter((invitation) => isInviteToken(invitation.token))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
    // With several waiting, the dashboard lists them all.
    if (newest && pending.length === 1) return tripInvitePath(newest.token as string);
  } catch {
    // fall through
  }
  return '/dashboard';
}
