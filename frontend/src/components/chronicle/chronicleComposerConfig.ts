import type { IconName } from '../ui/Icon';
import { convertDateTimeLocalToISO, formatDateOnly } from '../../utils/timezone';
import { formatClockLabel } from '../../utils/quickAddParse';

export type ComposerItemType =
  | 'activity'
  | 'transportation'
  | 'lodging'
  | 'food'
  | 'expense'
  | 'journal'
  | 'custom';

export const FORM_ID = 'chronicle-composer-form';

/** The start time a new item opens with. A chained time only replaces it while it is untouched. */
export const DEFAULT_START_TIME = '10:00';

/** The activity category a reservation is saved under (a default category every account starts with). */
export const DINING_CATEGORY = 'Dining';

export const ITEM_TYPES: Array<{ id: ComposerItemType; label: string; icon: IconName }> = [
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'transportation', label: 'Transport', icon: 'transportation' },
  { id: 'lodging', label: 'Stay', icon: 'lodging' },
  { id: 'food', label: 'Meal', icon: 'foodLog' },
  { id: 'expense', label: 'Expense', icon: 'wallet' },
  { id: 'journal', label: 'Journal', icon: 'journal' },
  { id: 'custom', label: 'Custom', icon: 'custom' },
];

/**
 * Types that can be saved with no day yet and scheduled later from the Triage tray. Only where the
 * database day is nullable and the create path keeps it empty: a stay's check-in and check-out are
 * required (the backend would default them to now), so a stay always needs a day. A journal entry
 * with no day is a whole-trip entry.
 */
export const CAN_SKIP_DAY: ComposerItemType[] = [
  'activity',
  'transportation',
  'custom',
  'food',
  'expense',
  'journal',
];

export const TITLE_PLACEHOLDERS: Record<ComposerItemType, string> = {
  activity: 'e.g. Fushimi Inari sunrise walk',
  transportation: 'e.g. Tokyo Station',
  lodging: 'e.g. Hotel The Mitsui Kyoto',
  food: 'e.g. Nishiki Market',
  expense: 'e.g. Shinkansen bento and tea',
  journal: 'e.g. Evening along Shirakawa Canal',
  custom: 'e.g. Tea ceremony',
};

/** What the notes box invites, for each type. */
export const NOTES_PLACEHOLDERS: Record<ComposerItemType, string> = {
  activity: 'Tips, what to bring, or who is coming',
  transportation: 'Seat, platform, baggage, or how to get to the station',
  lodging: 'Check-in instructions, door codes, or the host contact',
  food: 'What stood out, who you were with, or what to order next time',
  expense: 'What it was for, or who paid',
  journal: 'Write about your day…',
  custom: 'Details, reminders, or what to bring',
};

/** Validation messages, shown under the field they belong to. */
export interface ComposerErrors {
  title?: string;
  date?: string;
  endTime?: string;
  checkOut?: string;
  arrival?: string;
}

/** The id of the input each error belongs to, so focus can move to the first problem. */
export const ERROR_FIELD_IDS: Record<keyof ComposerErrors, string> = {
  title: 'composer-title',
  date: 'composer-date',
  endTime: 'composer-end-time',
  checkOut: 'composer-checkout-date',
  arrival: 'composer-arrival-time',
};

/** "8:30 PM", or "7:30 PM to 9:30 PM" for a range. */
export function rangeLabel(start: string, end: string | null): string {
  return end ? `${formatClockLabel(start)} to ${formatClockLabel(end)}` : formatClockLabel(start);
}

/** Calendar-day arithmetic on a YYYY-MM-DD string (no timezone involved). */
export function addDays(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function getTitleLabel(itemType: ComposerItemType): string {
  if (itemType === 'transportation') return 'From (origin, station or airport)';
  if (itemType === 'food') return 'Restaurant or cafe';
  if (itemType === 'expense') return 'Expense description';
  if (itemType === 'lodging') return 'Property name';
  return 'Title';
}

export function getSecondaryLabel(itemType: ComposerItemType): string | null {
  if (itemType === 'transportation') return 'To (destination)';
  if (itemType === 'food') return 'Dish ordered';
  if (itemType === 'lodging') return 'Address (optional)';
  return null;
}

export function getModalTitle(
  itemType: ComposerItemType,
  dayKey: string | null,
  skipDay: boolean,
  dayLabel?: string
): string {
  if (itemType === 'food') return 'Log a meal';
  if (dayKey && !skipDay) return `Add to ${dayLabel || formatDateOnly(dayKey)}`;
  return 'Add to trip';
}

export interface ComposerValidationInput {
  itemType: ComposerItemType;
  cleanTitle: string;
  skipDay: boolean;
  date: string;
  time: string;
  endTime: string;
  allDay: boolean;
  zone: string;
  tripTimezone: string;
  checkOutDate: string;
  checkOutTime: string;
  arrivalDate: string;
  arrivalTime: string;
  arrivalTimezone: string;
  resolveTz: (tz?: string | null, fallback?: string | null) => string;
}

export interface ComposerComputedTimes {
  dayAllDay: boolean;
  isoStart: string;
  endIso: string | undefined;
  isoCheckOut: string;
  arrivalZone: string;
  isoArrival: string | undefined;
}

export function validateComposerForm(
  input: ComposerValidationInput
): { errors: ComposerErrors; computed: ComposerComputedTimes } {
  const {
    itemType,
    cleanTitle,
    skipDay,
    date,
    time,
    endTime,
    allDay,
    zone,
    tripTimezone,
    checkOutDate,
    checkOutTime,
    arrivalDate,
    arrivalTime,
    arrivalTimezone,
    resolveTz,
  } = input;

  const found: ComposerErrors = {};
  if (!cleanTitle) found.title = 'Add a title to save this.';
  if (!skipDay && !date) found.date = 'Pick a day to save this.';

  // Times are read in the item's zone; they can only be compared once there is a day.
  const hasDay = !skipDay && Boolean(date);
  // An activity or custom item is all day when the box is ticked or it has no time. Saved as the
  // full form does: the start at 00:00 of its day, and no end time.
  const supportsEnd = itemType === 'activity' || itemType === 'custom';
  const dayAllDay = supportsEnd && (allDay || !time);
  const isoStart = hasDay
    ? convertDateTimeLocalToISO(`${date}T${dayAllDay ? '00:00' : time || '09:00'}`, zone)
    : '';
  const startIso =
    hasDay && supportsEnd && !dayAllDay
      ? convertDateTimeLocalToISO(`${date}T${time}`, zone)
      : undefined;
  const endIso =
    startIso && endTime ? convertDateTimeLocalToISO(`${date}T${endTime}`, zone) : undefined;
  if (startIso && endIso && endIso <= startIso) {
    found.endTime = 'The end time has to be after the start.';
  }
  const isoCheckOut =
    hasDay && itemType === 'lodging'
      ? convertDateTimeLocalToISO(`${checkOutDate}T${checkOutTime || '11:00'}`, zone)
      : '';
  if (hasDay && itemType === 'lodging' && (!checkOutDate || isoCheckOut <= isoStart)) {
    found.checkOut = 'Check-out has to be after check-in.';
  }
  // Transport: the arrival is read in its own zone (the departure's when none is picked).
  const arrivalZone = arrivalTimezone ? resolveTz(arrivalTimezone, tripTimezone) : zone;
  const isoArrival =
    hasDay && itemType === 'transportation' && arrivalTime
      ? convertDateTimeLocalToISO(`${arrivalDate || date}T${arrivalTime}`, arrivalZone)
      : undefined;
  if (isoArrival && isoArrival < isoStart) {
    found.arrival = "The arrival can't be before the departure.";
  }

  return {
    errors: found,
    computed: {
      dayAllDay,
      isoStart,
      endIso,
      isoCheckOut,
      arrivalZone,
      isoArrival,
    },
  };
}
