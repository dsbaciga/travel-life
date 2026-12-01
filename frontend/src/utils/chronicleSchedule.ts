import type { UpdateActivityInput } from '../types/activity';
import type { UpdateTransportationInput } from '../types/transportation';
import type { UpdateLodgingInput } from '../types/lodging';
import type { UpdateCustomItemInput } from '../types/customItem';
import type { ChronicleBlock } from './dayChronicle';
import { convertDateTimeLocalToISO } from './timezone';

/**
 * Pure planning for the Triage tray's "put this on Day N" button.
 *
 * An unscheduled item has no time of day to keep, so nothing is invented:
 * - activities and custom items are scheduled as all-day (they can have no clock time);
 * - transport and stays need an instant, so they take the start of the day in the item's zone
 *   (shown as 12:00 AM) and the caller tells the person to set the real time.
 * The item's own stored zone is kept; an item with none gets the zone it is shown in.
 */

export type SchedulePlan =
  | { kind: 'activity'; id: number; data: UpdateActivityInput; needsTime: false }
  | { kind: 'custom'; id: number; data: UpdateCustomItemInput; needsTime: false }
  | { kind: 'transportation'; id: number; data: UpdateTransportationInput; needsTime: true }
  | { kind: 'lodging'; id: number; data: UpdateLodgingInput; needsTime: true };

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
    case 'lodging':
      return {
        kind: 'lodging',
        id: block.entityId,
        needsTime: true,
        data: { checkInDate: startOfDay, ...(ownZone ? {} : { timezone: zone }) },
      };
    default:
      return null;
  }
}
