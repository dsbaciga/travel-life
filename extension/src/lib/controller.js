// @ts-check
import { createClient } from './api.js';
import { permissionPattern } from './connectionCode.js';
import { INBOX, destinationName, hasTrip } from './destination.js';
import { ApiError } from './errors.js';
import { checkUrl, clipTitle } from './page.js';
import { MAX_UNSAVED, removeById, supersedes, upsert } from './unsaved.js';

/**
 * @typedef {{ origin: string, userId: number, username: string, token: string | null }} Connection
 *   `token: null` means the server turned the connection off.
 * @typedef {import('./destination.js').Destination} Destination
 * @typedef {import('./unsaved.js').Unsaved} Unsaved
 * @typedef {object} State
 * @property {Connection} [connection]
 * @property {import('./api.js').Trip[]} [trips]
 * @property {Destination} [destination]
 * @property {Unsaved[]} [unsaved]
 *
 * @typedef {object} Store
 * @property {() => Promise<State>} read
 * @property {(patch: State) => Promise<void>} write
 * @property {() => Promise<void>} clear
 *
 * @typedef {{ url: string, title?: string, notes?: string, destination?: Destination }} SaveRequest
 * @typedef {{ ok: true, savedTo: string }
 *   | { ok: false, kind: import('./errors.js').ErrorKind, message: string }} Result
 */

/** @param {Connection | undefined} connection */
export function accountOf(connection) {
  return connection ? `${connection.origin}|${connection.userId}` : null;
}

/**
 * A kept link, notes included, is only for the account it was saved under, the
 * Inbox as much as a trip. One saved before any account was connected has no owner.
 * @param {Unsaved} entry
 * @param {Connection | undefined} connection
 */
export function isForAnotherAccount(entry, connection) {
  return entry.account !== null && entry.account !== accountOf(connection);
}

/** @param {unknown} error */
function failure(error) {
  const known = error instanceof ApiError ? error : new ApiError('server');
  return /** @type {const} */ ({ ok: false, kind: known.kind, message: known.message });
}

/**
 * Everything that changes what is stored. It runs in the service worker so a
 * closing popup cannot cut a save short.
 *
 * @param {object} deps
 * @param {Store} deps.store
 * @param {typeof fetch} [deps.fetchImpl]
 * @param {(pattern: string) => Promise<boolean>} [deps.hasPermission]
 * @param {() => number} [deps.now]
 * @param {() => string} [deps.newId]
 */
export function createController({
  store,
  fetchImpl,
  hasPermission = async () => true,
  now = Date.now,
  newId = () => crypto.randomUUID(),
}) {
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();
  /** @type {Map<string, Promise<Result>>} */
  const inFlight = new Map();
  /** Goes up on disconnect, so a save still in flight writes nothing back. */
  let generation = 0;

  /**
   * Runs read-then-write steps one at a time, so two saves can't drop each
   * other's entries.
   * @template T
   * @param {() => Promise<T>} step
   * @returns {Promise<T>}
   */
  function exclusively(step) {
    const run = queue.then(step);
    queue = run.catch(() => {});
    return run;
  }

  /** Reads after any change already under way, such as a destination just chosen. */
  const readSettled = () => exclusively(() => store.read());

  /**
   * @param {(list: Unsaved[]) => Unsaved[]} change
   * @param {number} [since] skip the change if disconnected after this generation
   */
  function editUnsaved(change, since = generation) {
    return exclusively(async () => {
      if (since !== generation) return;
      const { unsaved = [] } = await store.read();
      await store.write({ unsaved: change(unsaved) });
    });
  }

  /** @param {Connection & { token: string }} connection */
  function clientFor({ origin, token }) {
    return createClient({ origin, token, fetchImpl });
  }

  /**
   * Forgets a token the server rejected, unless a newer one replaced it.
   * @param {string} token
   */
  function markRevoked(token) {
    return exclusively(async () => {
      const { connection } = await store.read();
      if (connection?.token === token) await store.write({ connection: { ...connection, token: null } });
    });
  }

  /**
   * A blocked request looks like being offline; say which one it is.
   * @param {unknown} error
   * @param {string} origin
   */
  async function explain(error, origin) {
    if (error instanceof ApiError && (error.kind === 'offline' || error.kind === 'unconfirmed') && !(await hasPermission(permissionPattern(origin)))) {
      return new ApiError('no_permission');
    }
    return error;
  }

  /** @returns {Promise<Result | { ok: true }>} */
  async function refresh() {
    const { connection } = await store.read();
    if (!connection?.token) return failure(new ApiError(connection ? 'revoked' : 'not_connected'));
    const { token } = connection;
    try {
      const context = await clientFor({ ...connection, token }).getContext();
      await exclusively(async () => {
        const state = await store.read();
        // Disconnected or reconnected while waiting: this answer is out of date.
        if (state.connection?.token !== token) return;
        /** @type {State} */
        const patch = {
          trips: context.trips,
          connection: { ...state.connection, userId: context.userId, username: context.username },
        };
        // Keep the remembered title current; never change which trip it is.
        const chosen = context.trips.find((trip) => trip.id === state.destination?.tripId);
        if (chosen) patch.destination = { tripId: chosen.id, title: chosen.title };
        await store.write(patch);
      });
      return { ok: true };
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'revoked') await markRevoked(token);
      return failure(await explain(error, connection.origin));
    }
  }

  /**
   * @param {Unsaved} entry
   * @param {State} state
   * @param {number} since the generation the save began in
   * @returns {Promise<Result>}
   */
  async function send(entry, state, since) {
    const { connection, trips = [] } = state;
    // Kept before it is sent, so nothing is lost if the browser closes.
    const full = await exclusively(async () => {
      if (since !== generation) return false;
      const { unsaved = [] } = await store.read();
      const next = upsert(unsaved, entry);
      if (next.length > MAX_UNSAVED) return true;
      await store.write({ unsaved: next });
      return false;
    });
    if (full) return failure(new ApiError('full'));

    /** @param {unknown} error */
    const fail = async (error) => {
      const result = failure(error);
      await editUnsaved((list) => upsert(list, { ...entry, message: result.message, at: now() }), since);
      return result;
    };

    if (!connection?.token) return fail(new ApiError(connection ? 'revoked' : 'not_connected'));
    if (isForAnotherAccount(entry, connection)) return fail(new ApiError('other_account'));
    if (!hasTrip(entry.tripId, trips)) return fail(new ApiError('trip_unavailable'));

    const { token } = connection;
    try {
      await clientFor({ ...connection, token }).saveLink({
        url: entry.url,
        tripId: entry.tripId,
        title: entry.title,
        notes: entry.notes,
      });
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'revoked') await markRevoked(token);
      const result = await fail(await explain(error, connection.origin));
      // Bring the list up to date so the popup can show the trip is gone.
      if (result.ok === false && result.kind === 'trip_unavailable') await refresh();
      return result;
    }

    await editUnsaved((list) => list.filter((item) => !supersedes(entry, item)), since);
    return { ok: true, savedTo: destinationName({ tripId: entry.tripId, title: entry.tripTitle }) };
  }

  /**
   * A double submit is sent once. Anything that differs, a note above all, is
   * sent on its own.
   * @param {Unsaved} entry
   * @param {State} state
   * @param {number} since
   */
  function sendOnce(entry, state, since) {
    const key = JSON.stringify([since, entry.account, entry.tripId, entry.url, entry.title, entry.notes]);
    let pending = inFlight.get(key);
    if (!pending) {
      pending = send(entry, state, since).finally(() => inFlight.delete(key));
      inFlight.set(key, pending);
    }
    return pending;
  }

  return {
    refresh,

    /**
     * Remembers where to save. Queued like every other change, so a refresh
     * can't write an older choice over it.
     * @param {Destination} destination
     */
    setDestination({ tripId, title }) {
      return exclusively(() => store.write({ destination: { tripId, title } }));
    },

    /**
     * @param {SaveRequest} request `destination` defaults to the remembered one
     * @returns {Promise<Result>}
     */
    async save({ url, title, notes, destination }) {
      const check = checkUrl(url);
      if (!check.ok) return { ok: false, kind: 'unsupported_page', message: check.message };

      const since = generation;
      const state = await readSettled();
      const target = destination ?? state.destination ?? INBOX;
      return sendOnce(
        {
          id: newId(),
          url,
          title: clipTitle(title),
          notes: notes?.trim() || undefined,
          tripId: target.tripId,
          tripTitle: target.title,
          account: accountOf(state.connection),
          message: null,
          at: now(),
        },
        state,
        since,
      );
    },

    /**
     * @param {string} id
     * @param {Destination} [destination] a new place, when the first one is gone
     * @returns {Promise<Result>}
     */
    async retry(id, destination) {
      const since = generation;
      const state = await readSettled();
      const entry = state.unsaved?.find((item) => item.id === id);
      if (!entry) return { ok: false, kind: 'server', message: 'That link is no longer waiting.' };
      const moved = destination
        ? { tripId: destination.tripId, tripTitle: destination.title, account: accountOf(state.connection) }
        : {};
      return sendOnce({ ...entry, ...moved, message: null, at: now() }, state, since);
    },

    /** @param {string} id */
    dismiss(id) {
      return editUnsaved((list) => removeById(list, id));
    },

    /**
     * Checks a connection code with the server and only then stores it.
     * @param {{ origin: string, token: string }} code
     * @returns {Promise<Result | { ok: true, username: string }>}
     */
    async connect({ origin, token }) {
      let context;
      try {
        context = await createClient({ origin, token, fetchImpl }).getContext();
      } catch (error) {
        const result = failure(error);
        if (result.kind !== 'revoked') return result;
        return { ...result, message: "That code doesn't work any more. Create a new one in Travel Life Settings." };
      }
      const connection = { origin, token, userId: context.userId, username: context.username };
      await exclusively(async () => {
        const state = await store.read();
        // Trip ids mean nothing on another account.
        const sameAccount = accountOf(state.connection) === accountOf(connection);
        await store.write({
          connection,
          trips: context.trips,
          destination: sameAccount ? (state.destination ?? INBOX) : INBOX,
        });
      });
      return { ok: true, username: context.username };
    },

    /**
     * Revokes the token where possible and always clears this browser.
     * @returns {Promise<{ revoked: boolean }>}
     */
    async disconnect() {
      const { connection } = await store.read();
      let revoked = true;
      if (connection?.token) {
        try {
          await clientFor({ ...connection, token: connection.token }).revoke();
        } catch (error) {
          revoked = error instanceof ApiError && error.kind === 'revoked';
        }
      }
      await exclusively(() => {
        generation += 1;
        return store.clear();
      });
      return { revoked };
    },
  };
}

