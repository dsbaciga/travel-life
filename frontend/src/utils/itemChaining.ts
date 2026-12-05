import { convertISOToDateTimeLocal } from "./timezone";
import { chainedLegTimes } from "./transportChaining";
import {
  joinDateTimeLocal,
  shiftDateTimeParts,
  splitDateTimeLocal,
} from "./dateTimeDefaults";

/**
 * Pre-fill rules for a new leg or stay that follows the one before it. One copy, used by the
 * Transport and Stays managers and by the Chronicle's add-item dialog.
 *
 * Everything is wall-clock arithmetic on `YYYY-MM-DDTHH:mm` strings. The only time zone work is
 * reading the saved instants in the zone they were entered in.
 */

/** Resolves a time zone from the most specific candidate to the least, as `useTimezoneResolver` does. */
type ResolveTz = (...candidates: Array<string | null | undefined>) => string;

/** The part of a transport leg the chain reads. */
export interface ChainableLeg {
  toLocationId?: number | null;
  toLocationName?: string | null;
  arrivalTime?: string | null;
  endTimezone?: string | null;
}

/** The part of a stay the chain reads. */
export interface ChainableStay {
  checkOutDate?: string | null;
  timezone?: string | null;
}

export interface ChainedLegDefaults {
  /** The previous leg's destination place, or null. */
  fromLocationId: number | null;
  /** The previous leg's destination name, or "" when it has none. */
  fromLocationName: string;
  /** Where the previous leg landed: the zone the new leg starts in, or null when it did not say. */
  startTimezone: string | null;
  /** `datetime-local` departure: the previous arrival plus the layover. */
  departureLocal: string;
  /** `datetime-local` placeholder arrival after the departure, as the full form seeds it. */
  arrivalLocal: string;
}

export interface ChainedStayDefaults {
  /** `datetime-local` check-in: the previous stay's check-out. */
  checkInLocal: string;
  /** `datetime-local` check-out: the next day at 11:00. */
  checkOutLocal: string;
  /** The previous stay's own zone, or null when it followed the trip. */
  timezone: string | null;
}

/** The `YYYY-MM-DD` part of a `datetime-local` value. */
export function dayOfLocal(local: string): string {
  return local.slice(0, 10);
}

/**
 * The leg that arrives last, and so the one a new leg follows.
 *
 * With `onOrBeforeDay` (a `YYYY-MM-DD` calendar day), only legs that arrive on or before that day
 * count: someone adding a leg to day 2 follows the leg that got them there, not one on day 6.
 */
function lastArrivingLeg<T extends ChainableLeg>(
  legs: T[],
  resolveTz: ResolveTz,
  tripTimezone: string | null | undefined,
  onOrBeforeDay?: string
): T | null {
  const arrivals = legs
    .filter((leg) => leg.arrivalTime)
    .filter(
      (leg) =>
        !onOrBeforeDay ||
        dayOfLocal(
          convertISOToDateTimeLocal(leg.arrivalTime!, resolveTz(leg.endTimezone, tripTimezone))
        ) <= onOrBeforeDay
    )
    .sort((a, b) => new Date(b.arrivalTime!).getTime() - new Date(a.arrivalTime!).getTime());
  return arrivals[0] ?? null;
}

/**
 * What a new leg takes from the leg before it: its from-place, its zone, and a departure after the
 * layover. `null` when no earlier leg has an arrival to follow.
 */
export function chainedTransportDefaults(
  legs: ChainableLeg[],
  resolveTz: ResolveTz,
  tripTimezone: string | null | undefined,
  options: { onOrBeforeDay?: string } = {}
): ChainedLegDefaults | null {
  const previous = lastArrivingLeg(legs, resolveTz, tripTimezone, options.onOrBeforeDay);
  if (!previous?.arrivalTime) return null;

  const arrivalLocal = convertISOToDateTimeLocal(
    previous.arrivalTime,
    resolveTz(previous.endTimezone, tripTimezone)
  );
  const times = chainedLegTimes(arrivalLocal);
  if (!times) return null;

  return {
    fromLocationId: previous.toLocationId ?? null,
    fromLocationName: previous.toLocationName ?? "",
    startTimezone: previous.endTimezone ?? null,
    departureLocal: times.departureTime,
    arrivalLocal: times.arrivalTime,
  };
}

/** Check-out time of a stay that follows another, as the full form seeds it. */
export const CHAINED_CHECK_OUT_TIME = "11:00";

/**
 * What a new stay takes from the stay before it: check-in at its check-out, check-out the next day
 * at 11:00, and its time zone. `null` when no earlier stay has a check-out.
 *
 * With `onOrBeforeDay`, only stays that check out on or before that calendar day count.
 */
export function chainedStayDefaults(
  stays: ChainableStay[],
  resolveTz: ResolveTz,
  tripTimezone: string | null | undefined,
  options: { onOrBeforeDay?: string } = {}
): ChainedStayDefaults | null {
  const checkOuts = stays
    .filter((stay) => stay.checkOutDate)
    .map((stay) => ({
      stay,
      local: convertISOToDateTimeLocal(
        stay.checkOutDate!,
        resolveTz(stay.timezone, tripTimezone)
      ),
    }))
    .filter(({ local }) => !options.onOrBeforeDay || dayOfLocal(local) <= options.onOrBeforeDay)
    .sort(
      (a, b) =>
        new Date(b.stay.checkOutDate!).getTime() - new Date(a.stay.checkOutDate!).getTime()
    );
  const last = checkOuts[0];
  if (!last) return null;

  const nextDay = shiftDateTimeParts(splitDateTimeLocal(last.local), 24);
  if (!nextDay) return null;

  return {
    checkInLocal: last.local,
    checkOutLocal: joinDateTimeLocal({ date: nextDay.date, time: CHAINED_CHECK_OUT_TIME }),
    timezone: last.stay.timezone ?? null,
  };
}
