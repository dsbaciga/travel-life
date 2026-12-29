import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import type { Activity } from '../../types/activity';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';
import type { FoodLogEntry } from '../../types/foodLog';
import type { CustomItem } from '../../types/customItem';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import lodgingService from '../../services/lodging.service';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import customItemService from '../../services/customItem.service';
import journalEntryService from '../../services/journalEntry.service';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import { planBulkMove, planCheckOutMove, type BulkMovePatch } from '../../utils/chronicleBulkMove';
import { canUnschedule, planUnschedule } from '../../utils/chronicleSchedule';
import { buildRippleShiftPlan } from '../../utils/chronicleRippleShift';
import { invalidateTripItems } from '../../lib/invalidateTripItems';
import { getApiErrorMessage } from '../../lib/errors';
import { BOARD_TRIAGE_TARGET } from './ChronicleBoardView';
import type { ChronicleDragData } from './ChronicleDraggable';

interface UseChronicleDndParams {
  tripId: number;
  activities: Activity[];
  transportation: Transportation[];
  lodging: Lodging[];
  foodLogs: FoodLogEntry[];
  customItems: CustomItem[];
  days: string[];
  allDayBlocks: Map<string, ChronicleBlock[]>;
  unscheduledBlocks: ChronicleBlock[];
  resolveEntityTz: (entityTz: string | null | undefined) => string;
  getDayLabel: (day: string) => string;
  onScheduleOnDay: (block: ChronicleBlock, day: string) => Promise<void> | void;
}

/**
 * Encapsulates drag-and-drop state, sensors, exclusive move locking, unschedule-with-undo,
 * ripple-shift toast, and screen-reader drag announcements for TripChronicleView.
 */
export function useChronicleDnd({
  tripId,
  activities,
  transportation,
  lodging,
  foodLogs,
  customItems,
  days,
  allDayBlocks,
  unscheduledBlocks,
  resolveEntityTz,
  getDayLabel,
  onScheduleOnDay,
}: UseChronicleDndParams) {
  const queryClient = useQueryClient();
  const [activeDrag, setActiveDrag] = useState<ChronicleDragData | null>(null);
  const [moveBusy, setMoveBusy] = useState(false);

  const onScheduleOnDayRef = useRef(onScheduleOnDay);
  useEffect(() => {
    onScheduleOnDayRef.current = onScheduleOnDay;
  }, [onScheduleOnDay]);

  const dndSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const applyBulkMovePatches = useCallback(
    async (patches: readonly BulkMovePatch[]) => {
      for (const patch of patches) {
        if (patch.kind === 'activity') await activityService.updateActivity(patch.id, patch.data);
        else if (patch.kind === 'transportation') await transportationService.updateTransportation(patch.id, patch.data);
        else if (patch.kind === 'lodging') await lodgingService.updateLodging(patch.id, patch.data);
        else if (patch.kind === 'custom') await customItemService.updateCustomItem(patch.id, patch.data);
        else if (patch.kind === 'journal') await journalEntryService.updateJournalEntry(patch.id, patch.data);
        else if (patch.kind === 'food') await foodLogService.updateEntry(tripId, patch.id, patch.data);
        else await expenseService.updateExpense(tripId, patch.id, patch.data);
      }
      await invalidateTripItems(queryClient, tripId);
    },
    [queryClient, tripId]
  );

  // One save at a time: a second drop planned from data the first save has not refreshed yet would
  // overwrite it (an all-day item ends up at midnight). The ref refuses a drop at once; the state locks
  // the cards, and only after the drag that is ending has finished, so it cannot cut that drag short.
  const movePending = useRef(false);
  const runExclusiveMove = useCallback(async (work: () => Promise<void>, endingDrag = false) => {
    if (movePending.current) {
      toast.error('Still saving the last move. Try again in a moment.');
      return;
    }
    movePending.current = true;
    try {
      if (endingDrag) await Promise.resolve();
      setMoveBusy(true);
      await work();
      // Let the page take in the refreshed trip before the next drop plans from it.
      await new Promise((resolve) => setTimeout(resolve, 0));
    } finally {
      movePending.current = false;
      setMoveBusy(false);
    }
  }, []);

  const undoToasts = useRef(new Map<string, { toastId: string; seen: boolean }>());
  const handleUnscheduleDrop = useCallback(
    async (block: ChronicleBlock) => {
      if (!canUnschedule(block)) {
        toast.error("That kind of item can't go to No day yet. Open it to change its day.");
        return;
      }
      const plan = planUnschedule(block, { activities, transportation, customItems });
      if (!plan) {
        toast.error("Couldn't find that item. Reload the page and try again.");
        return;
      }
      try {
        await applyBulkMovePatches([plan.patch]);
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't move that item to No day yet. Try again."));
        return;
      }
      let undoing = false;
      const earlier = undoToasts.current.get(block.key);
      if (earlier) toast.dismiss(earlier.toastId);
      const toastId = toast.success(
        (t) => (
          <span className="flex flex-wrap items-center gap-2">
            <span>
              Moved <strong>{block.title}</strong> to No day yet.
            </span>
            <button
              type="button"
              className="font-semibold underline text-primary-700 dark:text-gold"
              onClick={() => {
                if (undoing) return;
                // Refused while another save runs, and then the toast stays so it can be clicked again.
                void runExclusiveMove(async () => {
                  undoing = true;
                  try {
                    await applyBulkMovePatches([plan.undo]);
                    undoToasts.current.delete(block.key);
                    toast.dismiss(t.id);
                    toast.success('Put back on its day.');
                  } catch (err) {
                    undoing = false;
                    toast.error(getApiErrorMessage(err, "Couldn't undo that move. Try again."));
                  }
                });
              }}
            >
              Undo
            </button>
          </span>
        ),
        { duration: 8000 }
      );
      undoToasts.current.set(block.key, { toastId, seen: false });
    },
    [activities, transportation, customItems, applyBulkMovePatches, runExclusiveMove]
  );

  // An Undo only stays while the item is still where the move left it: once it is moved, scheduled,
  // edited to a time or deleted, putting the old times back would overwrite that.
  useEffect(() => {
    undoToasts.current.forEach((entry, key) => {
      if (unscheduledBlocks.some((b) => b.key === key)) entry.seen = true;
      else if (entry.seen) {
        toast.dismiss(entry.toastId);
        undoToasts.current.delete(key);
      }
    });
  }, [unscheduledBlocks]);

  // What a screen reader hears while dragging: the item's title and the day's name, not dnd-kit's ids.
  const dragAnnouncements = useMemo<Announcements>(() => {
    const titleOf = (active: { data: { current?: unknown } }) =>
      (active.data.current as ChronicleDragData | undefined)?.block.title || 'Item';
    const dayOf = (active: { data: { current?: unknown } }, over: { data: { current?: unknown } } | null) => {
      const drag = active.data.current as ChronicleDragData | undefined;
      const day = (over?.data.current as { targetDay?: string } | undefined)?.targetDay;
      if (!drag || !day) return null;
      if (day === BOARD_TRIAGE_TARGET) {
        return drag.source !== 'triage' && canUnschedule(drag.block) ? 'No day yet' : null;
      }
      if (drag.source !== 'triage' && (!drag.fromDay || drag.fromDay === day)) return null;
      return getDayLabel(day);
    };
    return {
      onDragStart: ({ active }) => `Picked up ${titleOf(active)}.`,
      onDragOver: ({ active, over }) => {
        const day = dayOf(active, over);
        if (day) return `${titleOf(active)} is over ${day}.`;
        return over ? `${titleOf(active)} can't move there.` : `${titleOf(active)} is not over a day.`;
      },
      onDragEnd: ({ active, over }) => {
        const day = dayOf(active, over);
        return day ? `Dropped ${titleOf(active)} on ${day}.` : `Dropped ${titleOf(active)}. It was not moved.`;
      },
      onDragCancel: ({ active }) => `Cancelled. ${titleOf(active)} was not moved.`,
    };
  }, [getDayLabel]);

  const handleChronicleDragStart = useCallback((event: DragStartEvent) => {
    const data = event.active.data.current as ChronicleDragData | undefined;
    setActiveDrag(data ?? null);
  }, []);

  const handleChronicleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      setActiveDrag(null);
      const dragData = event.active.data.current as ChronicleDragData | undefined;
      const targetDay = event.over?.data.current?.targetDay as string | undefined;
      if (!dragData || !targetDay) return;

      await runExclusiveMove(async () => {
        if (dragData.source === 'triage') {
          if (targetDay === BOARD_TRIAGE_TARGET) return;
          await onScheduleOnDayRef.current(dragData.block, targetDay);
          return;
        }

        const { block, fromDay } = dragData;
        if (targetDay === BOARD_TRIAGE_TARGET) {
          await handleUnscheduleDrop(block);
          return;
        }
        if (!fromDay || fromDay === targetDay) return;

        const entities = { activities, transportation, lodging, foodLogs, customItems };
        let patches: BulkMovePatch[];
        if (block.entityType === 'lodging' && block.stayRole === 'check-out') {
          // A check-out card moves only the check-out; the check-in card moves the whole stay.
          const plan = planCheckOutMove(block.entityId, lodging, fromDay, targetDay, resolveEntityTz);
          if (!plan.ok && plan.reason === 'not-after-check-in') {
            toast.error('Check-out has to come after check-in. Drop it on a later day, or move the check-in first.');
            return;
          }
          patches = plan.ok ? [plan.patch] : [];
        } else {
          patches = planBulkMove([block], entities, fromDay, targetDay, resolveEntityTz).patches;
        }
        if (patches.length === 0) {
          toast.error("Couldn't move that item to another day.");
          return;
        }

        const ripplePlan = buildRippleShiftPlan({
          movedBlock: block,
          fromDay,
          toDay: targetDay,
          days,
          blocksByDay: allDayBlocks,
          entities,
          resolveEntityTz,
        });

        try {
          await applyBulkMovePatches(patches);
          if (ripplePlan) {
            const sign = ripplePlan.deltaDays > 0 ? `+${ripplePlan.deltaDays}` : `${ripplePlan.deltaDays}`;
            const dayWord = Math.abs(ripplePlan.deltaDays) === 1 ? 'day' : 'days';
            toast.success(
              (t) => (
                <span className="flex flex-wrap items-center gap-2">
                  <span>
                    Moved <strong>{block.title}</strong> ({sign} {dayWord}). Shift the next {ripplePlan.itemCount}{' '}
                    {ripplePlan.itemCount === 1 ? 'item' : 'items'} too?
                  </span>
                  <button
                    type="button"
                    className="font-semibold underline text-primary-700 dark:text-gold"
                    onClick={() =>
                      void runExclusiveMove(async () => {
                        toast.dismiss(t.id);
                        try {
                          await applyBulkMovePatches(ripplePlan.patches);
                          toast.success(
                            `Shifted ${ripplePlan.itemCount} downstream ${ripplePlan.itemCount === 1 ? 'item' : 'items'} by ${sign} ${dayWord}.`
                          );
                        } catch (err) {
                          toast.error(getApiErrorMessage(err, "Couldn't shift downstream items."));
                        }
                      })
                    }
                  >
                    Shift all
                  </button>
                </span>
              ),
              { duration: 9000 }
            );
          } else {
            toast.success(`Moved ${block.title} to ${getDayLabel(targetDay)}.`);
          }
        } catch (err) {
          toast.error(getApiErrorMessage(err, "Couldn't move that item. Try again."));
        }
      }, true);
    },
    [
      activities,
      transportation,
      lodging,
      foodLogs,
      customItems,
      days,
      allDayBlocks,
      resolveEntityTz,
      applyBulkMovePatches,
      handleUnscheduleDrop,
      runExclusiveMove,
      getDayLabel,
    ]
  );

  return {
    activeDrag,
    moveBusy,
    dndSensors,
    dragAnnouncements,
    handleChronicleDragStart,
    handleChronicleDragEnd,
  };
}
