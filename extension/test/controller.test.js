import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createController } from '../src/lib/controller.js';
import { ORIGIN, TOKEN, TRIPS, connected, fakeFetch, memoryStore, reply, success } from './helpers.js';

const JAPAN = { tripId: 7, title: 'Japan' };
const PAGE = { url: 'https://example.com/ramen', title: 'Ramen' };
const saved = () => success({ id: 1 }, 201);
const context = (trips = TRIPS, username = 'dana', userId = 1) => () => success({ userId, username, trips });

function setup({ state = connected(), routes = {}, ...options } = {}) {
  const store = memoryStore(state);
  const server = fakeFetch(routes);
  let ids = 0;
  const controller = createController({ store, fetchImpl: server.fetchImpl, newId: () => `id${(ids += 1)}`, ...options });
  return { store, server, controller };
}

test('saves to the Inbox until a trip is chosen', async () => {
  const { controller, server, store } = setup({ routes: { 'POST links': saved } });

  assert.deepEqual(await controller.save(PAGE), { ok: true, savedTo: 'Inbox' });
  assert.equal(server.calls[0].body.tripId, null);
  assert.deepEqual((await store.read()).unsaved, []);
});

test('saves every time to the remembered trip', async () => {
  const { controller, server, store } = setup({
    state: connected({ destination: JAPAN }),
    routes: { 'POST links': saved },
  });

  assert.deepEqual(await controller.save(PAGE), { ok: true, savedTo: 'Japan' });
  await controller.save({ url: 'https://example.com/link' });

  assert.deepEqual(server.calls.map((call) => call.body.tripId), [7, 7]);
  // A link save has no title, so the server reads it from the page.
  assert.equal('title' in server.calls[1].body, false);
  assert.deepEqual((await store.read()).destination, JAPAN);
});

test('sends nothing for a page that cannot be saved', async () => {
  const { controller, server } = setup();
  const result = await controller.save({ url: 'chrome://settings' });
  assert.equal(result.kind, 'unsupported_page');
  assert.equal(server.calls.length, 0);
});

test('keeps links found while offline and sends them on retry', async () => {
  const routes = {};
  const { controller, store } = setup({ state: connected({ destination: JAPAN }), routes });

  const first = await controller.save({ ...PAGE, notes: ' try the miso ' });
  await controller.save({ url: 'https://example.com/temple' });
  assert.equal(first.kind, 'unconfirmed');
  const { unsaved } = await store.read();
  assert.deepEqual(unsaved.map((item) => item.url), [PAGE.url, 'https://example.com/temple']);
  assert.equal(unsaved[0].notes, 'try the miso');
  assert.match(unsaved[0].message, /Lost the connection/);

  routes['POST links'] = saved;
  assert.deepEqual(await controller.retry(unsaved[0].id), { ok: true, savedTo: 'Japan' });
  assert.deepEqual((await store.read()).unsaved.map((item) => item.url), ['https://example.com/temple']);
});

test('saving a kept link again clears it', async () => {
  const routes = {};
  const { controller, store } = setup({ routes });
  await controller.save(PAGE);
  routes['POST links'] = saved;
  await controller.save(PAGE);
  assert.deepEqual((await store.read()).unsaved, []);
});

test('dismisses a kept link', async () => {
  const { controller, store } = setup();
  await controller.save(PAGE);
  await controller.dismiss('id1');
  assert.deepEqual((await store.read()).unsaved, []);
});

test('sends a double submit once', async () => {
  const { controller, server } = setup({ routes: { 'POST links': saved } });
  const results = await Promise.all([controller.save(PAGE), controller.save(PAGE)]);
  assert.equal(server.calls.length, 1);
  assert.deepEqual(results[0], results[1]);
});

test('keeps every link when several fail at once', async () => {
  const { controller, store } = setup();
  await Promise.all([1, 2, 3].map((n) => controller.save({ url: `https://example.com/${n}` })));
  assert.equal((await store.read()).unsaved.length, 3);
});

test('turns the connection off on 401 and keeps the remembered trip', async () => {
  const { controller, store } = setup({
    state: connected({ destination: JAPAN }),
    routes: { 'POST links': () => reply(401, { status: 'error' }) },
  });

  assert.equal((await controller.save(PAGE)).kind, 'revoked');

  const state = await store.read();
  assert.equal(state.connection.token, null);
  assert.deepEqual(state.destination, JAPAN);
  assert.equal(state.unsaved.length, 1);
  assert.equal((await controller.refresh()).kind, 'revoked');
});

test('keeps the choice when the trip disappears, and does not send elsewhere', async () => {
  const { controller, server, store } = setup({
    state: connected({ destination: JAPAN }),
    routes: { 'GET context': context([TRIPS[1]]), 'POST links': saved },
  });

  assert.deepEqual(await controller.refresh(), { ok: true });
  assert.deepEqual((await store.read()).destination, JAPAN);

  assert.equal((await controller.save(PAGE)).kind, 'trip_unavailable');
  assert.equal(server.calls.filter((call) => call.method === 'POST').length, 0);

  // The person picks somewhere else for the kept link.
  const result = await controller.retry('id1', { tripId: 9, title: 'Japan' });
  assert.equal(result.ok, true);
  assert.equal(server.calls.at(-1).body.tripId, 9);
});

test('refreshes the trips when the server says one is gone', async () => {
  const { controller, store } = setup({
    state: connected({ destination: JAPAN }),
    routes: { 'GET context': context([]), 'POST links': () => reply(404, { status: 'error' }) },
  });

  assert.equal((await controller.save(PAGE)).kind, 'trip_unavailable');
  assert.deepEqual((await store.read()).trips, []);
  assert.deepEqual((await store.read()).destination, JAPAN);
});

test('keeps the trips and the choice when a refresh fails', async () => {
  const { controller, store } = setup({ state: connected({ destination: JAPAN }) });
  assert.equal((await controller.refresh()).kind, 'offline');
  const state = await store.read();
  assert.deepEqual(state.trips, TRIPS);
  assert.deepEqual(state.destination, JAPAN);
});

test('follows a renamed trip', async () => {
  const { controller, store } = setup({
    state: connected({ destination: JAPAN }),
    routes: { 'GET context': context([{ ...TRIPS[0], title: 'Japan in spring' }]) },
  });
  await controller.refresh();
  assert.deepEqual((await store.read()).destination, { tripId: 7, title: 'Japan in spring' });
});

test('says when Chrome has taken the server access away', async () => {
  const { controller } = setup({ hasPermission: async () => false });
  assert.equal((await controller.save(PAGE)).kind, 'no_permission');
});

test('keeps a link found before connecting', async () => {
  const { controller, store } = setup({ state: {} });
  assert.equal((await controller.save(PAGE)).kind, 'not_connected');
  assert.equal((await store.read()).unsaved.length, 1);
});

test('stores a connection only after the server accepts it', async () => {
  const bad = setup({ state: {}, routes: { 'GET context': () => reply(401, { status: 'error' }) } });
  const refused = await bad.controller.connect({ origin: ORIGIN, token: TOKEN });
  assert.match(refused.message, /doesn't work any more/);
  assert.deepEqual(await bad.store.read(), {});

  const good = setup({ state: {}, routes: { 'GET context': context() } });
  assert.deepEqual(await good.controller.connect({ origin: ORIGIN, token: TOKEN }), { ok: true, username: 'dana' });
  const state = await good.store.read();
  assert.equal(state.connection.token, TOKEN);
  assert.deepEqual(state.destination, { tripId: null, title: null });
});

test('keeps the trip on reconnecting, but not for another account', async () => {
  for (const [username, userId, expected] of [
    ['dana', 1, 7],
    ['dana-renamed', 1, 7],
    ['dana', 2, null],
  ]) {
    const { controller, store } = setup({
      state: connected({ destination: JAPAN, connection: { origin: ORIGIN, userId: 1, username: 'dana', token: null } }),
      routes: { 'GET context': context(TRIPS, username, userId) },
    });
    await controller.connect({ origin: ORIGIN, token: TOKEN });
    assert.equal((await store.read()).destination.tripId, expected, username);
  }
});

for (const [name, state] of [
  ['trip', connected({ destination: JAPAN })],
  ['Inbox', connected()],
]) {
  test(`never sends a kept ${name} link to another account unless it is moved there`, async () => {
    const routes = {};
    const { controller, server, store } = setup({ state, routes });
    await controller.save(PAGE);
    routes['GET context'] = context(TRIPS, 'sam', 2);
    routes['POST links'] = saved;
    await controller.connect({ origin: 'https://other.example', token: TOKEN });
    const sentToOther = () => server.calls.filter((call) => call.method === 'POST' && call.url.includes('other')).length;

    assert.equal((await controller.retry('id1')).kind, 'other_account');
    assert.equal(sentToOther(), 0);
    assert.equal((await store.read()).unsaved.length, 1);

    assert.equal((await controller.retry('id1', { tripId: null, title: null })).ok, true);
    assert.equal(sentToOther(), 1);
    assert.deepEqual((await store.read()).unsaved, []);
  });
}

test('sends a link kept before any account was connected', async () => {
  const routes = {};
  const { controller } = setup({ state: {}, routes });
  assert.equal((await controller.save(PAGE)).kind, 'not_connected');
  routes['GET context'] = context();
  routes['POST links'] = saved;
  await controller.connect({ origin: ORIGIN, token: TOKEN });
  assert.equal((await controller.retry('id1')).ok, true);
});

test('always clears this browser on disconnect', async () => {
  const online = setup({ routes: { 'DELETE connection': () => success(null) } });
  assert.deepEqual(await online.controller.disconnect(), { revoked: true });
  assert.deepEqual(await online.store.read(), {});

  const offline = setup();
  assert.deepEqual(await offline.controller.disconnect(), { revoked: false });
  assert.deepEqual(await offline.store.read(), {});
});

/** A store whose next read can be held open, to interleave two changes. */
function gatedStore(state) {
  const store = memoryStore(state);
  let gate = null;
  return {
    ...store,
    hold() {
      let release;
      gate = new Promise((resolve) => (release = resolve));
      return release;
    },
    async read() {
      const data = await store.read();
      const waiting = gate;
      gate = null;
      await waiting;
      return data;
    },
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('a refresh cannot write an older choice over a newer one', async () => {
  const store = gatedStore(connected({ destination: JAPAN }));
  let release;
  const server = fakeFetch({
    'GET context': () => {
      release = store.hold();
      return context()();
    },
  });
  const controller = createController({ store, fetchImpl: server.fetchImpl });

  const refreshing = controller.refresh();
  while (!release) await tick();
  await tick();
  // The refresh has read "Japan" and not yet written.
  const choosing = controller.setDestination({ tripId: 9, title: 'Japan' });
  release();
  await Promise.all([refreshing, choosing]);

  assert.equal((await store.read()).destination.tripId, 9);
});

test('a save made straight after choosing uses the new choice', async () => {
  const { controller, server } = setup({ state: connected({ destination: JAPAN }), routes: { 'POST links': saved } });
  const choosing = controller.setDestination({ tripId: 9, title: 'Japan' });
  const saving = controller.save(PAGE);
  await Promise.all([choosing, saving]);
  assert.equal(server.calls[0].body.tripId, 9);
});

test('an explicit destination beats the remembered one and does not change it', async () => {
  const { controller, server, store } = setup({ state: connected({ destination: JAPAN }), routes: { 'POST links': saved } });
  await controller.save({ ...PAGE, destination: { tripId: null, title: null } });
  assert.equal(server.calls[0].body.tripId, null);
  assert.deepEqual((await store.read()).destination, JAPAN);
});

test('sends the note', async () => {
  const { controller, server } = setup({ routes: { 'POST links': saved } });
  await controller.save({ ...PAGE, notes: 'Go early' });
  assert.equal(server.calls[0].body.notes, 'Go early');
});

test('a second save with a note does not share a request without it', async () => {
  const { controller, server } = setup({ routes: { 'POST links': saved } });
  await Promise.all([controller.save(PAGE), controller.save({ ...PAGE, notes: 'Go early' })]);
  assert.deepEqual(server.calls.map((call) => call.body.notes), [undefined, 'Go early']);
});

test('saving the page again without the note does not lose a kept note', async () => {
  const routes = {};
  const { controller, store } = setup({ routes });
  await controller.save({ ...PAGE, notes: 'Go early' });
  await controller.save(PAGE);
  assert.ok((await store.read()).unsaved.some((item) => item.notes === 'Go early'), 'kept while failing');

  routes['POST links'] = saved;
  await controller.save(PAGE);
  assert.deepEqual((await store.read()).unsaved.map((item) => item.notes), ['Go early']);
  await controller.save({ ...PAGE, notes: 'Go early' });
  assert.deepEqual((await store.read()).unsaved, []);
});

test('stores a link before the request goes out', async () => {
  const store = memoryStore(connected());
  let atRequest;
  const server = fakeFetch({
    'POST links': async () => {
      atRequest = (await store.read()).unsaved;
      return saved();
    },
  });
  await createController({ store, fetchImpl: server.fetchImpl }).save({ ...PAGE, notes: 'n' });
  assert.deepEqual(atRequest.map((item) => [item.url, item.notes, item.message]), [[PAGE.url, 'n', null]]);
});

test('refuses a new link when the list is full, and drops none', async () => {
  const { controller, server, store } = setup();
  for (let i = 0; i < 50; i += 1) await controller.save({ url: `https://example.com/${i}` });

  const result = await controller.save({ url: 'https://example.com/one-too-many' });

  assert.equal(result.kind, 'full');
  assert.match(result.message, /50 links/);
  assert.equal(server.calls.length, 50);
  const { unsaved } = await store.read();
  assert.equal(unsaved.length, 50);
  assert.equal(unsaved[0].url, 'https://example.com/0');
});

test('a save in flight during Disconnect writes nothing back', async () => {
  let answer;
  const { controller, store } = setup({
    routes: {
      'POST links': () => new Promise((resolve) => (answer = resolve)),
      'DELETE connection': () => success(null),
    },
  });
  const saving = controller.save(PAGE);
  while (!answer) await tick();
  await controller.disconnect();
  answer(reply(500, ''));
  await saving;

  assert.deepEqual(await store.read(), {});
});

test('a 401 while refreshing turns the connection off', async () => {
  const { controller, store } = setup({ routes: { 'GET context': () => reply(401, { status: 'error' }) } });
  assert.equal((await controller.refresh()).kind, 'revoked');
  assert.equal((await store.read()).connection.token, null);
});

for (const [name, answer] of [
  ['refresh', context([])],
  ['401', () => reply(401, { status: 'error' })],
]) {
  test(`a late ${name} from an old connection leaves the new one alone`, async () => {
    let release;
    const { controller, store } = setup({
      state: connected({ destination: JAPAN }),
      routes: { 'GET context': () => new Promise((resolve) => (release = () => resolve(answer()))) },
    });
    const refreshing = controller.refresh();
    while (!release) await tick();
    const newer = { ...connected().connection, token: `tlx_${'b'.repeat(64)}` };
    await store.write({ connection: newer });
    release();
    await refreshing;

    assert.deepEqual((await store.read()).connection, newer);
    assert.deepEqual((await store.read()).trips, TRIPS);
  });
}

test("a proxy's 401 keeps the token", async () => {
  const { controller, store } = setup({ routes: { 'POST links': () => reply(401, '<html>Sign in</html>') } });
  assert.equal((await controller.save(PAGE)).kind, 'server');
  assert.equal((await store.read()).connection.token, TOKEN);
});
