import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import toast from 'react-hot-toast';
import type { GoogleAuthReturnTo } from '../types/googleAuth';

export interface GoogleAuthFeedback {
  tone: 'success' | 'warning' | 'error';
  text: string;
}

const ERROR_MESSAGES: Record<string, string> = {
  access_denied: 'Google sign-in was cancelled.',
  auth_failed:
    "Google didn't accept the sign-in. Check your Client ID, Client Secret and redirect URI, then try again.",
  missing_params: "Google sign-in didn't come back complete. Try connecting again.",
  server_error: "We couldn't finish connecting to Google. Try again in a moment.",
  scope_not_granted:
    "Google didn't give Travel Life the access it asked for. Connect again and keep the permissions ticked.",
};

const GENERIC_ERROR = "Couldn't connect your Google account. Try again.";

/**
 * What to tell the user when Google sends them back to Settings. `setup` only opens the
 * panel (it comes from the Backup tab's "Set up Google account" link), so it has no message.
 */
export function describeGoogleAuthResult(
  status: string,
  reason: string | null
): GoogleAuthFeedback | null {
  if (status === 'connected') {
    if (reason === 'drive_dropped') {
      return {
        tone: 'warning',
        text: "Google account connected, but it doesn't include Google Drive, so automatic backups are off. Connect Google Drive again, then turn them back on.",
      };
    }
    if (reason === 'photos_dropped') {
      return {
        tone: 'warning',
        text: "Google account connected, but it doesn't include Google Photos. Connect Google Photos again to keep importing from it.",
      };
    }
    if (reason === 'scope_partial') {
      return {
        tone: 'warning',
        text: 'Google account connected, but you allowed only some of the access Travel Life asked for. Connect again to add the rest.',
      };
    }
    return { tone: 'success', text: 'Google account connected.' };
  }
  if (status === 'error') {
    return { tone: 'error', text: (reason && ERROR_MESSAGES[reason]) || GENERIC_ERROR };
  }
  return null;
}

/**
 * Handles `?google_auth=connected|error|setup&reason=...` on the Integrations and Backup tabs.
 *
 * Shows a toast once, keeps the message for an inline notice, and strips both params while
 * keeping `tab`. `tab` is the tab the caller is on: following a link to the other tab changes the URL
 * before this one unmounts, and its params must be left for the panel there. The ref guards the double effect run in React StrictMode, which would
 * otherwise toast twice because the URL has not updated yet.
 */
export function useGoogleAuthCallback(tab: GoogleAuthReturnTo) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [cameBack] = useState(() => searchParams.has('google_auth'));
  const [feedback, setFeedback] = useState<GoogleAuthFeedback | null>(null);
  const handledRef = useRef<string | null>(null);

  useEffect(() => {
    const status = searchParams.get('google_auth');
    if (searchParams.get('tab') !== tab) return;
    if (!status) {
      handledRef.current = null;
      return;
    }
    const reason = searchParams.get('reason');
    const key = `${status}:${reason ?? ''}`;
    if (handledRef.current === key) return;
    handledRef.current = key;

    const result = describeGoogleAuthResult(status, reason);
    if (result) {
      setFeedback(result);
      if (result.tone === 'error') toast.error(result.text);
      else toast.success(result.text);
    }

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('google_auth');
    nextParams.delete('reason');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams, tab]);

  const dismiss = useCallback(() => setFeedback(null), []);

  return { feedback, dismiss, cameBack };
}
