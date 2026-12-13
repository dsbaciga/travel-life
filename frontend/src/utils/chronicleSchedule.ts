import type { Activity, UpdateActivityInput } from '../types/activity';
import type { Transportation, UpdateTransportationInput } from '../types/transportation';
import type { CustomItem, UpdateCustomItemInput } from '../types/customItem';
import type { UpdateFoodLogEntryInput } from '../types/foodLog';
import type { UpdateJournalEntryInput } from '../types/journalEntry';
import type { UpdateExpenseInput } from '../types/expense';
import type { ChronicleBlock } from './dayChronicle';
import type { BulkMovePatch } from './chronicleBulkMove';
import { convertDateTimeLocalToISO } from './timezone';

/**
 * Pure planning for the Triage tray's "put this on Day N" button.
 *
 * An unscheduled item has no time of day to keep, so nothing is invented:
 * - activities and custom items are scheduled as all-day (they can have no clock time);
 * - transport needs an instant, so it takes the start of the day in its zone
 *   (shown as 12:00 AM) and the caller tells the person to set the real time.
 * The item's own stored zone is kept; an item with none gets the zone it is shown in.
 * Meals, journal entries and expenses only hold a calendar date, so they take the day itself.
 */

export type SchedulePlan =
  | { kind: 'activity'; id: number; data: UpdateActivityInput; needsTime: false }
  | { kind: 'custom'; id: number; data: UpdateCustomItemInput; needsTime: false }
  | { kind: 'transportation'; id: number; data: UpdateTransportationInput; needsTime: true }
  | { kind: 'food'; id: number; data: UpdateFoodLogEntryInput; needsTime: false }
  | { kind: 'journal'; id: number; data: UpdateJournalEntryInput; needsTime: false }
  | { kind: 'expense'; id: number; data: UpdateExpenseInput; needsTime: false };

/** Plans scheduling `block` on `dayKey` (YYYY-MM-DD), or null for a type that cannot be scheduled. */
export function planScheduleOnDay(block: ChronicleBlock, dayKey: string): SchedulePlan | null {
  const zone = block.timezone;
  const ownZone = block.raw?.timezone ?? null;
  const startOfDay = convertDateTimeLocalToISO(`${dayKey}T00:00`, zone);

  switch (block.entityType) {
    case 'activity':
      return {
        kind: 'activity',
        id: block.entityId,
        needsTime: false,
        data: { startTime: startOfDay, allDay: true, ...(ownZone ? {} : { timezone: zone }) },
      };
    case 'custom':
      return {
        kind: 'custom',
        id: block.entityId,
        needsTime: false,
        data: { startTime: startOfDay, allDay: true, ...(ownZone ? {} : { timezone: zone }) },
      };
    case 'transportation':
      return {
        kind: 'transportation',
        id: block.entityId,
        needsTime: true,
        data: { departureTime: startOfDay, ...(ownZone ? {} : { startTimezone: zone }) },
      };
    case 'food':
      return { kind: 'food', id: block.entityId, needsTime: false, data: { date: dayKey } };
    case 'journal':
      return { kind: 'journal', id: block.entityId, needsTime: false, data: { entryDate: dayKey } };
    case 'expense':
      return { kind: 'expense', id: block.entityId, needsTime: false, data: { date: dayKey } };
    default:
      return null;
  }
}

export interface UnscheduleEntities {
  activities: Activity[];
  transportation: Transportation[];
  customItems: CustomItem[];
}

/** Whether `block` can be sent back to "No day yet". Meals, journal entries, expenses and stays cannot. */
export function canUnschedule(block: ChronicleBlock): boolean {
  return (
    block.entityType === 'activity' ||
    block.entityType === 'custom' ||
    block.entityType === 'transportation'
  );
}

/**
 * Plans sending `block` to "No day yet": the times are cleared (an all-day flag on an undated item
 * would be meaningless, so it is cleared too) and `undo` puts back exactly what was stored.
 * Null when the kind cannot be unscheduled or the item is not in `entities`.
 */
export function planUnschedule(
  block: ChronicleBlock,
  entities: UnscheduleEntities
): { patch: BulkMovePatch; undo: BulkMovePatch } | null {
  const id = block.entityId;
  switch (block.entityType) {
    case 'activity':
    case 'custom': {
      const kind = block.entityType;
      const list = kind === 'activity' ? entities.activities : entities.customItems;
      const current = list.find((item) => item.id === id);
      if (!current) return null;
      return {
        patch: { kind, id, data: { startTime: null, endTime: null, allDay: false } },
        undo: {
          kind,
          id,
          data: {
            startTime: current.startTime ?? null,
            endTime: current.endTime ?? null,
            allDay: current.allDay,
          },
        },
      };
    }
    case 'transportation': {
      const current = entities.transportation.find((item) => item.id === id);
      if (!current) return null;
      return {
        patch: { kind: 'transportation', id, data: { departureTime: null, arrivalTime: null } },
        undo: {
          kind: 'transportation',
          id,
          data: {
            departureTime: current.departureTime ?? null,
            arrivalTime: current.arrivalTime ?? null,
          },
        },
      };
    }
    default:
      return null;
  }
}
