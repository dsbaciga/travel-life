import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import toast from 'react-hot-toast';
import googleAuthService from '../services/googleAuth.service';
import googleDriveService from '../services/googleDrive.service';
import type { RestoreOptions } from '../types/backup';
import type {
  GoogleDriveBackup,
  GoogleDriveBackupFrequency,
  GoogleDriveBackupPage,
  GoogleDriveSettings,
} from '../types/googleDrive';
import { getApiErrorMessage } from '../lib/errors';
import { queryKeys } from '../lib/queryKeys';
import { formatBytes } from '../lib/tileUtils';
import { useGoogleAuthCallback } from '../hooks/useGoogleAuthCallback';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { useTimezoneResolver } from '../hooks/useTimezoneResolver';
import {
  formatRestoreSuccess,
  getRestoreConfirmation,
  reloadAfterRestore,
} from '../utils/backupRestore';
import { formatDateTimeInTimezone } from '../utils/timezone';
import type { ConfirmDialogProps } from './ConfirmDialog';
import SettingsPanel from './settings/SettingsPanel';
import RestoreOptionsFields from './settings/RestoreOptionsFields';
import Icon from './ui/Icon';
import Notice from './ui/Notice';

type ConfirmOptions = Omit<ConfirmDialogProps, 'isOpen' | 'onClose' | 'onConfirm' | 'isLoading'>;

interface GoogleDriveBackupPanelProps {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

type Activity =
  | { kind: 'saving' }
  | { kind: 'backup' }
  | { kind: 'restore' | 'download' | 'delete'; id: string };

interface ScheduleForm {
  folderName: string;
  autoBackupEnabled: boolean;
  frequency: GoogleDriveBackupFrequency;
  hour: number;
  dayOfWeek: number;
  retentionCount: number;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const RETENTION_CHOICES = [5, 10, 20, 30, 50];

const formFromSettings = (s: GoogleDriveSettings): ScheduleForm => ({
  folderName: s.folder.name,
  autoBackupEnabled: s.autoBackupEnabled,
  frequency: s.frequency,
  hour: s.hour,
  dayOfWeek: s.dayOfWeek,
  retentionCount: s.retentionCount,
});

const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

/** Only send people to a Drive link that is plain https. */
const safeLink = (url: string | null | undefined) => (url && url.startsWith('https://') ? url : null);

const LINK_CLASSES = 'focus-ring font-semibold text-primary-700 underline dark:text-gold';

export default function GoogleDriveBackupPanel({ confirm }: GoogleDriveBackupPanelProps) {
  const queryClient = useQueryClient();
  const resolveTz = useTimezoneResolver();
  const { feedback, dismiss } = useGoogleAuthCallback('backup');
  const { isSubmitting: isWorking, run } = useSubmitLock();
  const [form, setForm] = useState<ScheduleForm | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  // Set once the page is about to go away (Google sign-in, or the reload after a restore).
  const [leaving, setLeaving] = useState<'google' | 'reload' | null>(null);
  const [restoreOptions, setRestoreOptions] = useState<RestoreOptions>({
    clearExistingData: true,
    importPhotos: true,
  });

  const {
    data: settings = null,
    isLoading,
    error: settingsError,
    refetch: refetchSettings,
  } = useQuery<GoogleDriveSettings>({
    queryKey: queryKeys.settings.googleDrive(),
    queryFn: () => googleDriveService.getSettings(),
  });

  const loadError = settingsError
    ? getApiErrorMessage(settingsError, "Couldn't load your Google Drive settings.")
    : null;

  useEffect(() => {
    if (settings) {
      // Keep schedule edits that are not saved yet when this is only a refresh.
      setForm((current) => current ?? formFromSettings(settings));
    }
  }, [settings]);

  const busy = isWorking || leaving !== null;
  const connected = settings?.connected ?? false;

  const backupsQuery = useInfiniteQuery<
    GoogleDriveBackupPage,
    Error,
    InfiniteData<GoogleDriveBackupPage>,
    ReturnType<typeof queryKeys.settings.googleDriveBackups>,
    string | undefined
  >({
    queryKey: queryKeys.settings.googleDriveBackups(),
    queryFn: ({ pageParam }) =>
      pageParam ? googleDriveService.listBackups(pageParam) : googleDriveService.listBackups(),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage.nextPageToken ?? undefined,
    enabled: connected,
  });

  useEffect(() => {
    if (backupsQuery.isError) {
      // Google access may have run out: the settings then say to reconnect.
      void refetchSettings();
    }
  }, [backupsQuery.isError, refetchSettings]);

  const backups = useMemo(() => {
    const seen = new Set<string>();
    const list: GoogleDriveBackup[] = [];
    for (const page of backupsQuery.data?.pages ?? []) {
      for (const item of page.backups) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          list.push(item);
        }
      }
    }
    return list;
  }, [backupsQuery.data]);

  const nextPageToken = backupsQuery.hasNextPage ? 'more' : null;
  const loadingMore = backupsQuery.isFetchingNextPage;
  const { refetch: refetchBackups } = backupsQuery;
  const listState: 'idle' | 'loading' | 'ready' | 'error' = !connected
    ? 'idle'
    : backupsQuery.isLoading || (backupsQuery.isFetching && !backupsQuery.data)
      ? 'loading'
      : backupsQuery.isError && !backupsQuery.data
        ? 'error'
        : 'ready';

  const formatTime = useCallback(
    (iso: string, format: 'medium' | 'long' = 'long') =>
      formatDateTimeInTimezone(iso, resolveTz(), undefined, { format, includeTimezone: false }),
    [resolveTz]
  );

  const loadSettings = useCallback(() => refetchSettings(), [refetchSettings]);
  const loadBackups = useCallback(() => refetchBackups(), [refetchBackups]);

  const handleShowMore = async () => {
    if (!backupsQuery.hasNextPage) return;
    const result = await backupsQuery.fetchNextPage();
    if (result.isError) {
      toast.error(getApiErrorMessage(result.error, "Couldn't load more backups. Try again."));
    }
  };

  const handleConnect = () =>
    run(async () => {
      dismiss();
      try {
        const { url } = await googleAuthService.getAuthUrl(['drive'], 'backup');
        setLeaving('google');
        window.location.href = url;
      } catch (error) {
        toast.error(getApiErrorMessage(error, "Couldn't start Google sign-in. Try again."));
      }
    });

  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    return run(async () => {
      if (!settings || !form) return;
      const folderName = form.folderName.trim();
      if (!folderName) {
        toast.error('Enter a folder name.');
        return;
      }
      setActivity({ kind: 'saving' });
      try {
        const updated = await googleDriveService.updateSettings({
          ...(folderName !== settings.folder.name ? { folderName } : {}),
          autoBackupEnabled: form.autoBackupEnabled,
          frequency: form.frequency,
          hour: form.hour,
          dayOfWeek: form.dayOfWeek,
          retentionCount: form.retentionCount,
        });
        queryClient.setQueryData(queryKeys.settings.googleDrive(), updated);
        setForm(formFromSettings(updated));
        toast.success('Backup schedule saved');
      } catch (error) {
        toast.error(getApiErrorMessage(error, "Couldn't save the backup schedule. Try again."));
      } finally {
        setActivity(null);
      }
    });
  };

  const handleBackup = () =>
    run(async () => {
      setActivity({ kind: 'backup' });
      try {
        await googleDriveService.createBackup();
        toast.success('Backup saved to Google Drive');
      } catch (error) {
        toast.error(getApiErrorMessage(error, "Couldn't back up to Google Drive. Try again."));
      } finally {
        setActivity(null);
      }
      // Failed or not, the last backup time and the list may have changed.
      await Promise.all([loadSettings(), loadBackups()]);
    });

  const handleRestore = (backup: GoogleDriveBackup) =>
    run(async () => {
      const label = formatTime(backup.createdTime);
      const confirmed = await confirm(getRestoreConfirmation(restoreOptions, label));
      if (!confirmed) return;

      setActivity({ kind: 'restore', id: backup.id });
      try {
        const result = await googleDriveService.restoreBackup(backup.id, restoreOptions);
        toast.success(formatRestoreSuccess(result.stats));
        setLeaving('reload');
        reloadAfterRestore();
      } catch (error) {
        toast.error(getApiErrorMessage(error, "Couldn't restore from Google Drive. Try again."));
      } finally {
        setActivity(null);
      }
    });

  const handleDownload = (backup: GoogleDriveBackup) =>
    run(async () => {
      setActivity({ kind: 'download', id: backup.id });
      try {
        await googleDriveService.downloadBackup(backup.id, backup.name);
      } catch (error) {
        toast.error(getApiErrorMessage(error, "Couldn't download that backup. Try again."));
      } finally {
        setActivity(null);
      }
    });

  const handleDelete = (backup: GoogleDriveBackup) =>
    run(async () => {
      const confirmed = await confirm({
        title: 'Move backup to Google Drive Trash?',
        message: `The backup from ${formatTime(backup.createdTime)} moves to your Google Drive Trash, where you can recover it for 30 days.`,
        confirmLabel: 'Move to Trash',
        variant: 'danger',
      });
      if (!confirmed) return;

      setActivity({ kind: 'delete', id: backup.id });
      try {
        await googleDriveService.deleteBackup(backup.id);
        queryClient.setQueryData<InfiniteData<GoogleDriveBackupPage>>(
          queryKeys.settings.googleDriveBackups(),
          (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              pages: prev.pages.map((page) => ({
                ...page,
                backups: page.backups.filter((b) => b.id !== backup.id),
              })),
            };
          }
        );
        toast.success('Backup moved to Google Drive Trash');
      } catch (error) {
        toast.error(getApiErrorMessage(error, "Couldn't move that backup to the Trash. Try again."));
      } finally {
        setActivity(null);
      }
    });

  const status = isLoading || !settings
    ? undefined
    : settings.authExpired
      ? { label: 'Reconnect needed', tone: 'warning' as const }
      : settings.connected
        ? { label: 'Connected', tone: 'on' as const }
        : { label: settings.configured ? 'Not connected' : 'Not set up', tone: 'off' as const };

  const retentionChoices = form
    ? Array.from(new Set([...RETENTION_CHOICES, form.retentionCount])).sort((a, b) => a - b)
    : RETENTION_CHOICES;

  const folderLink = safeLink(settings?.folder.webViewLink);
  const backupInProgress = activity?.kind === 'backup';

  const renderConnectButton = (label: string, className: string) => (
    <button type="button" onClick={() => void handleConnect()} disabled={busy} className={className}>
      {leaving === 'google' ? 'Redirecting…' : label}
    </button>
  );

  const renderBackupRow = (backup: GoogleDriveBackup) => {
    const label = formatTime(backup.createdTime);
    const link = safeLink(backup.webViewLink);
    const rowActivity = activity && 'id' in activity && activity.id === backup.id ? activity.kind : null;
    const details = [
      backup.size !== null ? formatBytes(backup.size) : null,
      backup.backupVersion ? `Format ${backup.backupVersion}` : null,
      backup.tripCount !== null ? `${backup.tripCount} ${backup.tripCount === 1 ? 'trip' : 'trips'}` : null,
    ].filter(Boolean);

    return (
      <li key={backup.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-charcoal dark:text-warm-gray">
            <span>{label}</span>
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-slate dark:bg-dusk-700 dark:text-dusk-300">
              {backup.kind === 'scheduled' ? 'Automatic' : 'Manual'}
            </span>
          </p>
          {details.length > 0 && (
            <p className="text-xs text-slate dark:text-dusk-400">{details.join(' · ')}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRestore(backup)}
            disabled={busy}
            aria-label={`Restore backup from ${label}`}
            className="btn btn-secondary btn-sm"
          >
            {rowActivity === 'restore' ? 'Restoring…' : 'Restore'}
          </button>
          <button
            type="button"
            onClick={() => void handleDownload(backup)}
            disabled={busy}
            aria-label={`Download backup from ${label}`}
            className="btn btn-secondary btn-sm"
          >
            {rowActivity === 'download' ? 'Downloading…' : 'Download'}
          </button>
          <button
            type="button"
            onClick={() => void handleDelete(backup)}
            disabled={busy}
            aria-label={`Delete backup from ${label}`}
            className="btn btn-secondary btn-sm text-red-700 dark:text-red-300"
          >
            {rowActivity === 'delete' ? 'Moving…' : 'Delete'}
          </button>
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open backup from ${label} in Google Drive (opens in a new tab)`}
              className={`${LINK_CLASSES} inline-flex items-center gap-1 text-sm no-underline`}
            >
              Open
              <Icon name="externalLink" size={16} />
            </a>
          )}
        </div>
      </li>
    );
  };

  return (
    <SettingsPanel
      title="Google Drive backups"
      description="Save backups to your Google Drive automatically or on demand, and restore from them anytime."
      status={status}
    >
      {feedback && (
        <Notice tone={feedback.tone} className="mb-4">
          {feedback.text}
        </Notice>
      )}

      {isLoading ? (
        <p className="text-sm text-slate dark:text-dusk-400">Loading Google Drive settings…</p>
      ) : !settings ? (
        <div className="space-y-3">
          <Notice tone="error">{loadError}</Notice>
          <button type="button" onClick={() => void loadSettings()} className="btn btn-secondary btn-sm">
            Try again
          </button>
        </div>
      ) : !settings.configured ? (
        <div className="space-y-3">
          <p className="text-sm text-slate dark:text-dusk-400">
            Add your Google credentials first. It takes a few minutes in Google Cloud.
          </p>
          <Link to="/settings?tab=integrations&google_auth=setup" className="btn btn-primary btn-sm">
            Set up Google account
          </Link>
        </div>
      ) : !settings.connected ? (
        <div className="space-y-3">
          {settings.authExpired ? (
            <Notice tone="warning">
              Google Drive access expired. Reconnect your account to resume backups.
            </Notice>
          ) : (
            <p className="text-sm text-slate dark:text-dusk-400">
              Travel Life can only see the folder and backups it creates in your Drive.
            </p>
          )}
          {renderConnectButton(
            settings.authExpired ? 'Reconnect Google Drive' : 'Connect Google Drive',
            'btn btn-primary btn-sm'
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="space-y-1 text-sm text-slate dark:text-dusk-400">
            {settings.accountEmail && <p>Connected as {settings.accountEmail}</p>}
            <p>
              Folder:{' '}
              {folderLink ? (
                <a href={folderLink} target="_blank" rel="noopener noreferrer" className={LINK_CLASSES}>
                  {settings.folder.name}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : (
                settings.folder.name
              )}
            </p>
            <p>
              Last backup:{' '}
              {settings.lastBackupAt ? formatTime(settings.lastBackupAt, 'medium') : 'None yet'}
            </p>
          </div>

          {settings.lastBackupStatus === 'failed' && (
            <Notice tone="warning" title="Your last backup didn't finish.">
              {settings.lastBackupError && <p>{settings.lastBackupError}</p>}
            </Notice>
          )}

          <Notice tone="info">
            Backups aren't encrypted. Anyone who can open this Google account can read them,
            including medical notes and journal entries.
          </Notice>

          <div>
            <button
              type="button"
              onClick={() => void handleBackup()}
              disabled={busy}
              className="btn btn-primary btn-sm"
            >
              {backupInProgress ? (
                <>
                  <Icon name="spinner" size={16} className="-ml-1 mr-2 animate-spin align-text-bottom" />
                  Backing up to Google Drive…
                </>
              ) : (
                'Back up to Google Drive'
              )}
            </button>
          </div>

          {form && (
            <form onSubmit={handleSaveSchedule} className="max-w-xl space-y-4">
              <h3 className="font-display text-base font-semibold text-charcoal dark:text-white">
                Automatic backups
              </h3>

              <label className="flex items-center">
                <input
                  type="checkbox"
                  checked={form.autoBackupEnabled}
                  onChange={(e) => setForm({ ...form, autoBackupEnabled: e.target.checked })}
                  className="rounded border-warm-gray text-primary-600 focus:ring-primary-500 dark:border-dusk-600 dark:bg-dusk-700 dark:focus:ring-gold"
                />
                <span className="ml-2 text-sm text-charcoal dark:text-warm-gray">Back up automatically</span>
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="google-drive-frequency">
                    Frequency
                  </label>
                  <select
                    id="google-drive-frequency"
                    className="input w-full"
                    value={form.frequency}
                    onChange={(e) =>
                      setForm({ ...form, frequency: e.target.value as GoogleDriveBackupFrequency })
                    }
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>

                {form.frequency === 'weekly' && (
                  <div>
                    <label className="label" htmlFor="google-drive-day">
                      Day of week
                    </label>
                    <select
                      id="google-drive-day"
                      className="input w-full"
                      value={form.dayOfWeek}
                      onChange={(e) => setForm({ ...form, dayOfWeek: Number(e.target.value) })}
                    >
                      {WEEKDAYS.map((name, index) => (
                        <option key={name} value={index}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="label" htmlFor="google-drive-hour">
                    Time
                  </label>
                  <select
                    id="google-drive-hour"
                    className="input w-full"
                    value={form.hour}
                    onChange={(e) => setForm({ ...form, hour: Number(e.target.value) })}
                    aria-describedby="google-drive-hour-help"
                  >
                    {HOURS.map((hour) => (
                      <option key={hour} value={hour}>
                        {hourLabel(hour)}
                      </option>
                    ))}
                  </select>
                  <p id="google-drive-hour-help" className="mt-1 text-xs text-slate dark:text-dusk-400">
                    Runs at this hour in {settings.timezone}.
                  </p>
                </div>

                <div>
                  <label className="label" htmlFor="google-drive-retention">
                    Keep last
                  </label>
                  <select
                    id="google-drive-retention"
                    className="input w-full"
                    value={form.retentionCount}
                    onChange={(e) => setForm({ ...form, retentionCount: Number(e.target.value) })}
                    aria-describedby="google-drive-retention-help"
                  >
                    {retentionChoices.map((count) => (
                      <option key={count} value={count}>
                        {count} automatic backups
                      </option>
                    ))}
                  </select>
                  <p
                    id="google-drive-retention-help"
                    className="mt-1 text-xs text-slate dark:text-dusk-400"
                  >
                    Manual backups are never deleted automatically.
                  </p>
                </div>
              </div>

              <div>
                <label className="label" htmlFor="google-drive-folder">
                  Folder name
                </label>
                <input
                  id="google-drive-folder"
                  type="text"
                  className="input w-full"
                  maxLength={255}
                  value={form.folderName}
                  onChange={(e) => setForm({ ...form, folderName: e.target.value })}
                />
              </div>

              <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
                {activity?.kind === 'saving' ? 'Saving…' : 'Save schedule'}
              </button>
            </form>
          )}

          <div>
            <h3 className="mb-2 font-display text-base font-semibold text-charcoal dark:text-white">
              Backups in Google Drive
            </h3>

            {(listState === 'idle' || listState === 'loading') && (
              <p className="text-sm text-slate dark:text-dusk-400">Loading Google Drive backups…</p>
            )}

            {listState === 'error' && (
              <div className="space-y-3">
                <Notice tone="warning">
                  We couldn't load your backups from Google Drive. Your schedule above still works.
                </Notice>
                <button
                  type="button"
                  onClick={() => void loadBackups()}
                  disabled={busy}
                  className="btn btn-secondary btn-sm"
                >
                  Try again
                </button>
              </div>
            )}

            {listState === 'ready' && backups.length === 0 && (
              <div>
                <p className="text-sm font-medium text-charcoal dark:text-warm-gray">
                  No backups in Google Drive yet
                </p>
                <p className="text-sm text-slate dark:text-dusk-400">
                  Run your first backup above to save a copy to your Drive.
                </p>
              </div>
            )}

            {listState === 'ready' && backups.length > 0 && (
              <>
                <div className="mb-3">
                  <p className="mb-2 text-xs text-slate dark:text-dusk-400">Restore options</p>
                  <RestoreOptionsFields value={restoreOptions} onChange={setRestoreOptions} />
                </div>
                <ul className="divide-y divide-gray-200 dark:divide-dusk-700">
                  {backups.map(renderBackupRow)}
                </ul>
                {nextPageToken && (
                  <button
                    type="button"
                    onClick={() => void handleShowMore()}
                    disabled={busy || loadingMore}
                    className="btn btn-secondary btn-sm mt-3"
                  >
                    {loadingMore ? 'Loading…' : 'Show more'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </SettingsPanel>
  );
}
