import { useState, useEffect, useId } from 'react';
import userService, { type LlmSettingsResponse } from '../services/user.service';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

interface Preset {
  label: string;
  baseUrl: string;
  model: string;
  requiresApiKey: boolean;
  hint: string;
}

const PRESETS: Preset[] = [
  {
    label: 'Ollama (local)',
    baseUrl: 'http://ollama:11434/v1',
    model: 'llama3.1:8b',
    requiresApiKey: false,
    hint: 'Uses the Ollama container on the same Docker network. No API key needed. Update the host if your Ollama service is named differently.',
  },
  {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    requiresApiKey: true,
    hint: 'Requires an OpenAI API key starting with sk-.',
  },
  {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'anthropic/claude-sonnet-4.6',
    requiresApiKey: true,
    hint: 'Routes to many providers. Requires an OpenRouter API key.',
  },
];

export default function LlmSettings() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [settings, setSettings] = useState<LlmSettingsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const apiKeyId = useId();
  const baseUrlId = useId();
  const modelId = useId();

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const data = await userService.getLlmSettings();
      setSettings(data);
      setBaseUrl(data.llmBaseUrl ?? '');
      setModel(data.llmModel ?? '');
      // Never populate apiKey from server
    } catch (error) {
      console.error('Failed to load LLM settings:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const applyPreset = (preset: Preset) => {
    setBaseUrl(preset.baseUrl);
    setModel(preset.model);
    if (!preset.requiresApiKey) {
      setApiKey('');
    }
    setMessage({ type: 'success', text: preset.hint });
  };

  const handleSave = async () => {
    if (!baseUrl && !apiKey && !settings?.llmConfigured) {
      setMessage({ type: 'error', text: 'Enter a base URL or an API key.' });
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      const payload: { llmApiKey?: string | null; llmBaseUrl?: string | null; llmModel?: string | null } = {
        llmBaseUrl: baseUrl || null,
        llmModel: model || null,
      };
      // Only send apiKey if user typed a new one — empty means "leave as-is"
      if (apiKey) {
        payload.llmApiKey = apiKey;
      }

      const result = await userService.updateLlmSettings(payload);
      setMessage({ type: 'success', text: result.message });
      await loadSettings();
      setApiKey('');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't save settings. Try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleClear = async () => {
    const confirmed = await confirm({
      title: 'Clear LLM settings',
      message: 'Remove your LLM configuration? AI features will fall back to any server-level LLM_API_KEY env var, or be disabled if none is set.',
      confirmLabel: 'Clear settings',
      variant: 'danger',
    });
    if (!confirmed) return;

    setIsSaving(true);
    setMessage(null);

    try {
      await userService.updateLlmSettings({
        llmApiKey: null,
        llmBaseUrl: null,
        llmModel: null,
      });
      setApiKey('');
      setBaseUrl('');
      setModel('');
      setMessage({ type: 'success', text: 'LLM settings cleared' });
      await loadSettings();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't clear settings. Try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearApiKey = async () => {
    const confirmed = await confirm({
      title: 'Remove API key',
      message: 'Remove the stored API key? This is useful when switching to a no-auth local LLM like Ollama.',
      confirmLabel: 'Remove key',
      variant: 'danger',
    });
    if (!confirmed) return;

    setIsSaving(true);
    setMessage(null);

    try {
      await userService.updateLlmSettings({ llmApiKey: null });
      setApiKey('');
      setMessage({ type: 'success', text: 'API key removed' });
      await loadSettings();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't remove API key. Try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const title = 'AI (LLM)';
  const description =
    'Connect an OpenAI-compatible server for PDF booking import, journal summaries and suggestions, and link suggestions.';

  if (isLoading) {
    return (
      <SettingsPanel title={title} description={description}>
        <p className="text-sm text-slate dark:text-dusk-400">Loading LLM settings…</p>
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel
      title={title}
      description={description}
      status={settings?.llmConfigured ? { label: 'Connected', tone: 'on' } : { label: 'Not set up', tone: 'off' }}
    >
      <p className="mb-4 text-xs text-slate dark:text-dusk-400">
        Works with OpenAI, OpenRouter, Ollama, LM Studio, or any other OpenAI-compatible server.
        {settings?.llmConfigured && (settings.llmApiKeySet ? ' Using an API key.' : ' Using no-auth / local mode.')}
      </p>

      {message && (
        <Notice tone={message.type} className="mb-4">
          {message.text}
        </Notice>
      )}

      <div className="mb-4">
        <p className="text-sm font-semibold text-charcoal dark:text-white mb-2">Quick presets</p>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              className="chip"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <label className="label" htmlFor={baseUrlId}>
            Base URL
          </label>
          <input
            id={baseUrlId}
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://api.openai.com/v1"
            className="input"
          />
          <p className="text-xs text-slate dark:text-dusk-400 mt-1">
            OpenAI-compatible endpoint. Must include the <code>/v1</code> path suffix.
          </p>
        </div>

        <div>
          <label className="label" htmlFor={modelId}>
            Model
          </label>
          <input
            id={modelId}
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="gpt-4o-mini"
            className="input"
          />
          <p className="text-xs text-slate dark:text-dusk-400 mt-1">
            Model identifier (e.g., <code>gpt-4o-mini</code>, <code>llama3.1:8b</code>, <code>qwen2.5:7b-instruct</code>).
            For Ollama, must match a model you have pulled.
          </p>
        </div>

        <div>
          <label className="label" htmlFor={apiKeyId}>
            API key {settings?.llmApiKeySet && <span className="text-xs font-normal text-slate dark:text-dusk-400">(currently set)</span>}
          </label>
          <input
            id={apiKeyId}
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={settings?.llmApiKeySet ? 'Enter a new key to replace, or leave blank to keep' : 'Leave blank for local LLMs with no auth (e.g., Ollama)'}
            className="input"
          />
          <p className="text-xs text-slate dark:text-dusk-400 mt-1">
            Optional for local LLMs that don't require authentication. Required for OpenAI, OpenRouter, etc.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="btn btn-primary btn-sm"
          >
            {isSaving ? 'Saving…' : 'Save'}
          </button>

          {settings?.llmApiKeySet && (
            <button
              type="button"
              onClick={handleClearApiKey}
              disabled={isSaving}
              className="btn-link-danger-sm"
            >
              Clear API key
            </button>
          )}

          {settings?.llmConfigured && (
            <button
              type="button"
              onClick={handleClear}
              disabled={isSaving}
              className="btn-link-danger-sm"
            >
              Clear all settings
            </button>
          )}
        </div>
      </div>

      <details className="mt-4 text-sm">
        <summary className="focus-ring cursor-pointer font-semibold text-primary-700 dark:text-teal-300">
          Notes for self-hosted LLMs (Ollama, LM Studio, llama.cpp server)
        </summary>
        <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate dark:text-dusk-400">
          <li>
            Base URL must be reachable <strong>from the backend container</strong>. Use the Docker
            service name (e.g., <code>http://ollama:11434/v1</code>), not <code>localhost</code>.
          </li>
          <li>If the LLM is in a separate compose project, join the networks or use <code>host.docker.internal</code>.</li>
          <li>Leave the API key blank and no auth header will be sent.</li>
          <li>
            For PDF import, prefer a 7B+ instruction-tuned model (e.g., <code>llama3.1:8b</code>,{' '}
            <code>qwen2.5:7b-instruct</code>). Smaller models often produce invalid JSON.
          </li>
          <li>First-call latency can be high while the model loads; subsequent calls are faster.</li>
        </ul>
      </details>
      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
