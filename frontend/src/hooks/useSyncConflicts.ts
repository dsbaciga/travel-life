import { useState, useEffect, useCallback } from 'react';
import syncManager, { type StoredConflict } from '../services/syncManager';
import { isIndexedDBSupported } from '../lib/offlineDb';
import {
  OFFLINE_SYNC_UPDATE_EVENT,
  notifyOfflineSyncUpdate,
} from './useOfflineReady';
import type {
  ConflictResolution as StoredConflictResolution,
  SyncEntityType,
} from '../types/offline.types';
import type {
  SyncConflict,
  SyncConflictEntityType,
  ConflictResolution,
  ConflictResolutionResult,
} from '../types/sync.types';

/**
 * Map the sync pipeline's entity types onto the display types the conflict UI
 * knows how to label and icon.
 */
const ENTITY_TYPE_MAP: Partial<Record<SyncEntityType, SyncConflictEntityType>> = {
  trip: 'TRIP',
  location: 'LOCATION',
  activity: 'ACTIVITY',
  transportation: 'TRANSPORTATION',
  lodging: 'LODGING',
  journal: 'JOURNAL',
  checklistItem: 'CHECKLIST_ITEM',
};

/**
 * Display-only fallback for entity types the conflict UI has no label for
 * (tags, companions, photos, ...). Conflicts are only ever raised for
 * update/delete of the mapped types today; the fallback exists so an
 * unmapped type is still shown and resolvable rather than hidden.
 */
const FALLBACK_ENTITY_TYPE: SyncConflictEntityType = 'ACTIVITY';

/**
 * The UI speaks 'keep-local'/'keep-server'; the sync pipeline speaks
 * 'local'/'server'.
 */
const RESOLUTION_MAP: Record<ConflictResolution, StoredConflictResolution> = {
  'keep-local': 'local',
  'keep-server': 'server',
  merge: 'merge',
};

/**
 * Adapt a conflict stored in IndexedDB into the shape the conflict UI renders.
 * Returns null for records without a key (which cannot be resolved).
 */
function toDisplayConflict(conflict: StoredConflict): SyncConflict | null {
  if (typeof conflict.id !== 'number') return null;

  return {
    id: conflict.id,
    entityType: ENTITY_TYPE_MAP[conflict.entityType] ?? FALLBACK_ENTITY_TYPE,
    entityId: conflict.entityId,
    localData: (conflict.localData ?? {}) as Record<string, unknown>,
    serverData: (conflict.serverData ?? {}) as Record<string, unknown>,
    localTimestamp: conflict.localTimestamp,
    serverTimestamp: conflict.serverTimestamp,
    // The stored record has no separate detection timestamp; the local edit
    // time is the closest available approximation.
    conflictDetectedAt: conflict.localTimestamp,
  };
}

/**
 * Options for the useSyncConflicts hook
 */
export interface UseSyncConflictsOptions {
  /** Callback when a conflict is resolved successfully */
  onConflictResolved?: (result: ConflictResolutionResult) => void;
  /** Callback when all conflicts are resolved */
  onAllConflictsResolved?: () => void;
}

/**
 * Return type for useSyncConflicts hook
 */
export interface UseSyncConflictsReturn {
  /** List of current pending conflicts */
  conflicts: SyncConflict[];
  /** Number of unresolved conflicts */
  conflictCount: number;
  /** Whether there are any conflicts */
  hasConflicts: boolean;
  /** Whether a resolution is in progress */
  isResolving: boolean;
  /** Error message if resolution failed */
  error: string | null;
  /** Resolve a single conflict */
  resolveConflict: (
    conflictId: number,
    resolution: ConflictResolution,
    resolvedData?: Record<string, unknown>
  ) => Promise<void>;
  /** Resolve all conflicts with the same resolution */
  resolveAllConflicts: (resolution: 'keep-local' | 'keep-server') => Promise<void>;
  /** Refresh pending conflicts from IndexedDB */
  refresh: () => Promise<void>;
}

/**
 * Hook for managing sync conflicts in the PWA.
 *
 * Reads pending conflicts stored in IndexedDB by `syncManager` and resolves
 * them back through `syncManager.resolveConflict`.
 */
export function useSyncConflicts(
  options: UseSyncConflictsOptions = {}
): UseSyncConflictsReturn {
  const { onConflictResolved, onAllConflictsResolved } = options;

  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [isResolving, setIsResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    if (!isIndexedDBSupported()) {
      setConflicts([]);
      return;
    }

    try {
      const pending = await syncManager.getPendingConflicts();
      setConflicts(
        pending
          .map(toDisplayConflict)
          .filter((conflict): conflict is SyncConflict => conflict !== null)
      );
    } catch (err) {
      console.error('[useSyncConflicts] Failed to load sync conflicts:', err);
    }
  }, []);

  useEffect(() => {
    void refresh();

    const handleUpdate = () => {
      void refresh();
    };

    const unsubscribe = syncManager.onSyncComplete(handleUpdate);
    window.addEventListener(OFFLINE_SYNC_UPDATE_EVENT, handleUpdate);
    window.addEventListener('online', handleUpdate);

    return () => {
      unsubscribe();
      window.removeEventListener(OFFLINE_SYNC_UPDATE_EVENT, handleUpdate);
      window.removeEventListener('online', handleUpdate);
    };
  }, [refresh]);

  const resolveConflict = useCallback(
    async (
      conflictId: number,
      resolution: ConflictResolution,
      resolvedData?: Record<string, unknown>
    ): Promise<void> => {
      if (!isIndexedDBSupported()) {
        return;
      }

      setIsResolving(true);
      setError(null);

      try {
        const conflict = conflicts.find((c) => c.id === conflictId);
        const outcome = await syncManager.resolveConflict(
          conflictId,
          RESOLUTION_MAP[resolution],
          resolvedData
        );

        if (!outcome.success) {
          setError("Couldn't resolve conflict. Try again.");
          return;
        }

        const effectiveData =
          resolvedData ??
          (resolution === 'keep-local'
            ? conflict?.localData
            : conflict?.serverData) ??
          {};

        const result: ConflictResolutionResult = {
          conflictId,
          resolution,
          resolvedData: effectiveData,
          resolvedAt: Date.now(),
        };

        onConflictResolved?.(result);

        const remainingCount = conflicts.filter((c) => c.id !== conflictId).length;
        if (remainingCount === 0) {
          onAllConflictsResolved?.();
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Couldn't resolve conflict. Try again.";
        setError(message);
        console.error('[useSyncConflicts] Failed to resolve conflict:', err);
      } finally {
        setIsResolving(false);
        await refresh();
        notifyOfflineSyncUpdate();
      }
    },
    [conflicts, onConflictResolved, onAllConflictsResolved, refresh]
  );

  const resolveAllConflicts = useCallback(
    async (resolution: 'keep-local' | 'keep-server'): Promise<void> => {
      if (!isIndexedDBSupported() || conflicts.length === 0) {
        return;
      }

      setIsResolving(true);
      setError(null);

      try {
        let anyFailed = false;
        const now = Date.now();

        for (const conflict of conflicts) {
          try {
            const outcome = await syncManager.resolveConflict(
              conflict.id,
              RESOLUTION_MAP[resolution]
            );

            if (outcome.success) {
              onConflictResolved?.({
                conflictId: conflict.id,
                resolution,
                resolvedData:
                  resolution === 'keep-local'
                    ? conflict.localData
                    : conflict.serverData,
                resolvedAt: now,
              });
            } else {
              anyFailed = true;
            }
          } catch (err) {
            anyFailed = true;
            console.error(
              `[useSyncConflicts] Failed to resolve conflict ${conflict.id}:`,
              err
            );
          }
        }

        if (anyFailed) {
          setError("Couldn't resolve every conflict. Try again.");
        } else {
          onAllConflictsResolved?.();
        }
      } finally {
        setIsResolving(false);
        await refresh();
        notifyOfflineSyncUpdate();
      }
    },
    [conflicts, onConflictResolved, onAllConflictsResolved, refresh]
  );

  return {
    conflicts,
    conflictCount: conflicts.length,
    hasConflicts: conflicts.length > 0,
    isResolving,
    error,
    resolveConflict,
    resolveAllConflicts,
    refresh,
  };
}

export default useSyncConflicts;
