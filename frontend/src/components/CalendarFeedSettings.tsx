import { useState, useEffect } from 'react';
import calendarFeedService from '../services/calendarFeed.service';
import type { CalendarTokenInfo } from '../services/calendarFeed.service';
import { getAssetBaseUrl } from '../lib/config';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { getApiErrorMessage } from '../lib/errors';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

/**
 * Build the absolute feed URL from the server-relative feed path.
 * Uses VITE_API_URL-derived host when absolute, otherwise the current origin
 * (production builds use relative URLs proxied by nginx). A sub-path in an
 * absolute VITE_API_URL is kept: the feed is served under it.
 */
function buildFeedUrl(feedPath: string | null): string | null {
  if (!feedPath) return null;
  const base = getAssetBaseUrl();
  const origin = /^https?:\/\//.test(base) ? base : window.location.origin;
  return `${origin}${feedPath}`;
}

export default function CalendarFeedSettings() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [tokenInfo, setTokenInfo] = useState<CalendarTokenInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadToken();
  }, []);

  const loadToken = async () => {
    try {
      const data = await calendarFeedService.getToken();
      setTokenInfo(data);
    } catch (error) {
      console.error('Failed to load calendar feed settings:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const feedUrl = buildFeedUrl(tokenInfo?.feedPath ?? null);
  const hasFeed = !!tokenInfo?.token;

  const handleGenerate = async () => {
    if (hasFeed) {
      const confirmed = await confirm({
        title: 'Rotate calendar feed URL',
        message:
          'Rotating generates a new secret URL and permanently invalidates the current one. Any calendar app subscribed to the old URL will stop receiving updates and must be re-subscribed.',
        confirmLabel: 'Rotate URL',
        variant: 'danger',
      });
      if (!confirmed) return;
    }

    setIsWorking(true);
    setMessage(null);
    setCopied(false);
    try {
      const data = await calendarFeedService.rotateToken();
      setTokenInfo(data);
      setMessage({
        type: 'success',
        text: hasFeed
          ? 'New feed URL generated. The old URL no longer works.'
          : 'Calendar feed enabled. Copy the URL below into your calendar app.',
      });
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, "Couldn't create the feed URL. Try again."),
      });
    } finally {
      setIsWorking(false);
    }
  };

  const handleRevoke = async () => {
    const confirmed = await confirm({
      title: 'Turn off calendar feed',
      message:
        'This permanently disables the current feed URL. Subscribed calendar apps will stop receiving updates. You can generate a new URL later.',
      confirmLabel: 'Turn off feed',
      variant: 'danger',
    });
    if (!confirmed) return;

    setIsWorking(true);
    setMessage(null);
    setCopied(false);
    try {
      await calendarFeedService.revokeToken();
      setTokenInfo({ token: null, feedPath: null });
      setMessage({ type: 'success', text: 'Calendar feed disabled' });
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, "Couldn't turn off the feed. Try again."),
      });
    } finally {
      setIsWorking(false);
    }
  };

  const handleCopy = async () => {
    if (!feedUrl) return;
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage({ type: 'error', text: "Couldn't copy the link. Select the URL and copy it by hand." });
    }
  };

  const title = 'Calendar feed';
  const description =
    'Subscribe to your trips from Google Calendar, Apple Calendar, Outlook or any calendar app. The feed is a read-only iCal (.ics) URL with your trips, flights, other transport and stays, and your calendar app refreshes it automatically.';

  if (isLoading) {
    return (
      <SettingsPanel title={title} description={description}>
        <p className="text-sm text-slate dark:text-dusk-400">Loading calendar feed settings…</p>
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel
      title={title}
      description={description}
      status={hasFeed ? { label: 'On', tone: 'on' } : { label: 'Off', tone: 'off' }}
    >
      <Notice tone="warning" className="mb-4">
        <p>
          <strong>Keep this URL private.</strong> Anyone who has it can see your trip schedule. If
          it leaks, rotate it. Rotating immediately invalidates the old URL.
        </p>
      </Notice>

      {message && (
        <Notice tone={message.type} className="mb-4">
          {message.text}
        </Notice>
      )}

      {hasFeed && feedUrl && (
        <div className="mb-4">
          <label className="label" htmlFor="calendar-feed-url">
            Your secret feed URL
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="calendar-feed-url"
              type="text"
              readOnly
              value={feedUrl}
              onFocus={(e) => e.target.select()}
              className="input flex-1 font-mono text-xs"
            />
            <button
              onClick={handleCopy}
              type="button"
              className="btn-ghost-sm"
            >
              {copied ? 'Copied' : 'Copy URL'}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-2">
        {hasFeed ? (
          <button
            onClick={handleGenerate}
            disabled={isWorking}
            type="button"
            className="btn-ghost-sm"
          >
            {isWorking ? 'Working…' : 'Rotate feed URL'}
          </button>
        ) : (
          <button
            onClick={handleGenerate}
            disabled={isWorking}
            type="button"
            className="btn btn-primary btn-sm"
          >
            {isWorking ? 'Working…' : 'Enable calendar feed'}
          </button>
        )}

        {hasFeed && (
          <button
            onClick={handleRevoke}
            disabled={isWorking}
            type="button"
            className="btn-link-danger-sm"
          >
            Disable feed
          </button>
        )}
      </div>

      <details className="mt-4 text-sm">
        <summary className="focus-ring cursor-pointer font-semibold text-primary-700 dark:text-gold">
          How to subscribe
        </summary>
        <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate dark:text-dusk-400">
          <li>
            <strong>Google Calendar:</strong> Settings → Add calendar → From URL → paste the feed
            URL (Google refreshes subscribed calendars every 12–24 hours)
          </li>
          <li>
            <strong>Apple Calendar:</strong> File → New Calendar Subscription (Mac) or Settings →
            Calendar → Accounts → Add Subscribed Calendar (iPhone) → paste the feed URL
          </li>
          <li>
            <strong>Outlook:</strong> Add calendar → Subscribe from web → paste the feed URL
          </li>
        </ul>
      </details>
      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
