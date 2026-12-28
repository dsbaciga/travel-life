// @ts-check

/**
 * A link that has not been confirmed by the server. It is written before the
 * request is made (`message: null`) so it survives the browser closing, and is
 * removed only once the server says it saved.
 *
 * @typedef {object} Unsaved
 * @property {string} id
 * @property {string} url
 * @property {string} [title]
 * @property {string} [notes]
 * @property {number | null} tripId
 * @property {string | null} tripTitle
 * @property {string | null} account which server and user the trip id belongs to
 * @property {string | null} message why it failed; null while it is being sent
 * @property {number} at when it was last tried (epoch ms)
 */

export const MAX_UNSAVED = 50;
/** Longer than the request timeout: a send this old was interrupted. */
export const STALE_MS = 30_000;

/**
 * Same address going to the same place.
 * @param {Pick<Unsaved, 'url' | 'tripId' | 'account'>} a
 * @param {Pick<Unsaved, 'url' | 'tripId' | 'account'>} b
 */
export function sameLink(a, b) {
  return a.url === b.url && a.tripId === b.tripId && a.account === b.account;
}

/**
 * Whether sending (or keeping) `newer` leaves nothing of `older` worth keeping.
 * A note only goes once the same note has.
 * @param {Unsaved} newer
 * @param {Unsaved} older
 */
export function supersedes(newer, older) {
  return older.id === newer.id || (sameLink(newer, older) && (!older.notes || older.notes === newer.notes));
}

/**
 * Adds an entry, replacing an earlier try of the same link. It never drops
 * another to make room: check the length against `MAX_UNSAVED` first.
 * @param {Unsaved[]} list
 * @param {Unsaved} entry
 * @returns {Unsaved[]}
 */
export function upsert(list, entry) {
  return [...list.filter((item) => !supersedes(entry, item)), entry];
}

/**
 * @param {Unsaved[]} list
 * @param {string} id
 */
export function removeById(list, id) {
  return list.filter((item) => item.id !== id);
}

/**
 * The entries to show: failed ones, and sends that never finished.
 * @param {Unsaved[]} list
 * @param {number} now
 * @returns {(Unsaved & { message: string })[]}
 */
export function visibleUnsaved(list, now) {
  return list.flatMap((item) => {
    if (item.message !== null) return [{ ...item, message: item.message }];
    if (now - item.at < STALE_MS) return [];
    return [{ ...item, message: 'This may not have been saved. Check Travel Life before trying again.' }];
  });
}
