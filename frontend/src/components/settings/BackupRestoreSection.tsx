import { useState } from "react";
import toast from "react-hot-toast";
import backupService from "../../services/backup.service";
import type { RestoreOptions } from "../../types/backup";
import type { ConfirmDialogProps } from "../ConfirmDialog";
import Icon from "../ui/Icon";

interface ApiError {
  response?: { data?: { message?: string } };
  message?: string;
}

function isApiError(err: unknown): err is ApiError {
  return (
    err !== null &&
    typeof err === "object" &&
    ("response" in err || "message" in err)
  );
}

function getApiErrorMessage(err: unknown): string | undefined {
  if (!isApiError(err)) return undefined;
  return err.response?.data?.message ?? err.message;
}

type ConfirmOptions = Omit<
  ConfirmDialogProps,
  "isOpen" | "onClose" | "onConfirm" | "isLoading"
>;

interface BackupRestoreSectionProps {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

export default function BackupRestoreSection({
  confirm,
}: BackupRestoreSectionProps) {
  const [backupInProgress, setBackupInProgress] = useState(false);
  const [restoreInProgress, setRestoreInProgress] = useState(false);
  const [selectedBackupFile, setSelectedBackupFile] = useState<File | null>(
    null
  );
  const [restoreOptions, setRestoreOptions] = useState<RestoreOptions>({
    clearExistingData: true,
    importPhotos: true,
  });

  const handleCreateBackup = async () => {
    setBackupInProgress(true);
    try {
      const backupData = await backupService.createBackup();
      backupService.downloadBackupFile(backupData);
      toast.success("Backup created and downloaded");
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err) || "Couldn't create backup. Try again.");
    } finally {
      setBackupInProgress(false);
    }
  };

  const handleBackupFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.name.endsWith(".json")) {
        toast.error("Select a valid JSON backup file");
        return;
      }
      setSelectedBackupFile(file);
    }
  };

  const handleRestoreBackup = async () => {
    if (!selectedBackupFile) {
      toast.error("Select a backup file first");
      return;
    }

    const confirmed = await confirm({
      title: "Restore from backup",
      message: restoreOptions.clearExistingData
        ? "All your existing data is deleted and replaced with the backup. You can't undo this."
        : "The backup is merged with your existing data.",
      confirmLabel: "Restore",
      variant: "danger",
    });

    if (!confirmed) return;

    setRestoreInProgress(true);
    try {
      const backupData = await backupService.readBackupFile(selectedBackupFile);
      const result = await backupService.restoreFromBackup(
        backupData,
        restoreOptions
      );

      if (result.success) {
        toast.success(
          `Restore completed! Imported ${result.stats.tripsImported} trips, ` +
            `${result.stats.locationsImported} places, ${result.stats.photosImported} photos, ` +
            `${result.stats.activitiesImported} activities, and more.` +
            (result.stats.receiptsNotRestored
              ? ` ${result.stats.receiptsNotRestored} receipt photo(s) could not be re-attached because the image file is no longer on the server.`
              : "")
        );
        setSelectedBackupFile(null);

        // Reload the page to refresh all data
        setTimeout(() => {
          window.location.reload();
        }, 2000);
      } else {
        toast.error(result.message || "Restore failed");
      }
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err) || "Couldn't restore from backup. Try again.");
    } finally {
      setRestoreInProgress(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Backup */}
      <div className="card">
        <h2 className="font-display text-xl font-semibold text-charcoal dark:text-warm-gray mb-4">
          Create backup
        </h2>
        <p className="text-sm text-slate dark:text-dusk-400 mb-4">
          Download a complete backup of all your travel data including trips,
          photos, places, activities, journal entries, and more. The backup
          is saved as a JSON file that you can store safely.
        </p>
        <div className="bg-primary-50 dark:bg-gold/10 border border-primary-200 dark:border-gold/25 rounded-lg p-4 mb-4">
          <h3 className="text-sm font-semibold text-primary-900 dark:text-accent-100 mb-2">
            What's included in the backup:
          </h3>
          <ul className="text-sm text-primary-800 dark:text-accent-200 space-y-1 list-disc list-inside">
            <li>All trips with full details</li>
            <li>Places, activities, transport, and stays</li>
            <li>Photo metadata (not actual photo files)</li>
            <li>Journal entries and albums</li>
            <li>Tags, companions, and custom categories</li>
            <li>User settings and preferences</li>
          </ul>
        </div>
        <button
          type="button"
          onClick={handleCreateBackup}
          disabled={backupInProgress}
          className="btn btn-primary"
        >
          {backupInProgress ? (
            <>
              <Icon name="spinner" size={16} className="animate-spin -ml-1 mr-2 text-white align-text-bottom" />
              Creating backup…
            </>
          ) : (
            "Download backup"
          )}
        </button>
      </div>

      {/* Restore from backup */}
      <div className="card">
        <h2 className="font-display text-xl font-semibold text-charcoal dark:text-warm-gray mb-4">
          Restore from backup
        </h2>
        <p className="text-sm text-slate dark:text-dusk-400 mb-4">
          Upload a backup file to restore your data. You can choose to replace
          all existing data or merge the backup with your current data.
        </p>

        {/* Warning */}
        <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4 mb-4">
          <h3 className="text-sm font-semibold text-yellow-900 dark:text-yellow-100 mb-2">
            <Icon name="alert" size={16} className="align-text-bottom" /> Important warning
          </h3>
          <p className="text-sm text-yellow-800 dark:text-yellow-200">
            If you choose "Clear existing data", ALL your current data will be
            permanently deleted and replaced with the backup. This action cannot
            be undone. Make sure you have a recent backup before proceeding.
          </p>
        </div>

        {/* File Selection */}
        <div className="mb-4">
          <label
            htmlFor="backup-file-input"
            className="label"
          >
            Select backup file
          </label>
          <input
            id="backup-file-input"
            type="file"
            accept=".json"
            onChange={handleBackupFileSelect}
            className="block w-full text-sm text-charcoal dark:text-dusk-100
              file:mr-4 file:py-2 file:px-4
              file:rounded-lg file:border-0
              file:text-sm file:font-semibold
              file:bg-primary-50 file:text-primary-800
              hover:file:bg-primary-100
              dark:file:bg-gold/15 dark:file:text-gold
              dark:hover:file:bg-gold/25"
          />
          {selectedBackupFile && (
            <p className="mt-2 text-sm text-slate dark:text-dusk-400">
              Selected: {selectedBackupFile.name}
            </p>
          )}
        </div>

        {/* Restore Options */}
        <div className="space-y-3 mb-4">
          <label className="flex items-center">
            <input
              type="checkbox"
              checked={restoreOptions.clearExistingData}
              onChange={(e) =>
                setRestoreOptions({
                  ...restoreOptions,
                  clearExistingData: e.target.checked,
                })
              }
              className="rounded border-warm-gray text-primary-600 focus:ring-primary-500 dark:focus:ring-gold
                dark:border-dusk-600 dark:bg-dusk-700 "
            />
            <span className="ml-2 text-sm text-charcoal dark:text-dusk-300">
              Clear existing data (recommended)
            </span>
          </label>
          <label className="flex items-center">
            <input
              type="checkbox"
              checked={restoreOptions.importPhotos}
              onChange={(e) =>
                setRestoreOptions({
                  ...restoreOptions,
                  importPhotos: e.target.checked,
                })
              }
              className="rounded border-warm-gray text-primary-600 focus:ring-primary-500 dark:focus:ring-gold
                dark:border-dusk-600 dark:bg-dusk-700 "
            />
            <span className="ml-2 text-sm text-charcoal dark:text-dusk-300">
              Import photo metadata
            </span>
          </label>
        </div>

        {/* Restore Button */}
        <button
          type="button"
          onClick={handleRestoreBackup}
          disabled={!selectedBackupFile || restoreInProgress}
          className="btn btn-danger"
        >
          {restoreInProgress ? (
            <>
              <Icon name="spinner" size={16} className="animate-spin -ml-1 mr-2 text-white align-text-bottom" />
              Restoring…
            </>
          ) : (
            "Restore from backup"
          )}
        </button>
      </div>

      {/* Backup Tips */}
      <div className="card">
        <h2 className="font-display text-xl font-semibold text-charcoal dark:text-warm-gray mb-4">
          Backup best practices
        </h2>
        <ul className="text-sm text-slate dark:text-dusk-400 space-y-2 list-disc list-inside">
          <li>
            Create regular backups, especially before making major changes
          </li>
          <li>
            Store backup files somewhere safe (cloud storage, external
            drive)
          </li>
          <li>
            Keep multiple backup versions in case you need to restore to an
            earlier state
          </li>
          <li>
            Test your backups by restoring to a test account if possible
          </li>
          <li>
            Photo files are not included in backups - back them up separately
          </li>
          <li>Immich photo references are preserved in backups</li>
        </ul>
      </div>
    </div>
  );
}
