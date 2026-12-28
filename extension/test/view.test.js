import assert from 'node:assert/strict';
import { test } from 'node:test';
import { destinationSelect, failureStatus, keptLinks, optionsView } from '../src/lib/view.js';
import { connected } from './helpers.js';

const entry = (extra) => ({
  id: 'x',
  url: 'https://example.com/',
  tripId: null,
  tripTitle: null,
  account: null,
  message: 'why',
  at: 0,
  ...extra,
});

test('offers the Inbox and the trips', () => {
  const { options, value, note } = destinationSelect(connected({ destination: { tripId: 7, title: 'Japan' } }));
  assert.deepEqual(options.map((option) => option.value), ['inbox', '7', '9']);
  assert.equal(value, '7');
  assert.equal(note, '');
});

test('asks again when the remembered trip has gone', () => {
  const { options, value, note } = destinationSelect(connected({ destination: { tripId: 3, title: 'Peru' } }));
  assert.equal(value, '');
  assert.equal(options[0].value, '');
  assert.match(note, /Peru.*isn't available/);
});

test('shows a kept link with its note and the right action', () => {
  const peru = { tripId: 3, tripTitle: 'Peru', account: 'https://travel.example|1' };
  const [gone, plain] = keptLinks(
    connected({ unsaved: [entry({ id: 'a', notes: 'Go early' }), entry({ id: 'b', ...peru })] }),
    0,
  );
  assert.equal(plain.note, 'Note: Go early');
  assert.deepEqual(plain.retry, { label: 'Try again' });
  assert.equal(gone.retry.label, 'Save to Inbox');
});

test('offers no retry while disconnected', () => {
  assert.equal(keptLinks({ unsaved: [entry()] }, 0)[0].retry, null);
});

test('says whether a failed save was kept', () => {
  assert.match(failureStatus({ kind: 'server', message: 'm' }), /kept below/);
  assert.equal(failureStatus({ kind: 'full', message: 'Full' }), 'Full');
  assert.equal(failureStatus({ kind: 'revoked', message: 'm' }), '');
});

test('offers to allow access without giving anything up', () => {
  assert.equal(optionsView(connected(), false, 0).needsAccess, true);
  assert.equal(optionsView(connected(), true, 0).needsAccess, false);
  assert.equal(optionsView({}, false, 0).needsAccess, false);
  assert.match(optionsView(connected({ unsaved: [entry()] }), true, 0).warning, /1 link/);
});
