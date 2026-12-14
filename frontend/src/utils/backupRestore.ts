import type { RestoreOptions, RestoreStats } from '../types/backup';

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

/** Reloads so every page shows the restored data, after the toast has had a moment on screen. */
export function reloadAfterRestore(): void {
  setTimeout(() => {
    window.location.reload();
  }, 2000);
}
