import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromeStub, until } from './chromeStub.js';
import { ORIGIN, TRIPS, connected, reply, success } from './helpers.js';

const JAPAN = { tripId: 7, title: 'Japan' };
let instance = 0;

/** Starts a fresh service worker over its own fake browser and server. */
async function start(t, state = connected({ destination: JAPAN }), answer = () => success({ id: 1 }, 201)) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stub = chromeStub(state);
  const calls = [];
  const server = { answer };
  globalThis.chrome = stub.chrome;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const path = new URL(url).pathname.split('/').pop();
    calls.push({ path, body: init.body && JSON.parse(init.body) });
    if (path === 'context') return success({ userId: 1, username: 'dana', trips: TRIPS });
    return server.answer();
  });
  await import(`../src/background.js?${(instance += 1)}`);
  t.mock.timers.reset();
  const posts = () => calls.filter((call) => call.path === 'links').map((call) => call.body);
  return { ...stub, calls, posts, server };
}

/** Sends a message the way the popup does, and waits for the reply. */
function message(worker, body, sender = { id: 'self' }) {
  return new Promise((resolve) => {
    const [keptOpen] = worker.chrome.runtime.onMessage.dispatch(body, sender, resolve);
    if (!keptOpen) resolve('closed');
    else assert.equal(keptOpen, true);
  });
}

const PAGE_CLICK = [
  { menuItemId: 'save-page', pageUrl: 'https://example.com/page', linkUrl: 'https://example.com/no' },
  { url: 'https://example.com/tab', title: 'Tab title' },
];

test('right-click saves the page address, or the link address without a title', async (t) => {
  const worker = await start(t);
  worker.chrome.contextMenus.onClicked.dispatch(...PAGE_CLICK);
  await until(() => worker.posts().length === 1);
  worker.chrome.contextMenus.onClicked.dispatch(
    { menuItemId: 'save-link', pageUrl: 'https://example.com/page', linkUrl: 'https://example.com/link' },
    { title: 'Tab title' },
  );
  await until(() => worker.posts().length === 2);

  assert.deepEqual(worker.posts(), [
    { url: 'https://example.com/page', tripId: 7, title: 'Tab title' },
    { url: 'https://example.com/link', tripId: 7 },
  ]);
});

test('the shortcut saves the current page, and nothing else does', async (t) => {
  const worker = await start(t);
  worker.chrome.commands.onCommand.dispatch('something-else', { url: 'https://example.com/no' });
  worker.chrome.commands.onCommand.dispatch('save-page', { url: 'https://example.com/cmd', title: 'Cmd' });
  await until(() => worker.posts().length === 1);
  assert.deepEqual(worker.posts()[0], { url: 'https://example.com/cmd', tripId: 7, title: 'Cmd' });
});

test('refreshes the trips after a quick save', async (t) => {
  const worker = await start(t);
  worker.chrome.contextMenus.onClicked.dispatch(...PAGE_CLICK);
  await until(() => worker.calls.map((call) => call.path).join() === 'links,context');
});

test('ticks a success, then clears', async (t) => {
  const worker = await start(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  worker.chrome.contextMenus.onClicked.dispatch(...PAGE_CLICK);
  for (let i = 0; i < 50 && worker.badge.text !== '✓'; i += 1) await new Promise(setImmediate);
  assert.equal(worker.badge.text, '✓');
  assert.equal(worker.badge.title, 'Saved to Japan');
  t.mock.timers.tick(4000);
  for (let i = 0; i < 50 && worker.badge.text !== ''; i += 1) await new Promise(setImmediate);
  assert.equal(worker.badge.text, '');
});

test('keeps "!" while links are waiting, past the flash and a tick', async (t) => {
  const worker = await start(t);
  worker.server.answer = () => reply(500, '');
  // A popup save: no flash, the badge comes from what is stored.
  const result = await message(worker, { type: 'save', request: { url: 'https://example.com/a' } });
  assert.equal(result.ok, false);
  await until(() => worker.badge.text === '!');
  assert.equal(worker.badge.title, "1 link isn't saved yet");

  worker.server.answer = () => success({ id: 1 }, 201);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  worker.chrome.commands.onCommand.dispatch('save-page', { url: 'https://example.com/b' });
  for (let i = 0; i < 50 && worker.badge.text !== '✓'; i += 1) await new Promise(setImmediate);
  assert.equal(worker.badge.text, '✓');
  t.mock.timers.tick(4000);
  for (let i = 0; i < 50 && worker.badge.text !== '!'; i += 1) await new Promise(setImmediate);
  assert.equal(worker.badge.text, '!');
  t.mock.timers.reset();

  const [kept] = worker.data().unsaved;
  await message(worker, { type: 'dismiss', id: kept.id });
  await until(() => worker.badge.text === '');
});

test('restores the "!" when the worker starts again', async (t) => {
  const entry = { id: 'x', url: 'https://example.com/', tripId: null, tripTitle: null, account: null, message: 'no', at: 0 };
  const worker = await start(t, connected({ unsaved: [entry] }));
  await until(() => worker.badge.text === '!');
});

test('answers messages asynchronously and ignores strangers', async (t) => {
  const worker = await start(t);
  assert.equal(await message(worker, { type: 'unknown' }), 'closed');
  assert.equal(await message(worker, { type: 'refresh' }, { id: 'other' }), 'closed');
  assert.deepEqual(await message(worker, { type: 'refresh' }), { ok: true });
  await message(worker, { type: 'setDestination', destination: { tripId: null, title: null } });
  assert.equal(worker.data().destination.tripId, null);
});

test('names the destination in both menus', async (t) => {
  const worker = await start(t, { connection: { origin: ORIGIN, userId: 1, username: 'dana', token: 't' }, trips: TRIPS });
  worker.chrome.runtime.onInstalled.dispatch();
  await until(() => worker.menus.get('save-link')?.title.endsWith('(Inbox)'));
  await message(worker, { type: 'setDestination', destination: JAPAN });
  await until(() => worker.menus.get('save-page').title === 'Save page to Travel Life (Japan)');
});
