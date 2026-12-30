import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import type { Activity } from '../../types/activity';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';
import type { FoodLogEntry } from '../../types/foodLog';
import type { CustomItem } from '../../types/customItem';
import type { TripPhase } from '../../hooks/useTripPhase';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import type { ConfirmDialogProps } from '../ConfirmDialog';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import lodgingService from '../../services/lodging.service';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import customItemService from '../../services/customItem.service';
import journalEntryService from '../../services/journalEntry.service';
import { invalidateTripItems } from '../../lib/invalidateTripItems';
import { QUERY_KEY_ROOTS } from '../../lib/queryKeys';
import { planBulkMove } from '../../utils/chronicleBulkMove';
import { formatDateOnly } from '../../utils/timezone';
import { getApiErrorMessage } from '../../lib/errors';

type ConfirmOptions = Omit<
  ConfirmDialogProps,
  'isOpen' | 'onClose' | 'onConfirm' | 'isLoading'
>;

interface UseChronicleBulkSelectOptions {
  tripId: number;
  phase: TripPhase;
  selectedDay: string;
  daysSignature: string;
  dayBlocks: ChronicleBlock[];
  activities: Activity[];
  transportation: Transportation[];
  lodging: Lodging[];
  foodLogs: FoodLogEntry[];
  customItems: CustomItem[];
  resolveEntityTz: (tz: string | null | undefined) => string;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  focusStreamHeading: () => void;
}

export function useChronicleBulkSelect({
  tripId,
  phase,
  selectedDay,
  daysSignature,
  dayBlocks,
  activities,
  transportation,
  lodging,
  foodLogs,
  customItems,
  resolveEntityTz,
  confirm,
  focusStreamHeading,
}: UseChronicleBulkSelectOptions) {
  const queryClient = useQueryClient();

  const [selectMode, setSelectMode] = useState(false);
  const [selectedBulkKeys, setSelectedBulkKeys] = useState<Set<string>>(new Set());
  const [bulkMoveDay, setBulkMoveDay] = useState<string>('');
  const [isBulkBusy, setIsBulkBusy] = useState(false);

  // Depend on the day keys' content, not the array identity: a background
  // refetch rebuilds `days` and must not wipe an in-progress bulk selection.
  useEffect(() => {
    setSelectedBulkKeys(new Set());
    setBulkMoveDay(daysSignature.split(',').find((d) => d && d !== selectedDay) ?? selectedDay);
  }, [selectedDay, tripId, daysSignature]);

  useEffect(() => {
    if (phase !== 'plan') {
      setSelectMode(false);
      setSelectedBulkKeys(new Set());
    }
  }, [phase]);

  const bulkTargets = useMemo(
    () => dayBlocks.filter((b) => selectedBulkKeys.has(b.key)),
    [dayBlocks, selectedBulkKeys]
  );

  const toggleBulkKey = useCallback((key: string) => {
    setSelectedBulkKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedBulkKeys(new Set());
  }, []);

  const toggleSelectMode = useCallback(() => {
    setSelectMode((v) => !v);
    setSelectedBulkKeys(new Set());
  }, []);

  // Bulk reschedule selected blocks of this day to another day. Acts on every
  // selected block, including ones a lens change has hidden from the stream.
  const handleBulkMove = async () => {
    if (!bulkMoveDay || bulkTargets.length === 0 || isBulkBusy) return;
    if (bulkMoveDay === selectedDay) {
      toast.error('Pick a different day to move these to');
      return;
    }
    const { patches, skipped } = planBulkMove(
      bulkTargets,
      { activities, transportation, lodging, foodLogs, customItems },
      selectedDay,
      bulkMoveDay,
      resolveEntityTz
    );
    if (patches.length === 0) {
      toast.error(
        skipped.length > 0
          ? `${skipped.length === 1 ? 'That meal has' : 'Those meals have'} no day set, so ${skipped.length === 1 ? 'it' : 'they'} can't move. Open ${skipped.length === 1 ? 'it' : 'each'} and pick a day.`
          : 'Nothing to move'
      );
      return;
    }

    setIsBulkBusy(true);
    let moved = 0;
    try {
      for (const patch of patches) {
        if (patch.kind === 'activity') await activityService.updateActivity(patch.id, patch.data);
        else if (patch.kind === 'transportation') await transportationService.updateTransportation(patch.id, patch.data);
        else if (patch.kind === 'lodging') await lodgingService.updateLodging(patch.id, patch.data);
        else if (patch.kind === 'custom') await customItemService.updateCustomItem(patch.id, patch.data);
        else if (patch.kind === 'journal') await journalEntryService.updateJournalEntry(patch.id, patch.data);
        else if (patch.kind === 'food') await foodLogService.updateEntry(tripId, patch.id, patch.data);
        else await expenseService.updateExpense(tripId, patch.id, patch.data);
        moved += 1;
      }
      const skippedNote =
        skipped.length > 0
          ? ` ${skipped.length} meal${skipped.length === 1 ? ' has' : 's have'} no day set, so ${skipped.length === 1 ? 'it' : 'they'} stayed put.`
          : '';
      toast.success(
        `Moved ${moved} item${moved === 1 ? '' : 's'} to ${formatDateOnly(bulkMoveDay)}.${skippedNote}`
      );
      setSelectedBulkKeys(new Set());
      setSelectMode(false);
      focusStreamHeading();
    } catch (err) {
      toast.error(
        getApiErrorMessage(
          err,
          moved > 0
            ? `Moved ${moved} of ${patches.length} items, then it stopped. Check the day and move the rest again.`
            : "Couldn't move the selected items. Try again."
        )
      );
    } finally {
      await invalidateTripItems(queryClient, tripId);
      setIsBulkBusy(false);
    }
  };

  // Bulk delete selected stream blocks
  const handleBulkDelete = async () => {
    if (bulkTargets.length === 0 || isBulkBusy) return;
    const targets = bulkTargets;
    const count = targets.length;
    const confirmed = await confirm({
      title: `Delete ${count} item${count === 1 ? '' : 's'}?`,
      message: `${count === 1 ? 'This item is' : 'These items are'} removed from the trip. You can't undo this.`,
      confirmLabel: `Delete ${count} item${count === 1 ? '' : 's'}`,
      variant: 'danger',
    });
    if (!confirmed) return;

    setIsBulkBusy(true);
    try {
      for (const b of targets) {
        if (b.entityType === 'activity') await activityService.deleteActivity(b.entityId);
        else if (b.entityType === 'transportation') await transportationService.deleteTransportation(b.entityId);
        else if (b.entityType === 'lodging') await lodgingService.deleteLodging(b.entityId);
        else if (b.entityType === 'food') await foodLogService.deleteEntry(tripId, b.entityId);
        else if (b.entityType === 'journal') await journalEntryService.deleteJournalEntry(b.entityId);
        else if (b.entityType === 'expense') await expenseService.deleteExpense(tripId, b.entityId);
        else if (b.entityType === 'custom') await customItemService.deleteCustomItem(b.entityId);
      }
      await Promise.all([
        invalidateTripItems(queryClient, tripId),
        // Meals are listed per trip by invalidateTripItems; this also refreshes the all-trips food log.
        queryClient.invalidateQueries({ queryKey: [QUERY_KEY_ROOTS.foodLog] }),
      ]);
      toast.success(`Deleted ${targets.length} item${targets.length === 1 ? '' : 's'}`);
      setSelectedBulkKeys(new Set());
      setSelectMode(false);
      focusStreamHeading();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't delete the selected items. Try again."));
    } finally {
      setIsBulkBusy(false);
    }
  };

  return {
    selectMode,
    selectedBulkKeys,
    bulkMoveDay,
    setBulkMoveDay,
    isBulkBusy,
    bulkTargets,
    toggleBulkKey,
    exitSelectMode,
    toggleSelectMode,
    handleBulkMove,
    handleBulkDelete,
  };
}
