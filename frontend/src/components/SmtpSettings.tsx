import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import userService from '../services/user.service';
import type { SmtpSettingsResponse } from '../services/user.service';
import { queryKeys } from '../lib/queryKeys';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';
import Switch from './ui/Switch';

type SmtpProvider = 'gmail' | 'outlook' | 'sendgrid' | 'mailgun' | 'other';

interface ProviderPreset {
  label: string;
  host: string;
  port: number;
  secure: boolean;
  userLabel: string;
  userPlaceholder: string;
  passwordLabel: string;
  fixedUser?: string; // If set, user field is hidden and this value is used
  instructions: string[];
}

const PROVIDER_PRESETS: Record<SmtpProvider, ProviderPreset> = {
  gmail: {
    label: 'Gmail',
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    userLabel: 'Gmail address',
    userPlaceholder: 'you@gmail.com',
    passwordLabel: 'App password',
    instructions: [
      'Go to your Google Account > Security',
      'Enable 2-Step Verification if not already enabled',
      'Go to App Passwords (search "App Passwords" in account settings)',
      'Create an app password for "Mail"',
      'Use the generated 16-character password below',
    ],
  },
  outlook: {
    label: 'Outlook / Office 365',
    host: 'smtp.office365.com',
    port: 587,
    secure: false,
    userLabel: 'Email address',
    userPlaceholder: 'you@outlook.com',
    passwordLabel: 'Password',
    instructions: [
      'Use your Outlook / Office 365 email and password',
      'If you have 2FA enabled, you may need an app password',
      'Go to Security > App Passwords in your Microsoft account',
    ],
  },
  sendgrid: {
    label: 'SendGrid',
    host: 'smtp.sendgrid.net',
    port: 587,
    secure: false,
    userLabel: 'Username',
    userPlaceholder: '',
    passwordLabel: 'API key',
    fixedUser: 'apikey',
    instructions: [
      'Log into your SendGrid account',
      'Go to Settings > API Keys',
      'Create an API key with "Mail Send" permission',
      'Paste the API key as the password below',
    ],
  },
  mailgun: {
    label: 'Mailgun',
    host: 'smtp.mailgun.org',
    port: 587,
    secure: false,
    userLabel: 'SMTP username',
    userPlaceholder: 'postmaster@your-domain.mailgun.org',
    passwordLabel: 'SMTP password',
    instructions: [
      'Log into your Mailgun dashboard',
      'Go to Sending > Domains and select your domain',
      'Find the SMTP credentials section',
      'Use the SMTP login and password shown there',
    ],
  },
  other: {
    label: 'Other',
    host: '',
    port: 587,
    secure: false,
    userLabel: 'Username',
    userPlaceholder: 'SMTP username or email',
    passwordLabel: 'Password',
    instructions: [
      'Enter your SMTP server details from your email provider',
      'Common ports: 587 (STARTTLS), 465 (SSL/TLS), 25 (unencrypted)',
      'Set "Use SSL/TLS" to on for port 465, off for port 587',
    ],
  },
};

function mapProviderFromString(provider: string | null): SmtpProvider {
  if (provider && provider in PROVIDER_PRESETS) return provider as SmtpProvider;
  return 'other';
}

export default function SmtpSettings() {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state
  const [provider, setProvider] = useState<SmtpProvider>('gmail');
  const [host, setHost] = useState('');
  const [port, setPort] = useState(587);
  const [secure, setSecure] = useState(false);
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [from, setFrom] = useState('');

  const preset = PROVIDER_PRESETS[provider];
  const isOther = provider === 'other';

  const { data: settings = null, isLoading } = useQuery<SmtpSettingsResponse>({
    queryKey: queryKeys.settings.smtp(),
    queryFn: () => userService.getSmtpSettings(),
  });

  const hydratedRef = useRef(false);
  useEffect(() => {
    if (!settings || hydratedRef.current) return;
    hydratedRef.current = true;
    // Populate form with saved values
    const savedProvider = mapProviderFromString(settings.smtpProvider);
    setProvider(savedProvider);
    if (savedProvider === 'other') {
      setHost(settings.smtpHost || '');
      setPort(settings.smtpPort ?? 587);
      setSecure(settings.smtpSecure ?? false);
    }
    setUser(settings.smtpUser || '');
    setFrom(settings.smtpFrom || '');
    // Don't set password from server for security
  }, [settings]);

  const handleProviderChange = (newProvider: SmtpProvider) => {
    setProvider(newProvider);
    const newPreset = PROVIDER_PRESETS[newProvider];
    if (newProvider !== 'other') {
      setHost(newPreset.host);
      setPort(newPreset.port);
      setSecure(newPreset.secure);
      if (newPreset.fixedUser) {
        setUser(newPreset.fixedUser);
      }
    }
    setMessage(null);
  };

  const getEffectiveHost = () => isOther ? host : preset.host;
  const getEffectivePort = () => isOther ? port : preset.port;
  const getEffectiveSecure = () => isOther ? secure : preset.secure;
  const getEffectiveUser = () => preset.fixedUser || user;

  const canSave = () => {
    if (!getEffectiveUser() && !preset.fixedUser) return false;
    if (!password && !settings?.smtpPasswordSet) return false;
    if (isOther && !host) return false;
    return true;
  };

  const handleSave = async () => {
    if (!canSave()) {
      setMessage({ type: 'error', text: 'Fill in the required fields.' });
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      const data: Record<string, string | number | boolean | null> = {
        smtpProvider: provider,
        smtpHost: getEffectiveHost(),
        smtpPort: getEffectivePort(),
        smtpSecure: getEffectiveSecure(),
        smtpUser: getEffectiveUser(),
        smtpFrom: from || null,
      };
      // Only send password if the user entered one
      if (password) {
        data.smtpPassword = password;
      }

      const result = await userService.updateSmtpSettings(data);
      setMessage({ type: 'success', text: result.message });
      setPassword(''); // Clear password input after save
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings.smtp() });
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't save SMTP settings. Try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setMessage(null);

    try {
      const result = await userService.testSmtpSettings();
      setMessage({ type: 'success', text: result.message });
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't send test email. Try again." });
    } finally {
      setIsTesting(false);
    }
  };

  const handleClear = async () => {
    const confirmed = await confirm({
      title: 'Remove SMTP settings',
      message: 'Your email settings are removed. The server falls back to its global configuration, if it has one.',
      confirmLabel: 'Remove settings',
      variant: 'danger',
    });
    if (!confirmed) return;

    setIsSaving(true);
    setMessage(null);

    try {
      await userService.updateSmtpSettings({
        smtpProvider: null,
        smtpHost: null,
        smtpPort: null,
        smtpSecure: null,
        smtpUser: null,
        smtpPassword: null,
        smtpFrom: null,
      });

      setProvider('gmail');
      setHost('');
      setPort(587);
      setSecure(false);
      setUser('');
      setPassword('');
      setFrom('');
      setMessage({ type: 'success', text: 'SMTP settings removed' });
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings.smtp() });
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      setMessage({ type: 'error', text: error.response?.data?.message || "Couldn't clear SMTP settings. Try again." });
    } finally {
      setIsSaving(false);
    }
  };


  const title = 'Email (SMTP)';
  const description = 'Send trip invitation emails through your own email provider.';

  if (isLoading) {
    return (
      <SettingsPanel title={title} description={description}>
        <p className="text-sm text-slate dark:text-dusk-400">Loading email settings…</p>
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel
      title={title}
      description={description}
      status={settings?.smtpConfigured ? { label: 'Connected', tone: 'on' } : { label: 'Not set up', tone: 'off' }}
    >
      {settings?.smtpConfigured && settings.smtpHost && (
        <p className="mb-4 text-xs text-slate dark:text-dusk-400">Sending through {settings.smtpHost}</p>
      )}

      {message && (
        <Notice tone={message.type} className="mb-4">
          {message.text}
        </Notice>
      )}

      <div className="space-y-4">
        {/* Provider selector */}
        <div>
          <label className="label" htmlFor="smtp-provider">
            Email provider
          </label>
          <select
            id="smtp-provider"
            value={provider}
            onChange={(e) => handleProviderChange(e.target.value as SmtpProvider)}
            className="input"
          >
            {Object.entries(PROVIDER_PRESETS).map(([key, p]) => (
              <option key={key} value={key}>{p.label}</option>
            ))}
          </select>
        </div>

        {/* Host (only for "Other") */}
        {isOther && (
          <div>
            <label className="label" htmlFor="smtp-host">
              SMTP host *
            </label>
            <input
              id="smtp-host"
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="smtp.example.com"
              className="input"
            />
          </div>
        )}

        {/* Port and Secure (only for "Other") */}
        {isOther && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="smtp-port">
                Port *
              </label>
              <input
                id="smtp-port"
                type="number"
                value={port}
                onChange={(e) => setPort(parseInt(e.target.value, 10) || 587)}
                min={1}
                max={65535}
                className="input"
              />
            </div>
            <Switch
              checked={secure}
              onChange={setSecure}
              label="Use SSL/TLS"
              description={secure ? 'On (port 465)' : 'Off (port 587)'}
            />
          </div>
        )}

        {/* Username (hidden for SendGrid which uses fixed "apikey") */}
        {!preset.fixedUser && (
          <div>
            <label className="label" htmlFor="smtp-user">
              {preset.userLabel} *
            </label>
            <input
              id="smtp-user"
              type="text"
              value={user}
              onChange={(e) => setUser(e.target.value)}
              placeholder={preset.userPlaceholder}
              className="input"
            />
          </div>
        )}

        {/* Password / API Key */}
        <div>
          <label className="label" htmlFor="smtp-password">
            {preset.passwordLabel} *
          </label>
          <input
            id="smtp-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={settings?.smtpPasswordSet ? `Enter new ${preset.passwordLabel.toLowerCase()} to update` : `Enter your ${preset.passwordLabel.toLowerCase()}`}
            className="input"
          />
        </div>

        {/* From address (always shown) */}
        <div>
          <label className="label" htmlFor="smtp-from">
            From address
          </label>
          <input
            id="smtp-from"
            type="text"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            placeholder='Travel Life <noreply@example.com>'
            className="input"
          />
          <p className="text-xs text-slate dark:text-dusk-400 mt-1">
            The "From" address shown on sent emails. Leave blank to use your SMTP username.
          </p>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !canSave()}
            className="btn btn-primary btn-sm"
          >
            {isSaving ? 'Saving…' : 'Save'}
          </button>

          {settings?.smtpConfigured && (
            <button
              type="button"
              onClick={handleTest}
              disabled={isTesting || isSaving}
              className="btn-ghost-sm"
            >
              {isTesting ? 'Sending…' : 'Send test email'}
            </button>
          )}

          {settings?.smtpConfigured && (
            <button
              type="button"
              onClick={handleClear}
              disabled={isSaving}
              className="btn-link-danger-sm"
            >
              Clear settings
            </button>
          )}
        </div>
      </div>

      {/* Provider-specific instructions */}
      <details className="mt-4 text-sm">
        <summary className="focus-ring cursor-pointer font-semibold text-primary-700 dark:text-gold">
          How to set up {preset.label}
        </summary>
        <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate dark:text-dusk-400">
          {preset.instructions.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </details>

      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
