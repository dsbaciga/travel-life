import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import immichService from '../services/immich.service';
import type { ImmichSettings } from '../types/immich';
import { queryKeys } from '../lib/queryKeys';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

export default function ImmichSettings() {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [apiUrl, setApiUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { data: settings = null, isLoading } = useQuery<ImmichSettings>({
    queryKey: queryKeys.settings.immich(),
    queryFn: () => immichService.getSettings(),
  });

  const hydratedRef = useRef(false);
  useEffect(() => {
    if (settings && !hydratedRef.current) {
      hydratedRef.current = true;
      setApiUrl(settings.immichApiUrl || '');
      // Don't set API key from server for security
    }
  }, [settings]);

  const handleTestConnection = async () => {
    if (!apiUrl || !apiKey) {
      setMessage({ type: 'error', text: 'Enter both the API URL and the API key.' });
      return;
    }

    setIsTesting(true);
    setMessage(null);

    try {
      const result = await immichService.testConnection(apiUrl, apiKey);
      if (result.connected) {
        setMessage({ type: 'success', text: 'Connected to Immich' });
      } else {
        setMessage({ type: 'error', text: "Couldn't connect to Immich. Try again." });
      }
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't test connection. Try again." });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async () => {
    if (!apiUrl || !apiKey) {
      setMessage({ type: 'error', text: 'Enter both the API URL and the API key.' });
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      const result = await immichService.updateSettings({
        immichApiUrl: apiUrl,
        immichApiKey: apiKey,
      });

      setMessage({ type: 'success', text: result.message });
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings.immich() });
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't save settings. Try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearSettings = async () => {
    const confirmed = await confirm({
      title: 'Remove Immich',
      message: 'Your Immich connection is removed. Photos already linked to trips stay.',
      confirmLabel: 'Remove Immich',
      variant: 'danger',
    });
    if (!confirmed) {
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      await immichService.updateSettings({
        immichApiUrl: null,
        immichApiKey: null,
      });

      setApiUrl('');
      setApiKey('');
      setMessage({ type: 'success', text: 'Immich integration removed' });
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings.immich() });
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't clear settings. Try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const title = 'Immich';
  const description = 'Browse your self-hosted Immich photos and link them to trips without uploading duplicates.';

  if (isLoading) {
    return (
      <SettingsPanel title={title} description={description}>
        <p className="text-sm text-slate dark:text-dusk-400">Loading Immich settings…</p>
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel
      title={title}
      description={description}
      status={settings?.immichConfigured ? { label: 'Connected', tone: 'on' } : { label: 'Not set up', tone: 'off' }}
    >
      {message && (
        <Notice tone={message.type} className="mb-4">
          {message.text}
        </Notice>
      )}

      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="immich-api-url">
            Immich API URL *
          </label>
          <input
            id="immich-api-url"
            type="url"
            value={apiUrl}
            onChange={(e) => setApiUrl(e.target.value)}
            placeholder="https://immich.example.com/api"
            className="input"
          />
          <p className="text-xs text-slate dark:text-dusk-400 mt-1">
            The base URL of your Immich instance API (e.g., https://immich.example.com/api)
          </p>
        </div>

        <div>
          <label className="label" htmlFor="immich-api-key">
            Immich API key *
          </label>
          <input
            id="immich-api-key"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Enter your Immich API key"
            className="input"
          />
          <p className="text-xs text-slate dark:text-dusk-400 mt-1">
            Your Immich API key (found in Account Settings → API Keys in Immich)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !apiUrl || !apiKey}
            className="btn btn-primary btn-sm"
          >
            {isSaving ? 'Saving…' : 'Save'}
          </button>

          <button
            type="button"
            onClick={handleTestConnection}
            disabled={isTesting || !apiUrl || !apiKey}
            className="btn-ghost-sm"
          >
            {isTesting ? 'Testing…' : 'Test connection'}
          </button>

          {settings?.immichConfigured && (
            <button
              type="button"
              onClick={handleClearSettings}
              disabled={isSaving}
              className="btn-link-danger-sm"
            >
              Clear settings
            </button>
          )}
        </div>
      </div>

      <details className="mt-4 text-sm">
        <summary className="focus-ring cursor-pointer font-semibold text-primary-700 dark:text-gold">
          How to get a key
        </summary>
        <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate dark:text-dusk-400">
          <li>Log into your Immich instance</li>
          <li>Go to Account Settings (click your profile picture)</li>
          <li>Navigate to the "API Keys" section</li>
          <li>Click "New API Key"</li>
          <li>Give it a name (e.g., "Travel Life")</li>
          <li>Copy the generated API key and paste it above</li>
        </ol>
      </details>
      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
