import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromeStore } from '../src/lib/chromeStore.js';
import { chromeStub } from './chromeStub.js';
import { connected } from './helpers.js';

test('writes, reads back and clears every key', async () => {
  const stub = chromeStub({ unrelated: 1 });
  globalThis.chrome = stub.chrome;
  const state = { ...connected(), destination: { tripId: 7, title: 'Japan' }, unsaved: [{ id: '1' }] };
  assert.deepEqual(Object.keys(state).sort(), ['connection', 'destination', 'trips', 'unsaved']);

  for (const [key, value] of Object.entries(state)) await chromeStore.write({ [key]: value });
  assert.deepEqual(await chromeStore.read(), state);

  await chromeStore.clear();
  assert.deepEqual(await chromeStore.read(), {});
  assert.deepEqual(stub.data(), { unrelated: 1 });
});
