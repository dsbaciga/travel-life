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
  const { server, api } = client({ 'GET context': () => success({ username: 'dana', trips: TRIPS }) });

  assert.deepEqual(await api.getContext(), { username: 'dana', trips: TRIPS });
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
    const { api } = client({ 'POST links': () => reply(status, { status: 'error', message: 'x' }) });
    await assert.rejects(api.saveLink({ ...link, tripId }), { kind }, `${status}`);
  }
  assert.equal(errorForStatus(403).kind, 'server');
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
