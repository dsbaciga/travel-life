import { useState, useEffect, useCallback } from 'react';
import Icon from '../ui/Icon';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { OFFLINE_SYNC_UPDATE_EVENT, notifyOfflineSyncUpdate } from '../../hooks/useOfflineReady';
import { offlineDownloadService, type OfflineDownloadStatus, type DownloadSizeEstimate } from '../../services/offlineDownload.service';
import OfflineDownloadModal from './OfflineDownloadModal';

export interface OfflineDownloadButtonProps {
  /** Trip ID to download */
  tripId: number;
  /** Trip title for display */
  tripTitle?: string;
  /** Whether to show as compact button */
  compact?: boolean;
  /** Custom class name */
  className?: string;
  /** Callback when download completes */
  onDownloadComplete?: () => void;
  /** Callback when offline data is removed */
  onRemove?: () => void;
}

/**
 * Button to trigger offline download for a trip.
 *
 * Shows estimated download size and opens a modal with download options.
 * Displays current offline status (not downloaded, downloading, downloaded, outdated).
 */
export default function OfflineDownloadButton({
  tripId,
  tripTitle,
  compact = false,
  className = '',
  onDownloadComplete,
  onRemove,
}: OfflineDownloadButtonProps) {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [status, setStatus] = useState<OfflineDownloadStatus>('not-downloaded');
  const [sizeEstimate, setSizeEstimate] = useState<DownloadSizeEstimate | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load initial status and, when rendering the full card, size estimate
  const loadStatus = useCallback(async () => {
    try {
      setIsLoading(true);
      if (compact) {
        const currentStatus = await offlineDownloadService.getOfflineStatus(tripId);
        setStatus(currentStatus);
      } else {
        const [currentStatus, estimate] = await Promise.all([
          offlineDownloadService.getOfflineStatus(tripId),
          offlineDownloadService.estimateDownloadSize(tripId),
        ]);
        setStatus(currentStatus);
        setSizeEstimate(estimate);
      }
      setError(null);
    } catch (err) {
      console.error('Failed to load offline status:', err);
      setError("Couldn't check status. Try again.");
    } finally {
      setIsLoading(false);
    }
  }, [tripId, compact]);

  useEffect(() => {
    void loadStatus();

    const handleSyncUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ tripId?: string }>).detail;
      if (!detail?.tripId || detail.tripId === String(tripId)) {
        void loadStatus();
      }
    };

    window.addEventListener(OFFLINE_SYNC_UPDATE_EVENT, handleSyncUpdate);
    return () => {
      window.removeEventListener(OFFLINE_SYNC_UPDATE_EVENT, handleSyncUpdate);
    };
  }, [tripId, loadStatus]);

  // Handle opening the download modal
  const handleDownloadClick = useCallback(() => {
    setIsModalOpen(true);
  }, []);

  // Handle download completion
  const handleDownloadComplete = useCallback(() => {
    setIsModalOpen(false);
    setStatus('downloaded');
    notifyOfflineSyncUpdate(String(tripId));
    onDownloadComplete?.();
  }, [tripId, onDownloadComplete]);

  // Handle remove offline data
  const handleRemove = useCallback(async () => {
    const confirmed = await confirm({
      title: 'Remove offline copy',
      message: tripTitle
        ? `"${tripTitle}" is no longer saved on this device. Download it again to use it offline.`
        : 'This trip is no longer saved on this device. Download it again to use it offline.',
      confirmLabel: 'Remove offline copy',
      variant: 'warning',
    });
    if (!confirmed) return;

    try {
      setIsRemoving(true);
      await offlineDownloadService.removeOfflineTrip(tripId);
      setStatus('not-downloaded');
      notifyOfflineSyncUpdate(String(tripId));
      onRemove?.();
    } catch (err) {
      console.error('Failed to remove offline data:', err);
      setError("Couldn't remove. Try again.");
    } finally {
      setIsRemoving(false);
    }
  }, [tripId, tripTitle, onRemove, confirm]);

  // Handle refresh (re-download)
  const handleRefresh = useCallback(() => {
    setIsModalOpen(true);
  }, []);

  // Format bytes to human-readable string
  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  // Render compact button
  if (compact) {
    return (
      <>
        <ConfirmDialogComponent />
        <button
          type="button"
          onClick={status === 'downloaded' ? handleRemove : handleDownloadClick}
          disabled={isLoading || isRemoving || status === 'downloading'}
          className={`
            inline-flex items-center justify-center
            min-w-[44px] min-h-[44px] rounded-lg
            transition-all duration-200
            focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50
            disabled:opacity-50 disabled:cursor-not-allowed
            ${status === 'downloaded'
              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-200 dark:hover:bg-emerald-900/60'
              : status === 'outdated'
              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400 hover:bg-amber-200 dark:hover:bg-amber-900/60'
              : status === 'downloading'
              ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-gold'
              : 'bg-parchment dark:bg-navy-700 text-slate dark:text-warm-gray hover:bg-primary-100 dark:hover:bg-navy-600'
            }
            ${className}
          `}
          title={
            status === 'downloaded'
              ? 'Available offline - Click to remove'
              : status === 'outdated'
              ? 'Offline data outdated - Click to update'
              : status === 'downloading'
              ? 'Downloading…'
              : 'Download for offline'
          }
          aria-label={
            status === 'downloaded'
              ? 'Remove offline data'
              : status === 'outdated'
              ? 'Update offline data'
              : status === 'downloading'
              ? 'Downloading'
              : 'Download for offline'
          }
        >
          {isLoading || isRemoving ? (
            <Icon name="refresh" className="animate-spin" />
          ) : status === 'downloaded' ? (
            <Icon name="check" />
          ) : status === 'outdated' ? (
            <Icon name="refresh" />
          ) : status === 'downloading' ? (
            <Icon name="refresh" className="animate-spin" />
          ) : (
            <Icon name="download" />
          )}
        </button>

        {isModalOpen && (
          <OfflineDownloadModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            tripId={tripId}
            tripTitle={tripTitle}
            sizeEstimate={sizeEstimate}
            onComplete={handleDownloadComplete}
          />
        )}
      </>
    );
  }

  // Render full button
  return (
    <>
      <ConfirmDialogComponent />
      <div
        className={`
          rounded-xl p-4
          bg-white/80 dark:bg-navy-800/90
          border border-primary-100 dark:border-gold/20
          backdrop-blur-sm
          ${className}
        `}
      >
        <div className="flex items-start justify-between gap-4">
          {/* Status info */}
          <div className="flex items-start gap-3">
            {/* Status icon */}
            <div
              className={`
                flex items-center justify-center w-10 h-10 rounded-full
                ${status === 'downloaded' ? 'bg-emerald-100 dark:bg-emerald-900/40' : ''}
                ${status === 'outdated' ? 'bg-amber-100 dark:bg-amber-900/40' : ''}
                ${status === 'downloading' ? 'bg-primary-100 dark:bg-primary-900/40' : ''}
                ${status === 'not-downloaded' ? 'bg-parchment dark:bg-navy-700' : ''}
              `}
            >
              {isLoading ? (
                <Icon name="refresh" className="text-slate dark:text-warm-gray animate-spin" />
              ) : status === 'downloaded' ? (
                <Icon name="cloudDone" className="text-emerald-600 dark:text-emerald-400" />
              ) : status === 'outdated' ? (
                <Icon name="error" className="text-amber-600 dark:text-amber-400" />
              ) : status === 'downloading' ? (
                <Icon name="refresh" className="text-primary-600 dark:text-gold animate-spin" />
              ) : (
                <Icon name="cloud" className="text-slate dark:text-warm-gray" />
              )}
            </div>

            {/* Status text */}
            <div className="flex flex-col">
              <span className="text-sm font-semibold text-charcoal dark:text-warm-gray">
                {isLoading
                  ? 'Checking status…'
                  : status === 'downloaded'
                  ? 'Available offline'
                  : status === 'outdated'
                  ? 'Offline data outdated'
                  : status === 'downloading'
                  ? 'Downloading…'
                  : 'Download for offline'}
              </span>

              {/* Size estimate */}
              {!isLoading && sizeEstimate && status !== 'downloaded' && (
                <span className="text-xs text-slate dark:text-dusk-400 mt-0.5">
                  Est. {formatBytes(sizeEstimate.totalSize)} ({sizeEstimate.photoCount} photos)
                </span>
              )}

              {/* Downloaded status details */}
              {status === 'downloaded' && (
                <span className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5">
                  Trip accessible without internet
                </span>
              )}

              {/* Outdated warning */}
              {status === 'outdated' && (
                <span className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
                  Data may be out of sync. Consider updating.
                </span>
              )}

              {/* Error message */}
              {error && (
                <span className="text-xs text-red-600 dark:text-red-400 mt-0.5">
                  {error}
                </span>
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            {status === 'not-downloaded' && (
              <button
                type="button"
                onClick={handleDownloadClick}
                disabled={isLoading}
                className="
                  inline-flex items-center gap-1.5 px-3 py-1.5
                  text-sm font-medium rounded-lg
                  bg-primary-600 dark:bg-gold
                  text-white dark:text-navy-900
                  hover:bg-primary-700 dark:hover:bg-amber-400
                  disabled:opacity-50 disabled:cursor-not-allowed
                  transition-colors duration-200
                  focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50
                  min-w-[44px] min-h-[44px]
                "
              >
                <Icon name="download" size={16} />
                Download
              </button>
            )}

            {status === 'downloaded' && (
              <>
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={isRemoving}
                  className="
                    inline-flex items-center gap-1.5 px-3 py-1.5
                    text-sm font-medium rounded-lg
                    bg-primary-100 dark:bg-navy-700
                    text-primary-700 dark:text-gold
                    hover:bg-primary-200 dark:hover:bg-navy-600
                    disabled:opacity-50 disabled:cursor-not-allowed
                    transition-colors duration-200
                    focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50
                    min-w-[44px] min-h-[44px]
                  "
                  title="Update offline data"
                  aria-label="Update offline data"
                >
                  <Icon name="refresh" size={16} />
                </button>
                <button
                  type="button"
                  onClick={handleRemove}
                  disabled={isRemoving}
                  className="
                    inline-flex items-center gap-1.5 px-3 py-1.5
                    text-sm font-medium rounded-lg
                    bg-red-100 dark:bg-red-900/30
                    text-red-700 dark:text-red-300
                    hover:bg-red-200 dark:hover:bg-red-900/50
                    disabled:opacity-50 disabled:cursor-not-allowed
                    transition-colors duration-200
                    focus-visible:ring-2 focus-visible:ring-red-500/50
                    min-w-[44px] min-h-[44px]
                  "
                  title="Remove offline data"
                  aria-label="Remove offline data"
                >
                  {isRemoving ? (
                    <Icon name="refresh" size={16} className="animate-spin" />
                  ) : (
                    <Icon name="delete" size={16} />
                  )}
                </button>
              </>
            )}

            {status === 'outdated' && (
              <>
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={isRemoving}
                  className="
                    inline-flex items-center gap-1.5 px-3 py-1.5
                    text-sm font-medium rounded-lg
                    bg-amber-700 dark:bg-amber-700
                    text-white
                    hover:bg-amber-800 dark:hover:bg-amber-600
                    disabled:opacity-50 disabled:cursor-not-allowed
                    transition-colors duration-200
                    focus-visible:ring-2 focus-visible:ring-amber-500/50
                    min-w-[44px] min-h-[44px]
                  "
                >
                  <Icon name="refresh" size={16} />
                  Update
                </button>
                <button
                  type="button"
                  onClick={handleRemove}
                  disabled={isRemoving}
                  className="
                    p-2 rounded-lg
                    text-slate dark:text-dusk-400
                    hover:bg-parchment dark:hover:bg-navy-700
                    disabled:opacity-50 disabled:cursor-not-allowed
                    transition-colors duration-200
                    focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50
                    min-w-[44px] min-h-[44px]
                    flex items-center justify-center
                  "
                  title="Remove offline data"
                  aria-label="Remove offline data"
                >
                  {isRemoving ? (
                    <Icon name="refresh" size={16} className="animate-spin" />
                  ) : (
                    <Icon name="delete" size={16} />
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {isModalOpen && (
        <OfflineDownloadModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          tripId={tripId}
          tripTitle={tripTitle}
          sizeEstimate={sizeEstimate}
          onComplete={handleDownloadComplete}
        />
      )}
    </>
  );
}
