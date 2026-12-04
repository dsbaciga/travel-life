import { describe, it, expect } from 'vitest';
import { findChronicleNextUp } from '../chronicleNextUp';
import { testBlock } from '../../components/chronicle/__tests__/chronicleTestBlocks';

const at = (hhmm: string) => `2026-12-04T${hhmm}:00.000Z`;
const timed = (key: string, hhmm: string, extra = {}) =>
  testBlock(key, { time: at(hhmm), allDay: false, ...extra });

const museum = timed('activity-1', '09:00', { raw: { name: 'Museum', notes: null, cost: null, currency: null, start: at('09:00'), endTime: at('11:00') } });
const lunch = timed('activity-2', '12:00');
const dinner = timed('activity-3', '19:00');
const night = testBlock('lodging-4-staying', { allDay: true, time: null });
const blocks = [night, museum, lunch, dinner];

describe('findChronicleNextUp', () => {
  it('says nothing about a day that is not today', () => {
    expect(findChronicleNextUp(blocks, Date.parse(at('08:00')), false)).toEqual({ state: 'not-today' });
  });

  it('is the first timed item that has not ended, skipping all-day items', () => {
    const result = findChronicleNextUp(blocks, Date.parse(at('08:00')), true);
    expect(result).toMatchObject({ state: 'next', block: { key: 'activity-1' } });
  });

  it('keeps an item with an end time current until it ends', () => {
    expect(findChronicleNextUp(blocks, Date.parse(at('10:00')), true)).toMatchObject({ block: { key: 'activity-1' } });
    expect(findChronicleNextUp(blocks, Date.parse(at('11:30')), true)).toMatchObject({ block: { key: 'activity-2' } });
  });

  it('moves on once an item without an end time has started', () => {
    expect(findChronicleNextUp(blocks, Date.parse(at('12:30')), true)).toMatchObject({ block: { key: 'activity-3' } });
  });

  it('is done when everything has ended', () => {
    expect(findChronicleNextUp(blocks, Date.parse(at('21:00')), true)).toEqual({ state: 'done' });
  });

  it('reports a day with nothing timed', () => {
    expect(findChronicleNextUp([night], Date.parse(at('08:00')), true)).toEqual({ state: 'nothing-timed' });
    expect(findChronicleNextUp([], Date.parse(at('08:00')), true)).toEqual({ state: 'nothing-timed' });
  });
});
