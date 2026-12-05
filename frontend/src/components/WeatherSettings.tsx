import { useState, useEffect } from 'react';
import userService from '../services/user.service';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

export default function WeatherSettings() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [settings, setSettings] = useState<{ weatherApiKeySet: boolean } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const data = await userService.getWeatherSettings();
      setSettings(data);
      // Don't set API key from server for security
    } catch (error) {
      console.error('Failed to load weather settings:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (!apiKey) {
      setMessage({ type: 'error', text: 'Enter an API key' });
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      const result = await userService.updateWeatherSettings({
        weatherApiKey: apiKey,
      });

      setMessage({ type: 'success', text: result.message });
      await loadSettings();
      setApiKey(''); // Clear the input after successful save
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't save settings. Try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearSettings = async () => {
    const confirmed = await confirm({
      title: 'Remove weather API key',
      message: 'Weather forecasts stop until you add a key again.',
      confirmLabel: 'Remove key',
      variant: 'danger',
    });
    if (!confirmed) {
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      await userService.updateWeatherSettings({
        weatherApiKey: null,
      });

      setApiKey('');
      setMessage({ type: 'success', text: 'Weather API key removed' });
      await loadSettings();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't clear settings. Try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const title = 'Weather';
  const description = 'Add your OpenWeatherMap key to show the forecast on each day of a trip.';

  if (isLoading) {
    return (
      <SettingsPanel title={title} description={description}>
        <p className="text-sm text-slate dark:text-dusk-400">Loading weather settings…</p>
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel
      title={title}
      description={description}
      status={settings?.weatherApiKeySet ? { label: 'Connected', tone: 'on' } : { label: 'Not set up', tone: 'off' }}
    >
      <Notice tone="warning" className="mb-4">
        <p>
          This needs the <strong>One Call API 3.0</strong> subscription (separate from the free tier).
          It includes 1,000 complimentary daily calls. Historical weather data for past trips requires a paid subscription.
        </p>
      </Notice>

      {message && (
        <Notice tone={message.type} className="mb-4">
          {message.text}
        </Notice>
      )}

      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="weather-api-key">
            OpenWeatherMap API key *
          </label>
          <input
            id="weather-api-key"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={settings?.weatherApiKeySet ? "Enter new API key to update" : "Enter your API key"}
            className="input"
          />
          <p className="text-xs text-slate dark:text-dusk-400 mt-1">
            Your OpenWeatherMap API key (free tier is sufficient)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !apiKey}
            className="btn btn-primary btn-sm"
          >
            {isSaving ? 'Saving…' : 'Save'}
          </button>

          {settings?.weatherApiKeySet && (
            <button
              type="button"
              onClick={handleClearSettings}
              disabled={isSaving}
              className="btn-link-danger-sm"
            >
              Clear API key
            </button>
          )}
        </div>
      </div>

      <details className="mt-4 text-sm">
        <summary className="focus-ring cursor-pointer font-semibold text-primary-700 dark:text-teal-300">
          How to get a key
        </summary>
        <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate dark:text-dusk-400">
          <li>Go to <a href="https://openweathermap.org/api/one-call-3" target="_blank" rel="noopener noreferrer" className="text-primary-700 dark:text-teal-300 underline">openweathermap.org/api/one-call-3</a></li>
          <li>Click "Subscribe" and select the One Call API 3.0 plan</li>
          <li>Complete the subscription process (1,000 free daily calls included)</li>
          <li>Navigate to "API keys" in your account dashboard</li>
          <li>Copy your API key and paste it above</li>
          <li>Note: It may take a few minutes for a new API key to become active</li>
        </ol>
      </details>
      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
