import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import googleAuthService from '../services/googleAuth.service';
import type { GoogleAuthSettings, GoogleOAuthFeature } from '../types/googleAuth';
import { getApiErrorMessage } from '../lib/errors';
import { queryKeys } from '../lib/queryKeys';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { useGoogleAuthCallback } from '../hooks/useGoogleAuthCallback';
import { useSubmitLock } from '../hooks/useSubmitLock';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

const PHOTOS_LABEL = 'Google Photos';
const DRIVE_LABEL = 'Google Drive backups';

function joinNames(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
}

function FeatureBadge({ label, tone }: { label: string; tone: 'on' | 'off' | 'warning' }) {
  const classes = {
    on: 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-200',
    off: 'bg-gray-100 text-slate dark:bg-dusk-700 dark:text-dusk-300',
    warning: 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200',
  }[tone];
  return (
    <span className={`flex-shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${classes}`}>
      {label}
    </span>
  );
}

export default function GoogleAccountSettings() {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const { feedback, dismiss, cameBack } = useGoogleAuthCallback('integrations');
  const { isSubmitting, run } = useSubmitLock();
  const [redirecting, setRedirecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const {
    data: settings = null,
    isLoading,
    isError,
  } = useQuery<GoogleAuthSettings>({
    queryKey: queryKeys.settings.googleAccount(),
    queryFn: () => googleAuthService.getSettings(),
  });

  const loadError = isError
    ? "Couldn't load your Google account settings. Reload the page to try again."
    : null;

  const hydratedRef = useRef(false);
  useEffect(() => {
    if (settings && !hydratedRef.current) {
      hydratedRef.current = true;
      setClientId(settings.clientId || '');
    }
  }, [settings]);

  const photosConnected = settings?.features.photos.connected ?? false;
  const driveConnected = settings?.features.drive.connected ?? false;
  const driveExpired = settings?.features.drive.authExpired ?? false;
  const anyConnected = photosConnected || driveConnected;
  const activeFeatures = [
    ...(photosConnected ? [PHOTOS_LABEL] : []),
    ...(driveConnected ? [DRIVE_LABEL] : []),
  ];

  const busy = isSubmitting || redirecting;
  const credentialsChanged =
    clientSecret.trim() !== '' || clientId.trim() !== (settings?.clientId ?? '');

  const showError = (err: unknown, fallback: string) =>
    setMessage({ type: 'error', text: getApiErrorMessage(err, fallback) });

  const handleSaveCredentials = () =>
    run(async () => {
      if (!clientId.trim()) {
        setMessage({ type: 'error', text: 'Enter your Google OAuth Client ID.' });
        return;
      }
      if (!clientSecret.trim() && !settings?.clientSecretSet) {
        setMessage({ type: 'error', text: 'Enter your Google OAuth Client Secret.' });
        return;
      }

      if (anyConnected && credentialsChanged) {
        const confirmed = await confirm({
          title: 'Save different credentials?',
          message: `Your Google account is disconnected, so ${joinNames(activeFeatures)} stop${activeFeatures.length > 1 ? '' : 's'} until you connect again. Automatic backups are turned off.`,
          confirmLabel: 'Save credentials',
          variant: 'warning',
        });
        if (!confirmed) return;
      }

      setMessage(null);
      setIsSaving(true);
      try {
        const updated = await googleAuthService.updateSettings({
          clientId: clientId.trim(),
          ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
        });
        queryClient.setQueryData(queryKeys.settings.googleAccount(), updated);
        void queryClient.invalidateQueries({ queryKey: queryKeys.settings.googleDrive() });
        setClientSecret('');
        setMessage({ type: 'success', text: 'Google credentials saved.' });
        toast.success('Google credentials saved');
      } catch (err) {
        showError(err, "Couldn't save your Google credentials. Try again.");
      } finally {
        setIsSaving(false);
      }
    });

  const handleConnect = (features: GoogleOAuthFeature[]) =>
    run(async () => {
      setMessage(null);
      dismiss();
      try {
        const { url } = await googleAuthService.getAuthUrl(features, 'integrations');
        setRedirecting(true);
        window.location.href = url;
      } catch (err) {
        showError(err, "Couldn't start Google sign-in. Try again.");
      }
    });

  const handleDisconnect = () =>
    run(async () => {
      const confirmed = await confirm({
        title: 'Disconnect Google account?',
        message: `Google access is revoked for ${joinNames(activeFeatures)}. ${
          photosConnected ? 'Imported photos stay. ' : ''
        }${driveConnected ? 'Existing backups in Google Drive stay, and automatic backups are turned off.' : ''}`.trim(),
        confirmLabel: 'Disconnect',
        variant: 'danger',
      });
      if (!confirmed) return;

      setMessage(null);
      try {
        const updated = await googleAuthService.disconnect();
        queryClient.setQueryData(queryKeys.settings.googleAccount(), updated);
        void queryClient.invalidateQueries({ queryKey: queryKeys.settings.googleDrive() });
        setMessage({ type: 'success', text: 'Google account disconnected.' });
        toast.success('Google account disconnected');
      } catch (err) {
        showError(err, "Couldn't disconnect your Google account. Try again.");
      }
    });

  const handleClearCredentials = () =>
    run(async () => {
      const confirmed = await confirm({
        title: 'Remove Google credentials?',
        message: anyConnected
          ? `Your saved credentials are removed and your Google account is disconnected from ${joinNames(activeFeatures)}. Imported photos and existing backups stay.`
          : 'Your saved Client ID and Client Secret are removed.',
        confirmLabel: 'Remove credentials',
        variant: 'danger',
      });
      if (!confirmed) return;

      setMessage(null);
      try {
        const updated = await googleAuthService.updateSettings({
          clientId: null,
          clientSecret: null,
        });
        queryClient.setQueryData(queryKeys.settings.googleAccount(), updated);
        void queryClient.invalidateQueries({ queryKey: queryKeys.settings.googleDrive() });
        setClientId('');
        setClientSecret('');
        setMessage({ type: 'success', text: 'Google credentials removed.' });
        toast.success('Google credentials removed');
      } catch (err) {
        showError(err, "Couldn't remove your Google credentials. Try again.");
      }
    });

  const handleCopyRedirectUri = async () => {
    if (!settings?.redirectUri) return;
    try {
      await navigator.clipboard.writeText(settings.redirectUri);
      toast.success('Copied redirect URI');
    } catch {
      toast.error("Couldn't copy to the clipboard.");
    }
  };

  const status = isLoading
    ? undefined
    : driveExpired
      ? { label: 'Reconnect needed', tone: 'warning' as const }
      : anyConnected
        ? { label: 'Connected', tone: 'on' as const }
        : settings?.configured
          ? { label: 'Configured', tone: 'warning' as const }
          : { label: 'Not set up', tone: 'off' as const };

  return (
    <>
      <SettingsPanel
        title="Google account"
        description="Connect your Google account for Google Photos imports and Google Drive backups."
        defaultOpen={cameBack}
        status={status}
      >
        {isLoading ? (
          <p className="text-sm text-slate dark:text-dusk-400">Loading Google account settings…</p>
        ) : (
          <>
            {loadError && (
              <div className="mb-4">
                <Notice tone="error">{loadError}</Notice>
              </div>
            )}

            {feedback && (
              <div className="mb-4">
                <Notice tone={feedback.tone}>{feedback.text}</Notice>
              </div>
            )}

            {driveExpired && (
              <div className="mb-4">
                <Notice tone="warning">
                  Google Drive access expired. Reconnect your account to resume backups.
                </Notice>
              </div>
            )}

            {message && (
              <div className="mb-4">
                <Notice tone={message.type === 'success' ? 'success' : 'error'}>
                  {message.text}
                </Notice>
              </div>
            )}

            <div className="max-w-xl space-y-4">
              <div>
                <label className="label" htmlFor="google-account-redirect-uri">
                  Authorized redirect URI
                </label>
                <div className="flex gap-2">
                  <input
                    id="google-account-redirect-uri"
                    type="text"
                    readOnly
                    value={settings?.redirectUri || ''}
                    className="input min-w-0 flex-1 bg-parchment/60 font-mono text-xs dark:bg-navy-900/60"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyRedirectUri()}
                    className="btn btn-secondary shrink-0"
                  >
                    Copy
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate dark:text-dusk-400">
                  Add this exact URI to your Google Cloud OAuth 2.0 Web Client.
                </p>
              </div>

              <div>
                <label className="label" htmlFor="google-account-client-id">
                  OAuth Client ID
                </label>
                <input
                  id="google-account-client-id"
                  type="text"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="1234567890-abcdef.apps.googleusercontent.com"
                  className="input w-full"
                />
              </div>

              <div>
                <label className="label" htmlFor="google-account-client-secret">
                  OAuth Client Secret
                </label>
                <div className="flex gap-2">
                  <input
                    id="google-account-client-secret"
                    type={showSecret ? 'text' : 'password'}
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    placeholder={
                      settings?.clientSecretSet ? 'Saved (enter a new secret to replace)' : 'GOCSPX-…'
                    }
                    className="input min-w-0 flex-1"
                  />
                  <button
                    type="button"
                    aria-pressed={showSecret}
                    aria-label={showSecret ? 'Hide OAuth Client Secret' : 'Show OAuth Client Secret'}
                    onClick={() => setShowSecret((prev) => !prev)}
                    className="btn btn-secondary shrink-0"
                  >
                    {showSecret ? 'Hide' : 'Show'}
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate dark:text-dusk-400">
                  Stored encrypted on the server and never sent back to your browser.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleSaveCredentials()}
                  disabled={busy}
                  className="btn btn-primary"
                >
                  {isSaving ? 'Saving…' : 'Save credentials'}
                </button>

                {(settings?.clientId || settings?.clientSecretSet) && (
                  <button
                    type="button"
                    onClick={() => void handleClearCredentials()}
                    disabled={busy}
                    className="btn btn-secondary text-red-700 dark:text-red-300"
                  >
                    Remove credentials
                  </button>
                )}
              </div>
            </div>

            {settings?.configured && (
              <div className="mt-6 max-w-xl border-t border-gray-200 pt-4 dark:border-dusk-700">
                <h3 className="font-display text-base font-semibold text-charcoal dark:text-white">
                  Connected features
                </h3>
                {settings.accountEmail && (
                  <p className="mt-1 text-sm text-slate dark:text-dusk-400">
                    Signed in as {settings.accountEmail}
                  </p>
                )}

                <ul className="mt-3 divide-y divide-gray-200 dark:divide-dusk-700">
                  <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                    <span className="min-w-0 flex-1 text-sm font-medium text-charcoal dark:text-warm-gray">
                      {PHOTOS_LABEL}
                    </span>
                    <FeatureBadge
                      label={photosConnected ? 'Connected' : 'Not connected'}
                      tone={photosConnected ? 'on' : 'off'}
                    />
                    {!photosConnected && (
                      <button
                        type="button"
                        onClick={() => void handleConnect(['photos'])}
                        disabled={busy}
                        className="btn btn-secondary btn-sm"
                      >
                        Connect Photos
                      </button>
                    )}
                  </li>
                  <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                    <span className="min-w-0 flex-1 text-sm font-medium text-charcoal dark:text-warm-gray">
                      {DRIVE_LABEL}
                    </span>
                    <FeatureBadge
                      label={driveConnected ? 'Connected' : driveExpired ? 'Reconnect needed' : 'Not connected'}
                      tone={driveConnected ? 'on' : driveExpired ? 'warning' : 'off'}
                    />
                    {!driveConnected && (
                      <button
                        type="button"
                        onClick={() => void handleConnect(['drive'])}
                        disabled={busy}
                        className="btn btn-secondary btn-sm"
                      >
                        {driveExpired ? 'Reconnect' : 'Connect Drive'}
                      </button>
                    )}
                    {driveConnected && (
                      <Link
                        to="/settings?tab=backup"
                        className="focus-ring text-sm font-semibold text-primary-700 dark:text-gold"
                      >
                        Manage backups and schedule
                      </Link>
                    )}
                  </li>
                </ul>

                <div className="flex flex-wrap gap-2 pt-2">
                  {!photosConnected && !driveConnected && (
                    <button
                      type="button"
                      onClick={() => void handleConnect(['photos', 'drive'])}
                      disabled={busy}
                      className="btn btn-primary"
                    >
                      Connect Photos and Drive
                    </button>
                  )}
                  {anyConnected && (
                    <button
                      type="button"
                      onClick={() => void handleDisconnect()}
                      disabled={busy}
                      className="btn btn-secondary text-red-700 dark:text-red-300"
                    >
                      Disconnect Google account
                    </button>
                  )}
                </div>
              </div>
            )}

            <details className="mt-4 text-sm">
              <summary className="focus-ring cursor-pointer font-semibold text-primary-700 dark:text-gold">
                How to set up Google in Google Cloud
              </summary>
              <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate dark:text-dusk-400">
                <li>Open Google Cloud Console and create or pick a project.</li>
                <li>
                  Enable the APIs you want: the Google Drive API for backups and the Google Photos
                  Picker API for photo imports.
                </li>
                <li>
                  Configure the OAuth consent screen and add the scopes you need:{' '}
                  <code className="text-xs">drive.file</code> for backups and{' '}
                  <code className="text-xs">photospicker.mediaitems.readonly</code> for photos.
                </li>
                <li>
                  Create one OAuth 2.0 Client ID (Web application) with the Authorized redirect URI
                  shown above, then paste the Client ID and Client Secret here.
                </li>
                <li>
                  In Testing mode, add your Google account as a Test User. Photos and manual
                  backups work, but Google ends the connection after 7 days. For automatic
                  backups, publish the consent screen to In production (a personal account is
                  fine, and Google may show an unverified app warning you can click past) or use
                  Internal on Google Workspace.
                </li>
                <li>
                  Imported photos are downloaded and stored in Travel Life, so they stay available
                  even after Google's picker links expire.
                </li>
              </ol>
            </details>
          </>
        )}
      </SettingsPanel>
      <ConfirmDialogComponent />
    </>
  );
}
