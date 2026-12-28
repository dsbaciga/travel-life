import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_UNSAVED, STALE_MS, removeById, upsert, visibleUnsaved } from '../src/lib/unsaved.js';

const entry = (id, extra) => ({ id, url: `https://example.com/${id}`, tripId: null, account: 'a', message: 'no', at: 0, ...extra });

test('keeps several failed links and replaces a repeat of one', () => {
  let list = upsert(upsert([], entry('1')), entry('2'));
  list = upsert(list, entry('3', { url: 'https://example.com/1' }));
  assert.deepEqual(list.map((item) => item.id), ['2', '3']);
  assert.deepEqual(removeById(list, '2').map((item) => item.id), ['3']);
});

test('keeps the same address for two destinations', () => {
  const list = upsert([entry('1')], entry('2', { url: 'https://example.com/1', tripId: 7 }));
  assert.equal(list.length, 2);
});

test('is bounded', () => {
  let list = [];
  for (let i = 0; i < MAX_UNSAVED + 5; i += 1) list = upsert(list, entry(String(i)));
  assert.equal(list.length, MAX_UNSAVED);
});

test('shows a send only once it has clearly been interrupted', () => {
  const list = [entry('1', { message: null, at: 1000 })];
  assert.deepEqual(visibleUnsaved(list, 2000), []);
  assert.match(visibleUnsaved(list, 1000 + STALE_MS)[0].message, /may not have been saved/);
});
