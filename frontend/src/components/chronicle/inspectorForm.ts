import type { ChronicleBlock } from '../../utils/dayChronicle';
import { convertDateTimeLocalToISO, convertISOToDateTimeLocal } from '../../utils/timezone';

/** The values the Inspector's edit form holds. Compared against the seed to find what changed. */
export interface InspectorFormState {
  name: string;
  dish: string;
  date: string;
  time: string;
  cost: string;
  currency: string;
  notes: string;
  rating: number;
  /** The item's place (a transport's start), or null. */
  locationId: number | null;
  /** Transport only: where the journey ends. */
  endLocationId: number | null;
  /** The entity's own time zone; empty follows the trip. */
  timezone: string;
  /** Activity and custom item: end as a `YYYY-MM-DDTHH:mm` wall clock, or empty. */
  endAt: string;
  /** Activity: its category. Expense: its budget category. */
  category: string;
  description: string;
  /** Activity, stay and custom item: the booking link. */
  bookingUrl: string;
  bookingReference: string;
  /** Transport, stay and custom item. */
  confirmationNumber: string;
  transportType: string;
  fromName: string;
  toName: string;
  /** Transport: arrival as a `YYYY-MM-DDTHH:mm` wall clock in the arrival zone, or empty. */
  arrivalAt: string;
  /** Transport: the arrival's own time zone, or empty to follow the departure's. */
  arrivalTimezone: string;
  carrier: string;
  vehicleNumber: string;
  stayType: string;
  orderAgain: boolean;
  /** Custom item: its type id, or null. */
  customTypeId: number | null;
  /** Transport and stay: the loyalty program the booking was made under, or null. */
  loyaltyProgramId: number | null;
  /** Activity: the activity this one sits under, or null for a top-level one. */
  parentId: number | null;
  /** Activity: the dietary options on offer. */
  dietaryTags: string[];
  /** Activity and custom item: no time of day. The start keeps its day at 00:00. */
  allDay: boolean;
  /** Stay: an address saved on an older stay. Only editable while the stay already has one. */
  address: string;
  /** Meal: the dining stop (an activity) it belongs to, or null. */
  activityId: number | null;
}

/** Which inputs a block offers. Only inputs that actually save are shown. */
export function getFieldSupport(block: ChronicleBlock) {
  const type = block.entityType;
  const isStaying = block.stayRole === 'staying';
  const timedType = type === 'activity' || type === 'transportation' || type === 'lodging' || type === 'custom';
  return {
    name: type !== 'transportation',
    dish: type === 'food',
    day: !isStaying,
    time: timedType && !isStaying,
    rating: type === 'food',
    cost: timedType || type === 'expense',
    place: type !== 'expense',
    endPlace: type === 'transportation',
    timezone: timedType,
    endAt: type === 'activity' || type === 'custom',
    category: type === 'activity' || type === 'expense',
    description: type === 'activity',
    bookingUrl: type === 'activity' || type === 'lodging' || type === 'custom',
    bookingReference: type === 'activity',
    confirmationNumber: type === 'transportation' || type === 'lodging' || type === 'custom',
    transport: type === 'transportation',
    stayType: type === 'lodging',
    orderAgain: type === 'food',
    customType: type === 'custom',
    loyalty: type === 'transportation' || type === 'lodging',
    dietaryTags: type === 'activity',
    allDay: type === 'activity' || type === 'custom',
    // Only an address that is already there can be read or cleared; new stays take it from the place.
    address: type === 'lodging',
    deadlines: type === 'activity' || type === 'transportation' || type === 'lodging',
    parent: type === 'activity',
    // Meals: the dining stop and the photos. Expenses: who paid and the split, and the receipt.
    diningStop: type === 'food',
    photos: type === 'food',
    split: type === 'expense',
    receipt: type === 'expense',
    // Only where the start is optional in the database and the update path accepts null. A stay's
    // check-in and check-out are required, so a stay always keeps a day.
    clearDay: type === 'activity' || type === 'transportation' || type === 'custom',
  };
}

/** `YYYY-MM-DDTHH:mm` of `iso` on the wall clock of `zone`, never 24:00. */
export function toWallClock(iso: string, zone: string): string {
  return convertISOToDateTimeLocal(iso, zone).slice(0, 16).replace(/T24:/, 'T00:');
}

/** The same wall clock, read in another zone. */
export function reinterpretInstant(iso: string, fromZone: string, toZone: string): string {
  return convertDateTimeLocalToISO(toWallClock(iso, fromZone), toZone);
}

export function buildInitialForm(
  block: ChronicleBlock,
  dayKey: string,
  defaultCurrency: string
): InspectorFormState {
  const raw = block.raw ?? {
    name: block.title,
    notes: block.notes,
    cost: block.cost,
    currency: block.currency,
    start: block.time,
  };
  const local = raw.start ? toWallClock(raw.start, block.timezone) : null;
  const arrivalZone = raw.endTimezone || block.timezone;
  const isAllDayType = block.entityType === 'activity' || block.entityType === 'custom';
  return {
    name: raw.name,
    dish: raw.dish ?? '',
    // An item with no day yet starts with an empty day; picking one schedules it.
    date: local ? local.slice(0, 10) : (raw.dateOnly ?? (block.unscheduled ? '' : dayKey)),
    // An all-day item keeps a start instant but has no time of day to edit.
    time: isAllDayType && block.allDay ? '' : local ? local.slice(11, 16) : '',
    cost: raw.cost != null ? String(raw.cost) : '',
    currency: raw.currency ?? defaultCurrency,
    notes: raw.notes ?? '',
    rating: block.rating ?? 5,
    locationId: raw.locationId ?? null,
    endLocationId: raw.endLocationId ?? null,
    timezone: raw.timezone ?? '',
    endAt: raw.endTime ? toWallClock(raw.endTime, block.timezone) : '',
    category: raw.category ?? '',
    description: raw.description ?? '',
    bookingUrl: raw.bookingUrl ?? '',
    bookingReference: raw.bookingReference ?? '',
    confirmationNumber: raw.confirmationNumber ?? '',
    transportType: raw.transportType ?? 'other',
    fromName: raw.fromName ?? '',
    toName: raw.toName ?? '',
    arrivalAt: raw.arrivalTime ? toWallClock(raw.arrivalTime, arrivalZone) : '',
    arrivalTimezone: raw.endTimezone ?? '',
    carrier: raw.carrier ?? '',
    vehicleNumber: raw.vehicleNumber ?? '',
    stayType: raw.stayType ?? 'hotel',
    orderAgain: raw.orderAgain ?? false,
    customTypeId: raw.customTypeId ?? null,
    loyaltyProgramId: raw.loyaltyProgramId ?? null,
    parentId: raw.parentId ?? null,
    dietaryTags: raw.dietaryTags ?? [],
    allDay: isAllDayType && block.allDay,
    address: raw.address ?? '',
    activityId: raw.meal?.activityId ?? null,
  };
}

export function sameForm(a: InspectorFormState, b: InspectorFormState): boolean {
  return (Object.keys(a) as Array<keyof InspectorFormState>).every((key) => {
    const left = a[key];
    const right = b[key];
    if (Array.isArray(left) && Array.isArray(right)) {
      return left.length === right.length && left.every((value, index) => value === right[index]);
    }
    return left === right;
  });
}
