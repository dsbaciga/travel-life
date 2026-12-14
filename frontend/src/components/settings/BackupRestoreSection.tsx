import { useState } from "react";
import toast from "react-hot-toast";
import backupService from "../../services/backup.service";
import type { RestoreOptions } from "../../types/backup";
import {
  formatRestoreSuccess,
  getRestoreConfirmation,
  reloadAfterRestore,
} from "../../utils/backupRestore";
import type { ConfirmDialogProps } from "../ConfirmDialog";
import GoogleDriveBackupPanel from "../GoogleDriveBackupPanel";
import Icon from "../ui/Icon";
import Notice from "../ui/Notice";
import RestoreOptionsFields from "./RestoreOptionsFields";
import SettingsPanel from "./SettingsPanel";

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

    const confirmed = await confirm(getRestoreConfirmation(restoreOptions));

    if (!confirmed) return;

    setRestoreInProgress(true);
    try {
      const backupData = await backupService.readBackupFile(selectedBackupFile);
      const result = await backupService.restoreFromBackup(
        backupData,
        restoreOptions
      );

      if (result.success) {
        toast.success(formatRestoreSuccess(result.stats));
        setSelectedBackupFile(null);
        reloadAfterRestore();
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
    <div className="space-y-4">
      {/* Create Backup */}
      <SettingsPanel title="Create backup">
        <p className="mb-4 text-sm text-slate dark:text-dusk-400">
          Download a complete backup of all your travel data including trips,
          photos, places, activities, journal entries, and more. The backup
          is saved as a JSON file that you can store safely.
        </p>
        <Notice tone="info" title="What's included in the backup:" className="mb-4">
          <ul className="mt-1 list-inside list-disc space-y-1">
            <li>All trips with full details</li>
            <li>Places, activities, transport, and stays</li>
            <li>Photo metadata (not actual photo files)</li>
            <li>Journal entries and albums</li>
            <li>Tags, companions, and custom categories</li>
            <li>User settings and preferences</li>
          </ul>
        </Notice>
        <button
          type="button"
          onClick={handleCreateBackup}
          disabled={backupInProgress}
          className="btn btn-primary btn-sm"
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
      </SettingsPanel>

      {/* Google Drive */}
      <GoogleDriveBackupPanel confirm={confirm} />

      {/* Restore from backup */}
      <SettingsPanel
        title="Restore from backup"
        description="Upload a backup file to restore your data. You can choose to replace all existing data or merge the backup with your current data."
      >
        {/* Warning */}
        <Notice tone="warning" title="Important warning" className="mb-4">
          <p>
            If you choose "Clear existing data", ALL your current data will be
            permanently deleted and replaced with the backup. This action cannot
            be undone. Make sure you have a recent backup before proceeding.
          </p>
        </Notice>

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
            className="block w-full text-sm text-charcoal dark:text-warm-gray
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
        <div className="mb-4">
          <RestoreOptionsFields value={restoreOptions} onChange={setRestoreOptions} />
        </div>

        {/* Restore Button */}
        <button
          type="button"
          onClick={handleRestoreBackup}
          disabled={!selectedBackupFile || restoreInProgress}
          className="btn btn-danger btn-sm"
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
      </SettingsPanel>

      {/* Backup Tips */}
      <SettingsPanel title="Backup best practices">
        <ul className="list-inside list-disc space-y-2 text-sm text-slate dark:text-dusk-400">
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
          <li>
            Keep a copy of your server's JWT_SECRET setting. Google Drive backups only
            restore on a rebuilt server that uses the same one
          </li>
        </ul>
      </SettingsPanel>
    </div>
  );
}
