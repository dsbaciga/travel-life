import { useState, useEffect } from 'react';
import userService from '../services/user.service';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';
export default function AviationstackSettings() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [settings, setSettings] = useState<{ aviationstackApiKeySet: boolean } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const data = await userService.getAviationstackSettings();
      setSettings(data);
      // Don't set API key from server for security
    } catch (error) {
      console.error('Failed to load Aviationstack settings:', error);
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
      const result = await userService.updateAviationstackSettings({
        aviationstackApiKey: apiKey,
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
      title: 'Remove Aviationstack API key',
      message: 'Flight tracking stops until you add a key again.',
      confirmLabel: 'Remove key',
      variant: 'danger',
    });
    if (!confirmed) {
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      await userService.updateAviationstackSettings({
        aviationstackApiKey: null,
      });

      setApiKey('');
      setMessage({ type: 'success', text: 'Aviationstack API key removed' });
      await loadSettings();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't clear settings. Try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const title = 'Aviationstack';
  const description = 'Add your Aviationstack key to show live flight tracking on each flight.';

  if (isLoading) {
    return (
      <SettingsPanel title={title} description={description}>
        <p className="text-sm text-slate dark:text-dusk-400">Loading Aviationstack settings…</p>
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel
      title={title}
      description={description}
      status={settings?.aviationstackApiKeySet ? { label: 'Connected', tone: 'on' } : { label: 'Not set up', tone: 'off' }}
    >
      {message && (
        <Notice tone={message.type} className="mb-4">
          {message.text}
        </Notice>
      )}

      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="aviationstack-api-key">
            Aviationstack API key *
          </label>
          <input
            id="aviationstack-api-key"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={settings?.aviationstackApiKeySet ? "Enter new API key to update" : "Enter your API key"}
            className="input"
          />
          <p className="text-xs text-slate dark:text-dusk-400 mt-1">
            Your Aviationstack API key (free tier includes 100 requests/month)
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

          {settings?.aviationstackApiKeySet && (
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
          <li>Go to <a href="https://aviationstack.com/product" target="_blank" rel="noopener noreferrer" className="text-primary-700 dark:text-teal-300 underline">aviationstack.com</a></li>
          <li>Click "Sign up" or "Get Free API Key"</li>
          <li>Complete the registration process</li>
          <li>Navigate to your dashboard</li>
          <li>Copy your API key and paste it above</li>
          <li>Note: Free tier includes 100 requests per month</li>
        </ol>
      </details>
      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
