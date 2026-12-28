// @ts-check
import { isForAnotherAccount } from './controller.js';
import { INBOX, destinationName, hasTrip, tripLabel, valueOfDestination } from './destination.js';
import { visibleUnsaved } from './unsaved.js';

/**
 * What the popup and options page show, worked out from what is stored.
 * @typedef {import('./controller.js').State} State
 * @typedef {import('./controller.js').Destination} Destination
 */

/**
 * The remembered destination, or null if its trip is no longer listed.
 * @param {State} state
 * @returns {Destination | null}
 */
export function chosenDestination(state) {
  const destination = state.destination ?? INBOX;
  return hasTrip(destination.tripId, state.trips ?? []) ? destination : null;
}

/** @param {State} state */
export function destinationSelect(state) {
  const options = [
    { value: 'inbox', label: 'Inbox' },
    ...(state.trips ?? []).map((trip) => ({ value: String(trip.id), label: tripLabel(trip) })),
  ];
  const chosen = chosenDestination(state);
  if (chosen) return { options, value: valueOfDestination(chosen), note: '' };
  return {
    options: [{ value: '', label: 'Choose a trip or the Inbox' }, ...options],
    value: '',
    note: `“${destinationName(state.destination)}” isn't available any more. Choose where to save.`,
  };
}

/**
 * The links waiting in the popup, newest first, each with what can be done.
 * @param {State} state
 * @param {number} now
 */
export function keptLinks(state, now) {
  const current = chosenDestination(state);
  const connected = Boolean(state.connection?.token);
  return visibleUnsaved(state.unsaved ?? [], now)
    .reverse()
    .map((entry) => {
      const foreign = isForAnotherAccount(entry, state.connection);
      const to = destinationName({ tripId: entry.tripId, title: entry.tripTitle });
      const originalWorks = !foreign && hasTrip(entry.tripId, state.trips ?? []);
      /** @type {{ label: string, destination?: Destination } | null} */
      let retry = null;
      if (connected && originalWorks) retry = { label: 'Try again' };
      else if (connected && current) {
        retry = { label: `Save to ${destinationName(current)}`, destination: current };
      }
      return {
        id: entry.id,
        name: entry.title || entry.url,
        forText: foreign ? `For ${to} on another account` : `For ${to}`,
        note: entry.notes ? `Note: ${entry.notes}` : '',
        message: entry.message,
        retry,
      };
    });
}

/**
 * What to say under the Save button when a save from the popup fails. A kept
 * link shows its own reason, so it isn't repeated.
 * @param {{ kind: import('./errors.js').ErrorKind, message: string }} result
 */
export function failureStatus({ kind, message }) {
  if (kind === 'revoked') return '';
  if (kind === 'full' || kind === 'unsupported_page') return message;
  return "Couldn't save. The link is kept below.";
}

/**
 * The toolbar button's tooltip.
 * @param {number} count links waiting
 */
export function waitingTitle(count) {
  if (count === 0) return 'Save to Travel Life';
  return count === 1 ? "1 link isn't saved yet" : `${count} links aren't saved yet`;
}

/**
 * @param {State} state
 * @param {boolean} hasAccess whether Chrome still allows the extension to reach the server
 * @param {number} now
 */
export function optionsView(state, hasAccess, now) {
  const { connection } = state;
  const connected = Boolean(connection?.token);
  const waiting = visibleUnsaved(state.unsaved ?? [], now).length;
  return {
    connected,
    revoked: Boolean(connection) && !connected,
    needsAccess: connected && !hasAccess,
    warning:
      waiting === 0
        ? ''
        : waiting === 1
          ? "1 link hasn't been saved yet. Disconnecting removes it."
          : `${waiting} links haven't been saved yet. Disconnecting removes them.`,
  };
}
