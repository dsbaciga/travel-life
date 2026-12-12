import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import toast from 'react-hot-toast';
import collaborationService from '../services/collaboration.service';
import type { PermissionLevel, TripInvitationPreview } from '../types/collaboration';
import { useIsAuthInitialized, useLogout, useUser } from '../store/authStore';
import { getApiErrorMessage } from '../lib/errors';
import { isInviteToken, redirectQuery, tripInvitePath } from '../lib/inviteRedirect';
import { tripLinks } from '../utils/tripLinks';
import { useSignupAccess } from '../hooks/useSignupAccess';
import Icon from '../components/ui/Icon';
import Notice from '../components/ui/Notice';

const API_URL = import.meta.env.VITE_API_URL || '/api';

const ACCESS_LABEL: Record<PermissionLevel, string> = {
  view: 'view',
  edit: 'view and edit',
  admin: 'manage',
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cream dark:bg-navy-900 px-4 py-12">
      <div className="max-w-md w-full bg-white dark:bg-navy-800 rounded-2xl shadow-xl p-8 text-center space-y-4">
        {children}
      </div>
    </div>
  );
}

/**
 * The page an emailed trip invitation opens (`/trip-invite?token=…`). It works signed out, so the
 * link survives sign-in and sign-up: those send the person back here, and one button then joins
 * the trip and opens it. The token only works for the invited email; the server enforces that,
 * and this page explains the mismatch instead of failing silently.
 */
export default function TripInvitePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const user = useUser();
  const logout = useLogout();
  const authReady = useIsAuthInitialized();
  const signup = useSignupAccess();

  const token = searchParams.get('token');
  const validToken = isInviteToken(token);

  const [preview, setPreview] = useState<TripInvitationPreview | null>(null);
  const [error, setError] = useState<string | null>(
    validToken ? null : 'This invitation link is incomplete. Open the link from your email again.'
  );
  const [loading, setLoading] = useState(validToken);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!validToken) return;
    let cancelled = false;
    collaborationService
      .getInvitationByToken(token)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(getApiErrorMessage(err, "We can't find that invitation. It may have been cancelled."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, validToken]);

  if (loading || !authReady) {
    return (
      <Shell>
        <p className="text-slate dark:text-dusk-300">Loading invitation…</p>
      </Shell>
    );
  }

  if (error || !preview || !token) {
    return (
      <Shell>
        <h1 className="text-2xl font-display font-bold text-charcoal dark:text-white">Invitation not available</h1>
        <p className="text-slate dark:text-dusk-300">{error ?? "We can't find that invitation."}</p>
        <Link to={user ? '/dashboard' : '/login'} className="btn btn-primary inline-flex">
          {user ? 'Go to Home' : 'Sign in'}
        </Link>
      </Shell>
    );
  }

  const here = tripInvitePath(token);
  const next = redirectQuery(here);
  const ssoUrl = `${API_URL}/auth/oidc/login${next}`;
  const emailMatches = user?.email.toLowerCase() === preview.email.toLowerCase();
  const closed = preview.status === 'declined' || preview.status === 'expired';

  const join = async () => {
    setJoining(true);
    try {
      const collaborator = await collaborationService.acceptInvitationByToken(token);
      toast.success(`You joined "${preview.trip.title}"`);
      navigate(tripLinks.dayUrl(collaborator.tripId, null), { replace: true });
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "Couldn't join the trip. Try again."));
    } finally {
      setJoining(false);
    }
  };

  const switchAccount = async () => {
    await logout();
    navigate(`/login${next}`);
  };

  return (
    <Shell>
      <div className="mx-auto w-14 h-14 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
        <Icon name="mail" size={28} className="text-primary-600 dark:text-primary-400" />
      </div>
      <h1 className="text-2xl font-display font-bold text-charcoal dark:text-white break-words">
        {preview.trip.title}
      </h1>
      <p className="text-slate dark:text-dusk-300">
        <span className="font-semibold">{preview.invitedBy.username}</span> invited you to{' '}
        {ACCESS_LABEL[preview.permissionLevel]} this trip.
      </p>

      {preview.message && (
        <figure className="text-left rounded-xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 p-3">
          <figcaption className="text-xs text-slate dark:text-dusk-400 mb-1">
            Message written by {preview.invitedBy.username}. Travel Life did not check it.
          </figcaption>
          {/* Plain text: rendered as a React text node, so no Markdown and no links. */}
          <blockquote className="text-sm text-charcoal dark:text-white whitespace-pre-wrap break-words">
            {preview.message}
          </blockquote>
        </figure>
      )}

      {closed ? (
        <Notice tone="warning" className="text-left">
          {preview.status === 'expired'
            ? 'This invitation has expired. Ask the person who invited you to send a new one.'
            : 'This invitation was declined.'}
        </Notice>
      ) : user && emailMatches ? (
        <button type="button" onClick={join} disabled={joining} className="btn btn-primary w-full">
          {joining ? 'Joining…' : preview.status === 'accepted' ? 'Open trip' : 'Join trip'}
        </button>
      ) : user ? (
        <div className="space-y-3 text-left">
          <Notice tone="warning">
            This invitation was sent to {preview.email}, and you're signed in as {user.email}.
          </Notice>
          <button type="button" onClick={switchAccount} className="btn btn-primary w-full">
            Sign in as {preview.email}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate dark:text-dusk-300">
            {preview.hasAccount
              ? `Sign in as ${preview.email} to join.`
              : signup.closed
                ? `${preview.email} doesn't have an account yet, and signing up is closed on this server. Ask ${preview.invitedBy.username} for an account invitation, then come back to this link.`
                : !signup.canRegister
                  ? `Sign in with single sign-on as ${preview.email} to join. Your account is created the first time.`
                  : `Create an account with ${preview.email} to join.`}
          </p>
          {preview.hasAccount ? (
            <Link to={`/login${next}`} className="btn btn-primary w-full inline-flex justify-center">
              Sign in
            </Link>
          ) : !signup.canRegister ? (
            <>
              {signup.canSignUpWithSso && (
                <a href={ssoUrl} className="btn btn-primary w-full inline-flex justify-center">
                  Sign in with single sign-on
                </a>
              )}
              <p className="text-sm text-slate dark:text-dusk-400">
                Already have an account?{' '}
                <Link to={`/login${next}`} className="underline font-medium">
                  Sign in
                </Link>
              </p>
            </>
          ) : (
            <>
              <Link to={`/register${next}`} className="btn btn-primary w-full inline-flex justify-center">
                Create account
              </Link>
              <p className="text-sm text-slate dark:text-dusk-400">
                Already have one?{' '}
                <Link to={`/login${next}`} className="underline font-medium">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      )}
    </Shell>
  );
}
