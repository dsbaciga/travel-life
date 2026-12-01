import type { UpdateActivityInput } from '../types/activity';
import type { UpdateTransportationInput } from '../types/transportation';
import type { UpdateCustomItemInput } from '../types/customItem';
import type { UpdateFoodLogEntryInput } from '../types/foodLog';
import type { UpdateJournalEntryInput } from '../types/journalEntry';
import type { UpdateExpenseInput } from '../types/expense';
import type { ChronicleBlock } from './dayChronicle';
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
