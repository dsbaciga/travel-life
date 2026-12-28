import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '../src/lib/api.js';
import { errorForStatus } from '../src/lib/errors.js';
import { ORIGIN, TOKEN, TRIPS, fakeFetch, reply, success } from './helpers.js';

const client = (routes, options) => {
  const server = fakeFetch(routes);
  return { server, api: createClient({ origin: ORIGIN, token: TOKEN, fetchImpl: server.fetchImpl, ...options }) };
};
const link = { url: 'https://example.com/a', tripId: null };

test('sends the token and never the cookie', async () => {
  const { server, api } = client({ 'GET context': () => success({ userId: 1, username: 'dana', trips: TRIPS }) });

  assert.deepEqual(await api.getContext(), { userId: 1, username: 'dana', trips: TRIPS });
  const [call] = server.calls;
  assert.equal(call.url, `${ORIGIN}/api/browser-extension/context`);
  assert.equal(call.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(call.credentials, 'omit');
  assert.ok(call.signal instanceof AbortSignal);
});

test('posts a link and revokes the connection', async () => {
  const { server, api } = client({
    'POST links': () => success({ id: 1 }, 201),
    'DELETE connection': () => new Response(null, { status: 204 }),
  });

  await api.saveLink({ ...link, title: 'A page' });
  await api.revoke();

  assert.equal(server.calls[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(server.calls[0].body, { ...link, title: 'A page' });
  assert.equal(server.calls[1].method, 'DELETE');
});

test('does not count a page from something else as saved', async () => {
  for (const body of ['<html>Sign in</html>', '{"status":"error"}', '{}']) {
    const { api } = client({ 'POST links': () => reply(200, body) });
    await assert.rejects(api.saveLink(link), { kind: 'server' }, body);
  }
});

const OWN = { status: 'error', message: 'x' };

test('maps failures to something a person can act on', async () => {
  const cases = [
    [400, null, 'invalid_url'],
    [401, null, 'revoked'],
    [403, 7, 'trip_unavailable'],
    [404, 7, 'trip_unavailable'],
    [404, null, 'outdated_server'],
    [500, null, 'server'],
  ];
  for (const [status, tripId, kind] of cases) {
    const { api } = client({ 'POST links': () => reply(status, OWN) });
    await assert.rejects(api.saveLink({ ...link, tripId }), { kind }, `${status}`);
  }
  assert.equal(errorForStatus(403, { body: JSON.stringify(OWN) }).kind, 'server');
});

test("does not take a proxy's refusal for Travel Life's", async () => {
  for (const status of [401, 403, 404]) {
    for (const body of ['<html>Sign in</html>', '', '{"message":"Unauthorized"}']) {
      const { api } = client({ 'POST links': () => reply(status, body) });
      await assert.rejects(api.saveLink({ ...link, tripId: 7 }), { kind: 'server' }, `${status} ${body}`);
    }
  }
});

test('knows a server from before the extension by its missing route', async () => {
  const page = (method, path) => `<!DOCTYPE html><pre>Cannot ${method} /api/browser-extension/${path}</pre>`;
  const { api } = client({
    'GET context': () => reply(404, page('GET', 'context')),
    'POST links': () => reply(404, page('POST', 'links')),
  });
  await assert.rejects(api.getContext(), { kind: 'outdated_server' });
  await assert.rejects(api.saveLink({ ...link, tripId: 7 }), { kind: 'outdated_server' });
});

test('is not sure a link was lost when the answer is', async () => {
  for (const status of [502, 504]) {
    const { api } = client({ 'POST links': () => reply(status, 'Bad gateway'), 'GET context': () => reply(status, '') });
    await assert.rejects(api.saveLink(link), { kind: 'unconfirmed' }, `${status}`);
    await assert.rejects(api.getContext(), { kind: 'server' });
  }
  // The connection drops after the request has gone.
  const dropped = client({
    'POST links': () => {
      throw new TypeError('Failed to fetch');
    },
  });
  await assert.rejects(dropped.api.saveLink(link), { kind: 'unconfirmed', message: /Check Travel Life/ });
  const unreadable = client({
    'POST links': () => ({ ok: true, status: 201, text: () => Promise.reject(new TypeError('network error')) }),
  });
  await assert.rejects(unreadable.api.saveLink(link), { kind: 'unconfirmed' });
});

test('requires the user id', async () => {
  const { api } = client({ 'GET context': () => success({ username: 'dana', trips: [] }) });
  await assert.rejects(api.getContext(), { kind: 'server' });
});

test('copes with a rate limit answered in plain text', async () => {
  const { api } = client({ 'POST links': () => reply(429, 'Too many requests.') });
  await assert.rejects(api.saveLink(link), { kind: 'rate_limited' });
});

test('reports an unreachable server and a slow one differently', async () => {
  await assert.rejects(client({}).api.getContext(), { kind: 'offline' });

  const slow = createClient({
    origin: ORIGIN,
    token: TOKEN,
    timeoutMs: 5,
    fetchImpl: (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        const keepAlive = setTimeout(() => {}, 1000);
        signal.addEventListener('abort', () => {
          clearTimeout(keepAlive);
          reject(signal.reason);
        });
      }),
  });
  await assert.rejects(slow.getContext(), { kind: 'timeout' });
});

test('sends nothing when the browser knows it is offline', async (t) => {
  Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true });
  t.after(() => delete globalThis.navigator.onLine);
  const { server, api } = client({ 'POST links': () => success({ id: 1 }, 201) });
  await assert.rejects(api.saveLink(link), { kind: 'offline', message: /Can't reach your server/ });
  assert.equal(server.calls.length, 0);
});
