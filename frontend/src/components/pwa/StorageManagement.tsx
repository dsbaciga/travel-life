import { useState, useEffect, useCallback } from 'react';
import type { ReactNode } from 'react';
import storageManager, {
  type StorageBreakdown,
  type StorageUsage,
  type CachedTripInfo,
  type StorageCategory,
  type AutoCleanupSettings,
  formatBytes,
} from '../../services/storageManager.service';
import StorageUsageBar from './StorageUsageBar';
import ConfirmDialog from '../ConfirmDialog';
import LoadingSpinner from '../LoadingSpinner';
import Icon from '../ui/Icon';
import Switch from '../ui/Switch';
import SettingsPanel from '../settings/SettingsPanel';
import { debugLogger } from '../../utils/debugLogger';

/**
 * SVG Icons
 */
const Icons = {
  HardDrive: ({ className }: { className?: string }) => (
    <Icon name="storage" className={className} />
  ),
  Trash: ({ className }: { className?: string }) => (
    <Icon name="delete" className={className} />
  ),
  Database: ({ className }: { className?: string }) => (
    <Icon name="storage" className={className} />
  ),
  Image: ({ className }: { className?: string }) => (
    <Icon name="photo" className={className} />
  ),
  Map: ({ className }: { className?: string }) => (
    <Icon name="map" className={className} />
  ),
  Video: ({ className }: { className?: string }) => (
    <Icon name="video" className={className} />
  ),
  Folder: ({ className }: { className?: string }) => (
    <Icon name="folder" className={className} />
  ),
  Refresh: ({ className }: { className?: string }) => (
    <Icon name="refresh" className={className} />
  ),
  Shield: ({ className }: { className?: string }) => (
    <Icon name="shieldCheck" className={className} />
  ),
  Clock: ({ className }: { className?: string }) => (
    <Icon name="schedule" className={className} />
  ),
  ChevronRight: ({ className }: { className?: string }) => (
    <Icon name="chevronRight" className={className} />
  ),
  Warning: ({ className }: { className?: string }) => (
    <Icon name="alert" className={className} />
  ),
};

/**
 * Storage category configuration
 */
const CATEGORY_CONFIG: Record<
  StorageCategory,
  { label: string; icon: (props: { className?: string }) => ReactNode; clearLabel: string; description: string }
> = {
  trips: {
    label: 'Trips data',
    icon: Icons.Database,
    clearLabel: 'Clear trip data',
    description: 'Trip details, places, activities, stays, and other trip information',
  },
  photoThumbnails: {
    label: 'Photo thumbnails',
    icon: Icons.Image,
    clearLabel: 'Clear thumbnails',
    description: 'Cached thumbnail images for offline viewing',
  },
  photoFull: {
    label: 'Full photos',
    icon: Icons.Image,
    clearLabel: 'Clear full photos',
    description: 'Full-resolution photos saved for offline access',
  },
  mapTiles: {
    label: 'Map tiles',
    icon: Icons.Map,
    clearLabel: 'Clear map tiles',
    description: 'Cached map tiles for offline map viewing',
  },
  immichCache: {
    label: 'Immich cache',
    icon: Icons.Image,
    clearLabel: 'Clear Immich cache',
    description: 'Cached photos from your Immich server',
  },
  videoCache: {
    label: 'Video cache',
    icon: Icons.Video,
    clearLabel: 'Clear video cache',
    description: 'Cached videos for offline playback',
  },
  other: {
    label: 'Other data',
    icon: Icons.Folder,
    clearLabel: 'Clear other data',
    description: 'Sync queue, drafts, search index, and metadata',
  },
};

export interface StorageManagementProps {
  /** Custom class name */
  className?: string;
  /** Callback when storage is cleared */
  onStorageCleared?: () => void;
}

/**
 * StorageManagement provides a full storage management panel for the Settings page.
 *
 * Features:
 * - Storage breakdown chart/bars
 * - List of cached trips with sizes
 * - "Clear" buttons per category
 * - "Clear All Offline Data" button with confirmation
 * - Auto-cleanup settings (clear items older than X days)
 * - Request persistent storage button
 *
 * @example
 * ```tsx
 * <StorageManagement onStorageCleared={() => refetchData()} />
 * ```
 */
export default function StorageManagement({
  className = '',
  onStorageCleared,
}: StorageManagementProps) {
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [breakdown, setBreakdown] = useState<StorageBreakdown | null>(null);
  const [cachedTrips, setCachedTrips] = useState<CachedTripInfo[]>([]);
  const [autoCleanup, setAutoCleanup] = useState<AutoCleanupSettings>(() =>
    storageManager.getAutoCleanupSettings()
  );
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    variant: 'danger' | 'warning';
  } | null>(null);
  const [expandedSection, setExpandedSection] = useState<string | null>('breakdown');

  // Load storage data
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [usageData, breakdownData, tripsData] = await Promise.all([
        storageManager.getStorageUsage(),
        storageManager.getStorageBreakdown(),
        storageManager.getCachedTrips(),
      ]);

      setUsage(usageData);
      setBreakdown(breakdownData);
      setCachedTrips(tripsData);
    } catch (error) {
      console.error('Failed to load storage data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle clearing a category
  const handleClearCategory = async (category: StorageCategory) => {
    setClearing(category);
    try {
      await storageManager.clearCategory(category);
      await loadData();
      onStorageCleared?.();
    } catch (error) {
      console.error(`Failed to clear ${category}:`, error);
    } finally {
      setClearing(null);
    }
  };

  // Handle clearing all data
  const handleClearAll = async () => {
    setClearing('all');
    try {
      await storageManager.clearAllOfflineData();
      await loadData();
      onStorageCleared?.();
    } catch (error) {
      console.error('Failed to clear all data:', error);
    } finally {
      setClearing(null);
    }
  };

  // Handle clearing a specific trip
  const handleClearTrip = async (tripId: string) => {
    setClearing(tripId);
    try {
      await storageManager.clearTripData(tripId);
      await loadData();
      onStorageCleared?.();
    } catch (error) {
      console.error(`Failed to clear trip ${tripId}:`, error);
    } finally {
      setClearing(null);
    }
  };

  // Handle clearing old data
  const handleClearOldData = async () => {
    setClearing('old');
    try {
      const freedBytes = await storageManager.clearOldData(autoCleanup.maxAgeInDays);
      debugLogger.log(`Freed ${formatBytes(freedBytes)}`, { component: 'StorageManagement' });
      await loadData();
      onStorageCleared?.();
    } catch (error) {
      console.error('Failed to clear old data:', error);
    } finally {
      setClearing(null);
    }
  };

  // Handle requesting persistent storage
  const handleRequestPersistent = async () => {
    const result = await storageManager.requestPersistentStorage();
    if (result) {
      await loadData();
    }
  };

  // Handle auto-cleanup settings change
  const handleAutoCleanupChange = (settings: Partial<AutoCleanupSettings>) => {
    const updated = { ...autoCleanup, ...settings };
    setAutoCleanup(updated);
    storageManager.setAutoCleanupSettings(updated);
  };

  // Confirm dialog helpers
  const showConfirm = (
    title: string,
    message: string,
    onConfirm: () => void,
    variant: 'danger' | 'warning' = 'danger'
  ) => {
    setConfirmDialog({ isOpen: true, title, message, onConfirm, variant });
  };

  const closeConfirm = () => {
    setConfirmDialog(null);
  };

  // Toggle section expansion
  const toggleSection = (section: string) => {
    setExpandedSection(expandedSection === section ? null : section);
  };

  const sectionButtonClasses =
    'focus-ring flex w-full items-center justify-between gap-3 py-3 text-left';

  if (loading && !breakdown) {
    return (
      <SettingsPanel title="Storage management" className={className}>
        <LoadingSpinner label="Loading storage information…" className="py-6" />
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel
      title="Storage management"
      description="Manage data saved on this device for offline use."
      className={className}
      actions={
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="btn-ghost-sm"
          aria-label="Refresh storage data"
        >
          <Icons.Refresh className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      }
    >
      {/* Storage Usage Bar */}
      <StorageUsageBar showLegend barHeight="lg" />

      {/* Persistent Storage */}
      {usage && !usage.isPersisted && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-cream p-3 dark:border-amber-400/30 dark:bg-navy-900">
          <div className="flex items-start gap-2">
            <Icons.Shield className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-700 dark:text-amber-300" />
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-semibold text-charcoal dark:text-white">
                Enable persistent storage
              </h4>
              <p className="mt-1 text-sm text-charcoal dark:text-warm-gray">
                Your browser may automatically clear offline data when storage is low.
                Request persistent storage to prevent automatic deletion.
              </p>
              <button
                type="button"
                onClick={handleRequestPersistent}
                className="btn btn-secondary mt-3 btn-sm"
              >
                Request persistent storage
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-4 divide-y divide-gray-200 border-y border-gray-200 dark:divide-dusk-700 dark:border-dusk-700">
        {/* Storage Breakdown Section */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('breakdown')}
            aria-expanded={expandedSection === 'breakdown'}
            className={sectionButtonClasses}
          >
            <h4 className="text-sm font-semibold text-charcoal dark:text-white">
              Storage by category
            </h4>
            <Icons.ChevronRight
            className={`h-4 w-4 text-slate transition-transform duration-200 dark:text-dusk-400 ${
              expandedSection === 'breakdown' ? 'rotate-90' : ''
            }`}
          />
          </button>

          {expandedSection === 'breakdown' && breakdown && (
            <ul className="divide-y divide-gray-200 pb-2 dark:divide-dusk-700">
              {(Object.keys(CATEGORY_CONFIG) as StorageCategory[]).map((category) => {
                const config = CATEGORY_CONFIG[category];
                const CategoryIcon = config.icon;
                const size = breakdown[category];

                if (size === 0) return null;

                return (
                  <li key={category} className="flex items-center justify-between gap-3 py-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <CategoryIcon className="h-4 w-4 flex-shrink-0 text-slate dark:text-dusk-400" />
                      <div className="min-w-0">
                        <span className="text-sm font-medium text-charcoal dark:text-warm-gray">
                          {config.label}
                        </span>
                        <span className="ml-2 text-xs tabular-nums text-slate dark:text-dusk-400">
                          {formatBytes(size)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        showConfirm(
                          config.clearLabel,
                          `This will clear all ${config.label.toLowerCase()}. ${config.description}. You can't undo this.`,
                          () => handleClearCategory(category)
                        )
                      }
                      disabled={clearing !== null}
                      className="btn-link-danger-sm"
                    >
                      {clearing === category ? (
                        <LoadingSpinner.Inline />
                      ) : (
                        'Clear'
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Cached Trips Section */}
        {cachedTrips.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => toggleSection('trips')}
              aria-expanded={expandedSection === 'trips'}
              className={sectionButtonClasses}
            >
              <h4 className="text-sm font-semibold text-charcoal dark:text-white">
                Downloaded trips <span className="font-normal tabular-nums text-slate dark:text-dusk-400">({cachedTrips.length})</span>
              </h4>
              <Icons.ChevronRight
            className={`h-4 w-4 text-slate transition-transform duration-200 dark:text-dusk-400 ${
              expandedSection === 'trips' ? 'rotate-90' : ''
            }`}
          />
            </button>

            {expandedSection === 'trips' && (
              <ul className="divide-y divide-gray-200 pb-2 dark:divide-dusk-700">
                {cachedTrips.map((trip) => (
                  <li key={trip.tripId} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <span className="block truncate font-display text-base font-semibold text-charcoal dark:text-white">
                        {trip.tripTitle}
                      </span>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs tabular-nums text-slate dark:text-dusk-400">
                        <span>{formatBytes(trip.size)}</span>
                        {trip.photoCount > 0 && (
                          <span>{trip.photoCount} photos</span>
                        )}
                        <span>
                          Synced{' '}
                          {trip.lastSynced.toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        showConfirm(
                          'Remove trip data',
                          `This will remove all offline data for "${trip.tripTitle}". You can re-download it later.`,
                          () => handleClearTrip(trip.tripId),
                          'warning'
                        )
                      }
                      disabled={clearing !== null}
                      className="btn-link-danger-sm flex-shrink-0"
                      aria-label={`Remove ${trip.tripTitle} from offline storage`}
                    >
                      {clearing === trip.tripId ? (
                        <LoadingSpinner.Inline />
                      ) : (
                        <Icons.Trash className="h-4 w-4" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Auto-Cleanup Settings Section */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('autocleanup')}
            aria-expanded={expandedSection === 'autocleanup'}
            className={sectionButtonClasses}
          >
            <span className="flex items-center gap-2">
              <Icons.Clock className="h-4 w-4 text-slate dark:text-dusk-400" />
              <h4 className="text-sm font-semibold text-charcoal dark:text-white">
                Auto-cleanup settings
              </h4>
            </span>
            <Icons.ChevronRight
            className={`h-4 w-4 text-slate transition-transform duration-200 dark:text-dusk-400 ${
              expandedSection === 'autocleanup' ? 'rotate-90' : ''
            }`}
          />
          </button>

          {expandedSection === 'autocleanup' && (
            <div className="space-y-3 pb-4">
              <Switch
                checked={autoCleanup.enabled}
                onChange={(next) => handleAutoCleanupChange({ enabled: next })}
                label="Enable automatic cleanup"
              />

              {/* Max age setting */}
              <div>
                <label htmlFor="storage-max-age" className="label">
                  Clear data older than
                </label>
                <select
                  id="storage-max-age"
                  value={autoCleanup.maxAgeInDays}
                  onChange={(e) =>
                    handleAutoCleanupChange({
                      maxAgeInDays: parseInt(e.target.value, 10),
                    })
                  }
                  disabled={!autoCleanup.enabled}
                  className="input w-full max-w-xs"
                >
                  <option value={7}>7 days</option>
                  <option value={14}>14 days</option>
                  <option value={30}>30 days</option>
                  <option value={60}>60 days</option>
                  <option value={90}>90 days</option>
                </select>
              </div>

              {/* Manual cleanup button */}
              <button
                type="button"
                onClick={() =>
                  showConfirm(
                    'Clear old data',
                    `This will clear all cached data older than ${autoCleanup.maxAgeInDays} days. This includes thumbnails, map tiles, and Immich cache.`,
                    handleClearOldData,
                    'warning'
                  )
                }
                disabled={clearing !== null}
                className="btn btn-secondary btn-sm"
              >
                {clearing === 'old' ? (
                  <LoadingSpinner.Inline />
                ) : (
                  <>
                    <Icons.Clock className="h-4 w-4" />
                    Clear data older than {autoCleanup.maxAgeInDays} days
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Clear All Data */}
      <div className="mt-6 rounded-xl border border-red-200 bg-cream p-3 dark:border-red-400/30 dark:bg-navy-900">
        <div className="flex items-start gap-2">
          <Icons.Warning className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-700 dark:text-red-300" />
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-semibold text-charcoal dark:text-white">
              Clear all offline data
            </h4>
            <p className="mt-1 text-sm text-charcoal dark:text-warm-gray">
              This will remove all cached trips, photos, map tiles, and other offline data.
              You will need to re-download trips for offline access.
            </p>
            <button
              type="button"
              onClick={() =>
                showConfirm(
                  'Clear all offline data',
                  'This will permanently delete all offline data including cached trips, photos, map tiles, and sync queue. You will need to re-download trips for offline access. You can\'t undo this.',
                  handleClearAll
                )
              }
              disabled={clearing !== null}
              className="btn btn-danger mt-3 btn-sm"
            >
              {clearing === 'all' ? (
                <LoadingSpinner.Inline className="text-white" />
              ) : (
                <>
                  <Icons.Trash className="h-4 w-4" />
                  Clear all offline data
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Confirm Dialog */}
      {confirmDialog && (
        <ConfirmDialog
          isOpen={confirmDialog.isOpen}
          onClose={closeConfirm}
          onConfirm={() => {
            confirmDialog.onConfirm();
            closeConfirm();
          }}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel="Clear data"
          variant={confirmDialog.variant}
          isLoading={clearing !== null}
        />
      )}
    </SettingsPanel>
  );
}
