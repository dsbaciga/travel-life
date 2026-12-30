import type { AcceptAllResult, PendingEntity, PendingEntityType } from '../types/pdfImport';

export const ENTITY_TYPE_LABELS: Record<PendingEntityType, string> = {
  TRANSPORTATION: 'Transport',
  LODGING: 'Stay',
  ACTIVITY: 'Activity',
  LOCATION: 'Place',
};

/** Fields shown (and editable) for each kind of booking, in display order. */
export const ENTITY_FIELDS: Record<PendingEntityType, string[]> = {
  TRANSPORTATION: ['type', 'carrier', 'vehicleNumber', 'fromLocationName', 'toLocationName', 'departureTime', 'arrivalTime', 'confirmationNumber', 'notes'],
  LODGING: ['type', 'name', 'address', 'checkInDate', 'checkOutDate', 'confirmationNumber', 'notes'],
  ACTIVITY: ['name', 'description', 'startTime', 'endTime', 'bookingReference', 'notes'],
  LOCATION: ['name', 'address'],
};

/** Half of a car rental: the import makes one activity for the pick-up and one for the drop-off. */
export const isRental = (data: Record<string, unknown>) => data.rental === 'pickup' || data.rental === 'dropoff';

const RENTAL_FIELDS = ['name', 'locationName', 'address', 'startTime', 'timezone', 'bookingReference', 'cost', 'currency', 'notes'];
const RENTAL_COST_FIELDS = ['cost', 'currency'];

const RENTAL_LABELS: Record<string, string> = {
  name: 'Name',
  locationName: 'Place',
  address: 'Address',
  cost: 'Cost',
  currency: 'Currency',
  notes: 'Notes',
  timezone: 'Time zone',
  bookingReference: 'Confirmation number',
};

/**
 * The fields to show for a booking: those the import has a value for. A rental also carries its
 * missing details as empty text, so they show as empty fields to fill in. `showCosts` is the
 * user's "Show costs and budget" setting.
 */
export function reviewFields(entityType: PendingEntityType, data: Record<string, unknown>, showCosts: boolean): string[] {
  const fields = entityType === 'ACTIVITY' && isRental(data) ? RENTAL_FIELDS : ENTITY_FIELDS[entityType];
  return fields.filter(
    (field) => data[field] !== undefined && data[field] !== null && (showCosts || !RENTAL_COST_FIELDS.includes(field))
  );
}

/** Whether a field gets date and time pickers: a rental's time, which is often left to fill in. */
export function hasDateTimePicker(field: string, data: Record<string, unknown>): boolean {
  return field === 'startTime' && isRental(data);
}

/** `2027-05-18T10:00:00` as the values of a date and a time input; empty when missing or unreadable. */
export function splitDateTime(value: unknown): { date: string; time: string } {
  const match = typeof value === 'string' ? value.trim().match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/) : null;
  return { date: match?.[1] ?? '', time: match?.[2] ?? '' };
}

/** The reverse of `splitDateTime`. A time needs a date; a date alone is an all-day item. */
export function joinDateTime(date: string, time: string): string {
  if (!date) return '';
  return time ? `${date}T${time}` : date;
}

/** The label of a field in the review: sentence case for a rental, else its name in words. */
export function reviewFieldLabel(field: string, data: Record<string, unknown>): string {
  if (isRental(data) && RENTAL_LABELS[field]) return RENTAL_LABELS[field];
  return field.replace(/([A-Z])/g, ' $1').trim();
}

/** A short name for a booking, e.g. the hotel, or the carrier and route. */
export function describeEntity(data: Record<string, unknown>): string | null {
  const text = (key: string) => (typeof data[key] === 'string' && data[key] ? (data[key] as string) : null);
  const route =
    text('fromLocationName') && text('toLocationName')
      ? `${text('fromLocationName')} → ${text('toLocationName')}`
      : null;
  return text('name') ?? ([text('carrier'), route].filter(Boolean).join(', ') || null);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface WallClock {
  year: number;
  month: number;
  day: number;
  /** Null for a date-only value. */
  time: { hour: number; minute: number } | null;
}

/**
 * Reads a parsed value as written: `2027-04-10T21:30:00` or `2027-04-11`. These carry no zone (a
 * booking says 9:30 PM where it happens), so nothing here goes through a Date or a timezone; any
 * trailing zone marker is ignored. Returns null when it is not a date.
 */
function readWallClock(value: unknown): WallClock | null {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (match[4] === undefined) return { year, month, day, time: null };
  const [hour, minute] = [Number(match[4]), Number(match[5])];
  if (hour > 23 || minute > 59) return null;
  return { year, month, day, time: { hour, minute } };
}

const monthDay = (c: WallClock) => `${MONTHS[c.month - 1]} ${c.day}`;
const timeOf = (c: WallClock) =>
  c.time ? `${c.time.hour % 12 === 0 ? 12 : c.time.hour % 12}:${String(c.time.minute).padStart(2, '0')} ${c.time.hour < 12 ? 'AM' : 'PM'}` : null;

/**
 * "Apr 10, 2027, 9:30 PM to Apr 11, 9:25 AM" for timed values, "Apr 11 to Apr 15, 2027" for dates,
 * a single value when there is no end, and "No date found" when the start is missing or unreadable.
 * The end repeats the year only when it differs from the start's.
 */
export function formatBookingWhen(startValue: unknown, endValue?: unknown): string {
  const start = readWallClock(startValue);
  if (!start) return 'No date found';
  const end = readWallClock(endValue);
  const sameYear = end !== null && end.year === start.year;
  const sameDay = end !== null && sameYear && end.month === start.month && end.day === start.day;

  if (!start.time) {
    if (!end || sameDay) return `${monthDay(start)}, ${start.year}`;
    return sameYear
      ? `${monthDay(start)} to ${monthDay(end)}, ${end.year}`
      : `${monthDay(start)}, ${start.year} to ${monthDay(end)}, ${end.year}`;
  }
  const first = `${monthDay(start)}, ${start.year}, ${timeOf(start)}`;
  if (!end) return first;
  if (sameDay && end.time) return `${first} to ${timeOf(end)}`;
  const endTime = timeOf(end);
  const endDay = sameYear ? monthDay(end) : `${monthDay(end)}, ${end.year}`;
  return `${first} to ${endTime ? `${endDay}, ${endTime}` : endDay}`;
}

/**
 * The one muted line under a booking's title: when it is, and its confirmation number. Null for a
 * place, which has no date. Reads the (possibly edited) values it is given.
 */
export function describeBookingWhen(entityType: PendingEntityType, data: Record<string, unknown>): string | null {
  const [startKey, endKey] =
    entityType === 'TRANSPORTATION'
      ? ['departureTime', 'arrivalTime']
      : entityType === 'LODGING'
        ? ['checkInDate', 'checkOutDate']
        : entityType === 'ACTIVITY'
          ? ['startTime', 'endTime']
          : [null, null];
  if (!startKey || !endKey) return null;
  const text = (key: string) => (typeof data[key] === 'string' && (data[key] as string).trim() ? (data[key] as string).trim() : null);
  const reference = text('confirmationNumber') ?? text('bookingReference');
  return [formatBookingWhen(data[startKey], data[endKey]), reference ? `Confirmation ${reference}` : null]
    .filter(Boolean)
    .join(' · ');
}

/** The trip most items were matched to by date, if any (ties go to the first seen). */
export function pickDefaultTripId(entities: Pick<PendingEntity, 'matchedTripId'>[]): number | undefined {
  const counts = new Map<number, number>();
  for (const entity of entities) {
    if (entity.matchedTripId != null) {
      counts.set(entity.matchedTripId, (counts.get(entity.matchedTripId) ?? 0) + 1);
    }
  }
  let best: number | undefined;
  let bestCount = 0;
  for (const [id, count] of counts) {
    if (count > bestCount) {
      best = id;
      bestCount = count;
    }
  }
  return best;
}

export interface NewTripDraft {
  title: string;
  startDate: string;
  endDate: string;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** What is wrong with a new-trip form, or null when it can be sent. Dates compare as plain strings. */
export function validateNewTrip(draft: NewTripDraft): string | null {
  if (!draft.title.trim()) return 'Give the trip a title.';
  if (!DATE_ONLY.test(draft.startDate) || !DATE_ONLY.test(draft.endDate)) return 'Choose the trip dates.';
  if (draft.endDate < draft.startDate) return "The trip can't end before it starts.";
  return null;
}

/** One sentence on how an accept went, for the banner. */
export function summariseAccept(result: AcceptAllResult, tripTitle?: string): string {
  const where = tripTitle ? ` to ${tripTitle}` : '';
  const added = result.accepted;
  if (added === 0 && result.failed === 0) return 'Everything here was already added.';
  if (added === 0) return `Nothing was added. ${result.failed === 1 ? 'The item has' : 'The items have'} a problem to fix.`;
  const noun = added === 1 ? 'booking' : 'bookings';
  const base = `Added ${added} ${noun}${where}.`;
  return result.failed > 0
    ? `${base} ${result.failed} could not be added; see below.`
    : base;
}
