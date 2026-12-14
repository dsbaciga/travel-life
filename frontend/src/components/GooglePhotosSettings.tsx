import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import toast from 'react-hot-toast';
import googlePhotosService from '../services/googlePhotos.service';
import type { GooglePhotosSettingsStatus } from '../types/googlePhotos';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

export default function GooglePhotosSettings() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialOpen] = useState(() => Boolean(searchParams.get('google_photos')));
  const [settings, setSettings] = useState<GooglePhotosSettingsStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadSettings = async (isCancelled?: () => boolean) => {
    try {
      const data = await googlePhotosService.getSettings();
      if (isCancelled?.()) return;
      setSettings(data);
      setClientId(data.clientId || '');
      setLoadError(null);
    } catch (error) {
      console.error('Failed to load Google Photos settings:', error);
      if (!isCancelled?.()) {
        setLoadError("Couldn't load Google Photos settings. Reload the page to try again.");
      }
    } finally {
      if (!isCancelled?.()) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    void loadSettings(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, []);

  // Show feedback when redirected back from Google OAuth callback
  useEffect(() => {
    const status = searchParams.get('google_photos');
    if (!status) return;

    if (status === 'connected') {
      toast.success('Connected to Google Photos');
      setMessage({ type: 'success', text: 'Google Photos is connected.' });
      void loadSettings();
    } else if (status === 'error') {
      const reason = searchParams.get('reason');
      const errorText =
        reason === 'access_denied'
          ? 'Google Photos sign-in was cancelled.'
          : "Couldn't finish Google Photos sign-in. Check your credentials and redirect URI.";
      toast.error(errorText);
      setMessage({ type: 'error', text: errorText });
    }

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('google_photos');
    nextParams.delete('reason');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const handleSaveCredentials = async () => {
    if (!clientId.trim()) {
      setMessage({ type: 'error', text: 'Enter your Google OAuth Client ID.' });
      return;
    }
    if (!clientSecret.trim() && !settings?.clientSecretSet) {
      setMessage({ type: 'error', text: 'Enter your Google OAuth Client Secret.' });
      return;
    }

    setIsSaving(true);
    setMessage(null);
    try {
      const updated = await googlePhotosService.updateSettings({
        clientId: clientId.trim(),
        ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
      });
      setSettings(updated);
      setClientSecret('');
      setMessage({ type: 'success', text: 'Google Photos credentials saved.' });
      toast.success('Google Photos credentials saved');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({
        type: 'error',
        text: error.response?.data?.message || "Couldn't save Google Photos credentials. Try again.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConnect = async () => {
    setIsConnecting(true);
    setMessage(null);
    try {
      const { url } = await googlePhotosService.getAuthUrl();
      window.location.href = url;
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({
        type: 'error',
        text: error.response?.data?.message || "Couldn't start Google Photos sign-in. Try again.",
      });
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    const confirmed = await confirm({
      title: 'Disconnect Google Photos?',
      message: 'Google Photos access is revoked. Photos already imported to your trips stay.',
      confirmLabel: 'Disconnect',
      variant: 'danger',
    });
    if (!confirmed) return;

    setIsDisconnecting(true);
    setMessage(null);
    try {
      const updated = await googlePhotosService.disconnect();
      setSettings(updated);
      setMessage({ type: 'success', text: 'Disconnected from Google Photos.' });
      toast.success('Disconnected from Google Photos');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({
        type: 'error',
        text: error.response?.data?.message || "Couldn't disconnect Google Photos. Try again.",
      });
    } finally {
      setIsDisconnecting(false);
    }
  };

  const handleClearCredentials = async () => {
    const confirmed = await confirm({
      title: 'Remove Google Photos?',
      message: 'Your saved OAuth credentials and connection are removed. Imported photos stay.',
      confirmLabel: 'Remove Google Photos',
      variant: 'danger',
    });
    if (!confirmed) return;

    setIsSaving(true);
    setMessage(null);
    try {
      const updated = await googlePhotosService.updateSettings({
        clientId: null,
        clientSecret: null,
      });
      setSettings(updated);
      setClientId('');
      setClientSecret('');
      setMessage({ type: 'success', text: 'Google Photos settings removed.' });
      toast.success('Google Photos removed');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({
        type: 'error',
        text: error.response?.data?.message || "Couldn't remove Google Photos settings. Try again.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyRedirectUri = async () => {
    if (!settings?.redirectUri) return;
    try {
      await navigator.clipboard.writeText(settings.redirectUri);
      toast.success('Copied redirect URI');
    } catch {
      toast.error("Couldn't copy to clipboard.");
    }
  };

  const title = 'Google Photos';
  const description =
    'Pick photos from your Google Photos library and save local copies into your trips.';
  const statusLabel = settings?.connected
    ? 'Connected'
    : settings?.configured
      ? 'Configured'
      : undefined;

  return (
    <>
      <SettingsPanel
        title={title}
        description={description}
        defaultOpen={initialOpen}
        status={
          isLoading
            ? undefined
            : statusLabel
              ? { label: statusLabel, tone: settings?.connected ? 'on' : 'warning' }
              : { label: 'Not set up', tone: 'off' }
        }
      >
        {isLoading ? (
          <p className="text-sm text-slate dark:text-dusk-400">Loading Google Photos settings…</p>
        ) : (
          <>
            {loadError && (
              <div className="mb-4">
                <Notice tone="error">{loadError}</Notice>
              </div>
            )}

            {message && (
              <div className="mb-4">
                <Notice tone={message.type === 'success' ? 'success' : 'error'}>
                  {message.text}
                </Notice>
              </div>
            )}

            <div className="space-y-4 max-w-xl">
              <div>
                <label className="label" htmlFor="google-photos-redirect-uri">
                  Authorized redirect URI
                </label>
                <div className="flex gap-2">
                  <input
                    id="google-photos-redirect-uri"
                    type="text"
                    readOnly
                    value={settings?.redirectUri || ''}
                    className="input flex-1 font-mono text-xs bg-parchment/60 dark:bg-navy-900/60"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyRedirectUri()}
                    className="btn btn-secondary shrink-0"
                  >
                    Copy
                  </button>
                </div>
                <p className="text-xs text-slate dark:text-dusk-400 mt-1">
                  Add this exact URI to your Google Cloud OAuth 2.0 Web Client.
                </p>
              </div>

              <div>
                <label className="label" htmlFor="google-photos-client-id">
                  OAuth Client ID
                </label>
                <input
                  id="google-photos-client-id"
                  type="text"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="1234567890-abcdef.apps.googleusercontent.com"
                  className="input w-full"
                />
              </div>

              <div>
                <label className="label" htmlFor="google-photos-client-secret">
                  OAuth Client Secret
                </label>
                <div className="flex gap-2">
                  <input
                    id="google-photos-client-secret"
                    type={showSecret ? 'text' : 'password'}
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    placeholder={
                      settings?.clientSecretSet ? 'Saved (enter a new secret to replace)' : 'GOCSPX-…'
                    }
                    className="input flex-1"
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
            <p className="text-xs text-slate dark:text-dusk-400 mt-1">
              Stored encrypted on the server and never sent back to your browser.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleSaveCredentials()}
              disabled={isSaving}
              className="btn btn-primary"
            >
              {isSaving ? 'Saving…' : 'Save credentials'}
            </button>

            {settings?.configured && !settings.connected && (
              <button
                type="button"
                onClick={() => void handleConnect()}
                disabled={isConnecting}
                className="btn btn-secondary"
              >
                {isConnecting ? 'Redirecting…' : 'Connect Google Photos'}
              </button>
            )}

            {settings?.connected && (
              <>
                <button
                  type="button"
                  onClick={() => void handleConnect()}
                  disabled={isConnecting}
                  className="btn btn-secondary"
                >
                  {isConnecting ? 'Redirecting…' : 'Reconnect'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnect()}
                  disabled={isDisconnecting}
                  className="btn btn-secondary text-red-700 dark:text-red-300"
                >
                  {isDisconnecting ? 'Disconnecting…' : 'Disconnect'}
                </button>
              </>
            )}

            {(settings?.clientId || settings?.clientSecretSet) && (
              <button
                type="button"
                onClick={() => void handleClearCredentials()}
                disabled={isSaving}
                className="btn btn-secondary text-red-700 dark:text-red-300"
              >
                Remove credentials
              </button>
            )}
          </div>
        </div>

        <details className="mt-4 text-sm">
          <summary className="focus-ring cursor-pointer font-semibold text-primary-700 dark:text-teal-300">
            How to set up Google Photos in Google Cloud
          </summary>
          <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate dark:text-dusk-400">
            <li>Open Google Cloud Console and create or pick a project.</li>
            <li>Enable the Google Photos Picker API.</li>
            <li>
              Configure the OAuth consent screen, add your Google account as a Test User, and add
              the <code className="text-xs">photospicker.mediaitems.readonly</code> scope.
            </li>
            <li>
              Create an OAuth 2.0 Client ID (Web application) with the Authorized redirect URI shown
              above, then paste the Client ID and Client Secret here.
            </li>
            <li>
              Imported photos are downloaded and stored locally in Travel Life so they stay
              available offline even after Google expires Picker links.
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
