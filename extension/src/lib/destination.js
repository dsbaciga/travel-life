// @ts-check

/**
 * Where links are saved. `tripId: null` is the Inbox.
 * @typedef {{ tripId: number | null, title: string | null }} Destination
 * @typedef {import('./api.js').Trip} Trip
 */

/** @type {Destination} */
export const INBOX = Object.freeze({ tripId: null, title: null });

const STATUS_NAMES = /** @type {Record<string, string>} */ ({
  DREAM: 'Dream',
  PLANNING: 'Planning',
  PLANNED: 'Planned',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
});

/** @param {Destination | undefined | null} destination */
export function destinationName(destination) {
  return destination?.tripId == null ? 'Inbox' : (destination.title ?? 'your trip');
}

/**
 * @param {number | null} tripId
 * @param {Trip[]} trips
 */
export function hasTrip(tripId, trips) {
  return tripId === null || trips.some((trip) => trip.id === tripId);
}

/**
 * Turns a select value back into a destination.
 * @param {string} value `inbox` or a trip id
 * @param {Trip[]} trips
 * @returns {Destination | null}
 */
export function destinationFromValue(value, trips) {
  if (value === 'inbox') return INBOX;
  const trip = trips.find((candidate) => String(candidate.id) === value);
  return trip ? { tripId: trip.id, title: trip.title } : null;
}

/** @param {Destination} destination */
export function valueOfDestination(destination) {
  return destination.tripId === null ? 'inbox' : String(destination.tripId);
}

/**
 * Trip dates are calendar dates with no time, so they are formatted in UTC to
 * stay on the same day everywhere.
 * @param {string | null} start `YYYY-MM-DD`
 * @param {string | null} end `YYYY-MM-DD`
 * @param {string} [locale]
 */
export function formatDates(start, end, locale) {
  const format = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const [from, to] = [start, end].map((day) => (day ? new Date(`${day}T00:00:00Z`) : null));
  const valid = /** @param {Date | null} date */ (date) => date !== null && !Number.isNaN(date.getTime());

  if (from && to && valid(from) && valid(to)) return format.formatRange(from, to);
  const only = valid(from) ? from : valid(to) ? to : null;
  return only ? format.format(only) : '';
}

/**
 * @param {string} text
 * @param {number} max
 */
function shorten(text, max) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * The text of a trip in the list. Dates (or the status, for an undated trip)
 * tell similar names apart.
 * @param {Trip} trip
 * @param {string} [locale]
 */
export function tripLabel(trip, locale) {
  const detail = formatDates(trip.startDate, trip.endDate, locale) || STATUS_NAMES[trip.status];
  // A closed list cuts off the end, so a long name is shortened to keep the dates.
  return detail ? `${shorten(trip.title, 24)} (${detail})` : trip.title;
}

/**
 * @param {'page' | 'link'} what
 * @param {Destination} destination
 * @param {Trip[]} trips
 */
export function menuTitle(what, destination, trips) {
  const name = shorten(hasTrip(destination.tripId, trips) ? destinationName(destination) : 'choose a trip first', 40);
  // Chrome swaps "%s" in a menu title for the selected text.
  return `Save ${what} to Travel Life (${name.replaceAll('%s', '% s')})`;
}
