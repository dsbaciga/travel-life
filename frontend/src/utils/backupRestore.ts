import type { RestoreOptions, RestoreStats } from '../types/backup';
import { getQueryClient } from '../lib/queryClientSetup';
import { clearPersistedCache } from '../lib/queryPersister';

/** The confirm dialog shown before any restore, from a file or from Google Drive. */
export function getRestoreConfirmation(options: RestoreOptions, backupLabel?: string) {
  const effect = options.clearExistingData
    ? "All your existing data is deleted and replaced with the backup. You can't undo this."
    : 'The backup is merged with your existing data.';
  return {
    title: 'Restore from backup',
    message: backupLabel ? `Restore the backup from ${backupLabel}. ${effect}` : effect,
    confirmLabel: 'Restore',
    variant: 'danger' as const,
  };
}

export function formatRestoreSuccess(stats: RestoreStats): string {
  return (
    `Restore completed! Imported ${stats.tripsImported} trips, ` +
    `${stats.locationsImported} places, ${stats.photosImported} photos, ` +
    `${stats.activitiesImported} activities, and more.` +
    (stats.receiptsNotRestored
      ? ` ${stats.receiptsNotRestored} receipt photo(s) could not be re-attached because the image file is no longer on the server.`
      : '')
  );
}

/** How long clearing the caches may take before the page reloads anyway. */
const CLEAR_CACHE_TIMEOUT_MS = 3000;

/** Drops the cached data from before the restore, in memory and then on disk. */
async function clearQueryCaches(): Promise<void> {
  try {
    // Memory first: the persister saves on every cache change, so a later save can only hold the
    // emptied cache, and saves already started finish before the clear below.
    getQueryClient().clear();
    await clearPersistedCache();
  } catch (error) {
    console.error('Failed to clear cached data after a restore:', error);
  }
}

/** Reloads so every page shows the restored data, after the toast has had a moment on screen. */
export function reloadAfterRestore(): void {
  setTimeout(async () => {
    await Promise.race([
      clearQueryCaches(),
      new Promise<void>((resolve) => setTimeout(resolve, CLEAR_CACHE_TIMEOUT_MS)),
    ]);
    window.location.reload();
  }, 2000);
}
