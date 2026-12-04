import { useEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon';
import OfflineIndicator from './OfflineIndicator';
import ConflictsList from './ConflictsList';
import StorageQuotaWarning from './StorageQuotaWarning';
import IOSStorageWarning from './IOSStorageWarning';
import IOSInstallPrompt from './IOSInstallPrompt';
import { useSyncConflicts } from '../../hooks/useSyncConflicts';
import { isTopModal, popModal, pushModal } from '../../utils/modalStack';

/**
 * Global PWA status layer.
 *
 * Mounts the pieces of the offline subsystem that must always be reachable:
 *
 * 1. `OfflineIndicator` — banner shown when offline or on a slow connection,
 *    with the real pending-change count from the IndexedDB sync queue.
 * 2. Storage quota & iOS cache-eviction warnings linking to `/settings?tab=offline`.
 * 3. `IOSInstallPrompt` — Safari "Add to Home Screen" instructions when relevant.
 * 4. Conflict-resolution path — floating indicator + `ConflictsList` panel backed
 *    by `useSyncConflicts` (IndexedDB `syncConflicts` store).
 *
 * The conflicts panel is a plain overlay integrated with `modalStack` rather
 * than the shared `Modal` so the `ConflictResolutionModal` it opens is not a
 * nested modal and closes on Escape before the panel itself.
 */
export default function PwaStatusLayer() {
  const {
    conflicts,
    isResolving,
    resolveConflict,
    resolveAllConflicts,
  } = useSyncConflicts();
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const modalIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPanelOpen) return;

    const modalId = pushModal();
    modalIdRef.current = modalId;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && modalIdRef.current !== null && isTopModal(modalIdRef.current)) {
        setIsPanelOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (modalIdRef.current !== null) {
        popModal(modalIdRef.current);
        modalIdRef.current = null;
      }
    };
  }, [isPanelOpen]);

  return (
    <>
      <OfflineIndicator position="top" />

      {/* Storage quota & iOS eviction warnings + conflict trigger */}
      <div className="fixed bottom-20 left-4 right-4 z-40 mx-auto flex max-w-lg flex-col items-end gap-3 pointer-events-none [&>*]:pointer-events-auto md:bottom-4">
        <div className="w-full space-y-3">
          <StorageQuotaWarning settingsPath="/settings?tab=offline" />
          <IOSStorageWarning storageManagementLink="/settings?tab=offline" />
        </div>

        {conflicts.length > 0 && (
          <ConflictsList.Indicator
            count={conflicts.length}
            onClick={() => setIsPanelOpen(true)}
          />
        )}
      </div>

      <IOSInstallPrompt />

      {isPanelOpen && (
        <div
          className="fixed inset-0 z-[90] overflow-y-auto p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Sync conflicts"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setIsPanelOpen(false)}
            aria-hidden="true"
          />

          <div className="relative mx-auto mt-16 w-full max-w-2xl">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setIsPanelOpen(false)}
                aria-label="Close sync conflicts"
                className="
                  flex h-11 w-11 items-center justify-center rounded-full
                  bg-white/90 text-charcoal shadow-lg
                  hover:bg-white
                  dark:bg-navy-800/90 dark:text-warm-gray dark:hover:bg-navy-700
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500
                "
              >
                <Icon name="close" />
              </button>
            </div>

            <ConflictsList
              conflicts={conflicts}
              onResolve={resolveConflict}
              onResolveAll={resolveAllConflicts}
              isResolving={isResolving}
            />
          </div>
        </div>
      )}
    </>
  );
}
