import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  INBOX,
  destinationFromValue,
  formatDates,
  hasTrip,
  menuTitle,
  tripLabel,
  valueOfDestination,
} from '../src/lib/destination.js';
import { TRIPS } from './helpers.js';

test('turns a choice into a destination and back', () => {
  assert.deepEqual(destinationFromValue('inbox', TRIPS), INBOX);
  assert.deepEqual(destinationFromValue('7', TRIPS), { tripId: 7, title: 'Japan' });
  assert.equal(destinationFromValue('404', TRIPS), null);
  assert.equal(valueOfDestination(INBOX), 'inbox');
  assert.equal(valueOfDestination({ tripId: 7, title: 'Japan' }), '7');
});

test('knows when the remembered trip has gone', () => {
  assert.equal(hasTrip(null, []), true);
  assert.equal(hasTrip(7, TRIPS), true);
  assert.equal(hasTrip(8, TRIPS), false);
});

test('tells trips with the same name apart', () => {
  assert.match(tripLabel(TRIPS[0], 'en-GB'), /^Japan \(3.*17 Apr 2027\)$/);
  assert.equal(tripLabel(TRIPS[1], 'en-GB'), 'Japan (Dream)');
  const long = { ...TRIPS[0], title: 'Japan in cherry blossom season' };
  assert.match(tripLabel(long, 'en-GB'), /^Japan in cherry blossom… \(3.*2027\)$/);
});

test('keeps calendar dates on their own day', () => {
  assert.equal(formatDates('2027-01-01', null, 'en-GB'), '1 Jan 2027');
  assert.equal(formatDates(null, '2027-12-31', 'en-GB'), '31 Dec 2027');
  assert.equal(formatDates(null, null), '');
});

test('names the destination in the right-click menu', () => {
  assert.equal(menuTitle('page', INBOX, TRIPS), 'Save page to Travel Life (Inbox)');
  assert.equal(menuTitle('link', { tripId: 7, title: 'Japan' }, TRIPS), 'Save link to Travel Life (Japan)');
  assert.equal(menuTitle('page', { tripId: 8, title: 'Peru' }, TRIPS), 'Save page to Travel Life (choose a trip first)');
  const long = menuTitle('page', { tripId: 7, title: `%s ${'x'.repeat(60)}` }, TRIPS);
  assert.ok(long.length < 75 && !long.includes('%s') && long.endsWith('…)'));
});
