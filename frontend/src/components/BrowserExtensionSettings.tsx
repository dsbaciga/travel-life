import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import browserExtensionService from '../services/browserExtension.service';
import type {
  BrowserExtensionConnection,
  NewBrowserExtensionConnection,
} from '../services/browserExtension.service';
import { getServerOrigin } from '../lib/config';
import { getApiErrorMessage } from '../lib/errors';
import { queryKeys } from '../lib/queryKeys';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { useTimezoneResolver } from '../hooks/useTimezoneResolver';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { formatDateInTimezone } from '../utils/timezone';
import { describeBrowser } from '../utils/browserName';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

const TITLE = 'Browser extension';
const DESCRIPTION =
  'Save the page or link you are looking at to your inbox, or to a trip, without leaving the site.';

export default function BrowserExtensionSettings() {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const resolveTz = useTimezoneResolver();
  // A double click must not create two credentials.
  const { isSubmitting: isConnecting, run } = useSubmitLock();
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [created, setCreated] = useState<NewBrowserExtensionConnection | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    data: connections,
    isLoading,
    error: loadError,
  } = useQuery<BrowserExtensionConnection[]>({
    queryKey: queryKeys.settings.browserExtensions(),
    queryFn: () => browserExtensionService.getConnections(),
  });

  const connectionCode = created ? `${getServerOrigin()}#${created.token}` : null;
  const formatDay = (value: string) => formatDateInTimezone(value, resolveTz());

  const handleConnect = () =>
    run(async () => {
      setError(null);
      setCopied(false);
      try {
        const connection = await browserExtensionService.createConnection(
          describeBrowser(navigator.userAgent)
        );
        setCreated(connection);
        await queryClient.invalidateQueries({ queryKey: queryKeys.settings.browserExtensions() });
      } catch (err: unknown) {
        setError(getApiErrorMessage(err, "Couldn't connect a browser. Try again."));
      }
    });

  const handleDisconnect = async (connection: BrowserExtensionConnection) => {
    const confirmed = await confirm({
      title: `Disconnect ${connection.name}?`,
      message:
        "It can't save links until you connect it again. Links it already saved are kept.",
      confirmLabel: 'Disconnect',
      variant: 'danger',
    });
    if (!confirmed) return;

    setIsDisconnecting(true);
    setError(null);
    try {
      await browserExtensionService.deleteConnection(connection.id);
      setCreated((current) => (current?.id === connection.id ? null : current));
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "Couldn't disconnect that browser. Try again."));
    } finally {
      // Reload either way: the extension may have disconnected itself meanwhile.
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings.browserExtensions() });
      setIsDisconnecting(false);
    }
  };

  const handleCopy = async () => {
    if (!connectionCode) return;
    try {
      await navigator.clipboard.writeText(connectionCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy the code. Select it and copy it by hand.");
    }
  };

  if (isLoading) {
    return (
      <SettingsPanel title={TITLE} description={DESCRIPTION}>
        <p className="text-sm text-slate dark:text-dusk-400">Loading your connected browsers…</p>
      </SettingsPanel>
    );
  }

  const displayError =
    error ??
    (loadError
      ? getApiErrorMessage(loadError, "Couldn't load your connected browsers. Reload the page.")
      : null);

  const status = connections
    ? connections.length > 0
      ? ({ label: 'On', tone: 'on' } as const)
      : ({ label: 'Off', tone: 'off' } as const)
    : undefined;

  return (
    <SettingsPanel title={TITLE} description={DESCRIPTION} status={status}>
      {displayError && (
        <Notice tone="error" className="mb-4">
          {displayError}
        </Notice>
      )}

      {connectionCode && (
        <div className="mb-4">
          <label className="label" htmlFor="browser-extension-code">
            Connection code
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="browser-extension-code"
              type="text"
              readOnly
              value={connectionCode}
              onFocus={(e) => e.target.select()}
              className="input flex-1 font-mono text-xs"
            />
            <button type="button" onClick={handleCopy} className="btn-ghost-sm">
              {copied ? 'Copied' : 'Copy code'}
            </button>
            <button type="button" onClick={() => setCreated(null)} className="btn-ghost-sm">
              Hide code
            </button>
          </div>
          <Notice tone="warning" className="mt-2">
            <p>
              <strong>Copy it now. It is shown only once.</strong> Treat it like a password. It can
              see your username and your trips’ names, dates and status, and save links. Nothing
              else.
            </p>
          </Notice>
        </div>
      )}

      {connections && connections.length > 0 && (
        <ul className="mb-4 divide-y divide-gray-200 dark:divide-dusk-700">
          {connections.map((connection) => (
            <li key={connection.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-charcoal dark:text-warm-gray">
                  {connection.name}
                </p>
                <p className="text-sm text-slate dark:text-dusk-400">
                  Connected {formatDay(connection.createdAt)} ·{' '}
                  {connection.lastUsedAt
                    ? `Last used ${formatDay(connection.lastUsedAt)}`
                    : 'Not used yet'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDisconnect(connection)}
                disabled={isDisconnecting}
                aria-label={`Disconnect ${connection.name}`}
                className="btn-link-danger-sm flex-shrink-0"
              >
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={handleConnect}
        disabled={isConnecting}
        className="btn btn-primary btn-sm"
      >
        {isConnecting ? 'Connecting…' : 'Connect a browser'}
      </button>

      <details className="mt-4 text-sm">
        <summary className="focus-ring min-h-[44px] cursor-pointer py-3 font-semibold text-primary-700 dark:text-gold">
          How to set it up
        </summary>
        <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate dark:text-dusk-400">
          <li>
            Download or clone the Travel Life repository. The extension is its{' '}
            <code>extension</code> folder.
          </li>
          <li>
            In Chrome, open <code>chrome://extensions</code> and turn on Developer mode.
          </li>
          <li>
            Choose Load unpacked and pick the <code>extension</code> folder.
          </li>
          <li>Open the extension’s options, paste the code, choose Connect, then Allow.</li>
        </ol>
        <p className="mt-2 text-slate dark:text-dusk-400">
          Changing your password disconnects every browser.
        </p>
      </details>
      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
