import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import googleMapsService from '../services/googleMaps.service';
import { useUpdateUser } from '../store/authStore';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';
import type {
  GeocodingProviderType,
  GoogleApiProbeStatus,
  GoogleMapType,
  GoogleMapsSettings as GoogleMapsSettingsData,
  GoogleMapsTestResult,
  MapProvider,
  RoutingProviderType,
} from '../types/googleMaps';

const PROBE_LABELS: Array<{ key: keyof Omit<GoogleMapsTestResult, 'messages'>; label: string }> = [
  { key: 'places', label: 'Places API (New)' },
  { key: 'geocoding', label: 'Geocoding API' },
  { key: 'routes', label: 'Routes API' },
  { key: 'mapTiles', label: 'Map Tiles API' },
];

function statusPill(status: GoogleApiProbeStatus) {
  if (status === 'ok') {
    return (
      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
        Ready
      </span>
    );
  }
  if (status === 'denied') {
    return (
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
        Not enabled
      </span>
    );
  }
  return (
    <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-900/40 dark:text-red-300">
      Unavailable
    </span>
  );
}

export default function GoogleMapsSettings() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const updateUser = useUpdateUser();
  const [settings, setSettings] = useState<GoogleMapsSettingsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSavingKey, setIsSavingKey] = useState(false);
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testResult, setTestResult] = useState<GoogleMapsTestResult | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const syncUserStore = (data: GoogleMapsSettingsData) => {
    updateUser({
      mapProvider: data.mapProvider,
      googleMapType: data.googleMapType,
      geocodingProvider: data.geocodingProvider,
      routingProvider: data.routingProvider,
    });
  };

  useEffect(() => {
    let cancelled = false;
    googleMapsService
      .getSettings()
      .then((data) => {
        if (!cancelled) {
          setSettings(data);
          syncUserStore(data);
          setLoadError(null);
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to load Google Maps settings:', error);
        if (!cancelled) {
          setLoadError("Couldn't load Google Maps settings. Reload the page to try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveKey = async () => {
    if (!apiKeyInput.trim()) {
      setMessage({ type: 'error', text: 'Enter your Google Maps API key.' });
      return;
    }

    setIsSavingKey(true);
    setMessage(null);
    try {
      const updated = await googleMapsService.updateSettings({ apiKey: apiKeyInput.trim() });
      setSettings(updated);
      syncUserStore(updated);
      setApiKeyInput('');
      setMessage({ type: 'success', text: 'Google Maps API key saved.' });
      toast.success('Google Maps API key saved');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({
        type: 'error',
        text: error.response?.data?.message || "Couldn't save Google Maps API key. Try again.",
      });
    } finally {
      setIsSavingKey(false);
    }
  };

  const handleClearKey = async () => {
    const confirmed = await confirm({
      title: 'Remove Google Maps key?',
      message:
        'Your API key is removed and maps, place search and routing return to OpenStreetMap defaults.',
      confirmLabel: 'Remove key',
      variant: 'danger',
    });
    if (!confirmed) return;

    setIsSavingKey(true);
    setMessage(null);
    setTestResult(null);
    try {
      const updated = await googleMapsService.clearKey();
      setSettings(updated);
      syncUserStore(updated);
      setApiKeyInput('');
      setMessage({ type: 'success', text: 'Google Maps API key removed.' });
      toast.success('Google Maps API key removed');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({
        type: 'error',
        text: error.response?.data?.message || "Couldn't remove API key. Try again.",
      });
    } finally {
      setIsSavingKey(false);
    }
  };

  const handleTest = async () => {
    if (!apiKeyInput.trim() && !settings?.apiKeySet) {
      setMessage({ type: 'error', text: 'Enter or save a Google Maps API key first.' });
      return;
    }

    setIsTesting(true);
    setMessage(null);
    try {
      const result = await googleMapsService.testConnection(apiKeyInput.trim() || undefined);
      setTestResult(result);
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({
        type: 'error',
        text: error.response?.data?.message || "Couldn't test the Google Maps API key.",
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleProviderChange = async (
    patch: Partial<{
      mapProvider: MapProvider;
      googleMapType: GoogleMapType;
      geocodingProvider: GeocodingProviderType;
      routingProvider: RoutingProviderType;
    }>
  ) => {
    if (!settings) return;
    const previous = settings;
    setSettings({ ...settings, ...patch });
    setIsSavingPrefs(true);
    setMessage(null);
    try {
      const updated = await googleMapsService.updateSettings(patch);
      setSettings(updated);
      syncUserStore(updated);
      toast.success('Google Maps preferences saved');
    } catch (err: unknown) {
      setSettings(previous);
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({
        type: 'error',
        text: error.response?.data?.message || "Couldn't save preferences. Try again.",
      });
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const title = 'Google Maps';
  const description =
    'Optionally use your own Google Maps API key for map tiles, place search and driving or walking routes.';

  const anyEnabled =
    settings?.apiKeySet &&
    (settings.mapProvider === 'google' ||
      settings.geocodingProvider === 'google' ||
      settings.routingProvider === 'google');

  if (isLoading) {
    return (
      <SettingsPanel title={title} description={description}>
        <p className="text-sm text-slate dark:text-dusk-400">Loading Google Maps settings…</p>
      </SettingsPanel>
    );
  }

  return (
    <>
      <SettingsPanel
        title={title}
        description={description}
        status={
          settings?.apiKeySet
            ? { label: anyEnabled ? 'Active' : 'Key saved', tone: anyEnabled ? 'on' : 'warning' }
            : { label: 'Not set up', tone: 'off' }
        }
      >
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

        <div className="space-y-5 max-w-xl">
          <div>
            <label className="label" htmlFor="google-maps-api-key">
              Google Maps API key
            </label>
            <div className="flex gap-2">
              <input
                id="google-maps-api-key"
                type={showKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  settings?.apiKeySet ? 'Saved (enter a new key to replace)' : 'AIzaSy…'
                }
                className="input flex-1"
              />
              <button
                type="button"
                aria-pressed={showKey}
                aria-label={showKey ? 'Hide Google Maps API key' : 'Show Google Maps API key'}
                onClick={() => setShowKey((prev) => !prev)}
                className="btn btn-secondary shrink-0"
              >
                {showKey ? 'Hide' : 'Show'}
              </button>
            </div>
            <p className="text-xs text-slate dark:text-dusk-400 mt-1">
              Encrypted on the server and never sent to your browser. All Google Maps requests are
              proxied through Travel Life.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleSaveKey()}
                disabled={isSavingKey || !apiKeyInput.trim()}
                className="btn btn-primary"
              >
                {isSavingKey ? 'Saving…' : 'Save API key'}
              </button>
              <button
                type="button"
                onClick={() => void handleTest()}
                disabled={isTesting || (!apiKeyInput.trim() && !settings?.apiKeySet)}
                className="btn btn-secondary"
              >
                {isTesting ? 'Testing…' : 'Test APIs'}
              </button>
              {settings?.apiKeySet && (
                <button
                  type="button"
                  onClick={() => void handleClearKey()}
                  disabled={isSavingKey}
                  className="btn btn-secondary text-red-700 dark:text-red-300"
                >
                  Remove key
                </button>
              )}
            </div>
          </div>

          {testResult && (
            <div className="rounded-lg border border-gray-200 bg-parchment/40 p-3 dark:border-dusk-700 dark:bg-navy-900/40">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate dark:text-dusk-400">
                API check results
              </p>
              <ul className="space-y-1.5 text-sm">
                {PROBE_LABELS.map(({ key, label }) => (
                  <li key={key} className="flex items-center justify-between gap-2">
                    <span className="text-charcoal dark:text-warm-gray">{label}</span>
                    {statusPill(testResult[key])}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {settings && (
            <div className="grid grid-cols-1 gap-4 border-t border-gray-200 pt-4 dark:border-dusk-700 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="google-maps-tile-provider">
                  Interactive maps
                </label>
                <select
                  id="google-maps-tile-provider"
                  value={settings.mapProvider}
                  disabled={(!settings.apiKeySet && settings.mapProvider !== 'google') || isSavingPrefs}
                  onChange={(e) =>
                    void handleProviderChange({ mapProvider: e.target.value as MapProvider })
                  }
                  className="input w-full disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <option value="openstreetmap">OpenStreetMap / CARTO (default)</option>
                  <option value="google">Google Maps</option>
                </select>
              </div>

              {settings.mapProvider === 'google' && (
                <div>
                  <label className="label" htmlFor="google-maps-tile-style">
                    Google map style
                  </label>
                  <select
                    id="google-maps-tile-style"
                    value={settings.googleMapType}
                    disabled={!settings.apiKeySet || isSavingPrefs}
                    onChange={(e) =>
                      void handleProviderChange({ googleMapType: e.target.value as GoogleMapType })
                    }
                    className="input w-full disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="roadmap">Roadmap</option>
                    <option value="satellite">Satellite</option>
                    <option value="terrain">Terrain</option>
                    <option value="hybrid">Hybrid (satellite + labels)</option>
                  </select>
                </div>
              )}

              <div>
                <label className="label" htmlFor="google-maps-geocoding-provider">
                  Place search &amp; geocoding
                </label>
                <select
                  id="google-maps-geocoding-provider"
                  value={settings.geocodingProvider}
                  disabled={(!settings.apiKeySet && settings.geocodingProvider !== 'google') || isSavingPrefs}
                  onChange={(e) =>
                    void handleProviderChange({
                      geocodingProvider: e.target.value as GeocodingProviderType,
                    })
                  }
                  className="input w-full disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <option value="nominatim">Nominatim / OpenStreetMap (default)</option>
                  <option value="google">Google Places &amp; Geocoding</option>
                </select>
              </div>

              <div>
                <label className="label" htmlFor="google-maps-routing-provider">
                  Routing &amp; travel times
                </label>
                <select
                  id="google-maps-routing-provider"
                  value={settings.routingProvider}
                  disabled={(!settings.apiKeySet && settings.routingProvider !== 'google') || isSavingPrefs}
                  onChange={(e) =>
                    void handleProviderChange({
                      routingProvider: e.target.value as RoutingProviderType,
                    })
                  }
                  className="input w-full disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <option value="openrouteservice">OpenRouteService (default)</option>
                  <option value="google">Google Routes API</option>
                </select>
              </div>
            </div>
          )}
        </div>

        <details className="mt-4 text-sm">
          <summary className="focus-ring cursor-pointer font-semibold text-primary-700 dark:text-teal-300">
            APIs to enable &amp; billing notes
          </summary>
          <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate dark:text-dusk-400">
            <li>
              In Google Cloud Console, enable only the APIs you plan to turn on:
              <strong> Places API (New)</strong>, <strong>Geocoding API</strong>,{' '}
              <strong>Routes API</strong>, and/or <strong>Map Tiles API</strong>.
            </li>
            <li>
              Google Maps Platform requires a billing account and includes monthly free-usage
              thresholds. Set a budget alert or daily quota cap in Google Cloud Console to avoid
              surprises.
            </li>
            <li>
              If any Google call fails or hits quota, Travel Life falls back to OpenStreetMap /
              Nominatim / OpenRouteService automatically.
            </li>
            <li>
              Public shared trip links and offline map caches always use OpenStreetMap tiles so your
              personal API key is never billed by public visitors.
            </li>
          </ul>
        </details>
      </SettingsPanel>
      <ConfirmDialogComponent />
    </>
  );
}
