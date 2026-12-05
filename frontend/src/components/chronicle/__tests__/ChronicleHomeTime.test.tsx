/**
 * Chronicle home time
 *
 * Test cases:
 * - CHT-001: homeTimeFor gives the home clock's time and zone for a block in another zone
 * - CHT-002: homeTimeFor is null with no home zone, the same zone, or an equal clock
 * - CHT-003: tripHasTimesAwayFromHome is false only when the trip and every item are in the home zone
 * - CHT-004: A block row shows its home time under its own time when a home zone is set
 * - CHT-005: A block row shows no home time when the toggle is off, or the zones match
 * - CHT-006: The whole-trip stream shows home times too
 * - CHT-007: useShowHomeTime remembers the choice per user
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { installMemoryLocalStorage } from '../../../test/memoryStorage';
import { render, screen, within, renderHook, act } from '@testing-library/react';
import { homeTimeFor, tripHasTimesAwayFromHome } from '../../../utils/chronicleHomeTime';
import ChronicleBlockRow from '../ChronicleBlockRow';
import ChronicleTripStream from '../ChronicleTripStream';
import { homeTimeStorageKey, useShowHomeTime } from '../useShowHomeTime';
import { testBlock } from './chronicleTestBlocks';

// 10:00 in Tokyo on 1 March is 5:00 PM on 28 February in Los Angeles (PST).
const TOKYO_10AM = '2027-03-01T01:00:00.000Z';
const tokyoMuseum = testBlock('activity-1', {
  title: 'Museum',
  time: TOKYO_10AM,
  allDay: false,
  timezone: 'Asia/Tokyo',
});

describe('homeTimeFor', () => {
  it('CHT-001: shows the time and zone on the home clock', () => {
    expect(homeTimeFor(TOKYO_10AM, 'Asia/Tokyo', 'America/Los_Angeles')).toEqual({ time: '5:00 PM', zone: 'PST' });
  });

  it('CHT-002: has nothing to add without a home zone, in the home zone, or on an equal clock', () => {
    expect(homeTimeFor(TOKYO_10AM, 'Asia/Tokyo', null)).toBeNull();
    expect(homeTimeFor(null, 'Asia/Tokyo', 'America/Los_Angeles')).toBeNull();
    expect(homeTimeFor(TOKYO_10AM, 'America/Los_Angeles', 'America/Los_Angeles')).toBeNull();
    // Two names for the same clock read the same, so a second line would say nothing new.
    expect(homeTimeFor(TOKYO_10AM, 'Asia/Tokyo', 'Asia/Seoul')).toBeNull();
  });
});

describe('tripHasTimesAwayFromHome', () => {
  it('CHT-003: is false only when everything is in the home zone', () => {
    expect(tripHasTimesAwayFromHome('Asia/Tokyo', 'Asia/Tokyo', ['Asia/Tokyo', null, undefined])).toBe(false);
    expect(tripHasTimesAwayFromHome('Asia/Tokyo', 'Asia/Tokyo', [])).toBe(false);
    expect(tripHasTimesAwayFromHome('America/Los_Angeles', 'Asia/Tokyo', [])).toBe(true);
    // The trip is at home, but one item is not (a flight out of the zone).
    expect(tripHasTimesAwayFromHome('Asia/Tokyo', 'Asia/Tokyo', ['Asia/Tokyo', 'Europe/Paris'])).toBe(true);
  });
});

describe('ChronicleBlockRow home time', () => {
  const row = (homeTimezone: string | null | undefined) =>
    render(
      <ChronicleBlockRow
        block={tokyoMuseum}
        dayKey="2027-03-01"
        isSelected={false}
        displayCurrency="JPY"
        tripTimezone="Asia/Tokyo"
        homeTimezone={homeTimezone}
        onClick={() => {}}
      />
    );

  it('CHT-004: shows the home time, muted, under the item time', () => {
    row('America/Los_Angeles');
    expect(screen.getByText('10:00 AM')).toBeInTheDocument();
    const home = screen.getByTestId('home-time');
    expect(home).toHaveTextContent('Home time: 5:00 PM PST');
  });

  it('CHT-005: shows nothing extra when off, or when the zones match', () => {
    const { unmount } = row(null);
    expect(screen.queryByTestId('home-time')).toBeNull();
    unmount();
    row('Asia/Tokyo');
    expect(screen.queryByTestId('home-time')).toBeNull();
  });
});

describe('ChronicleTripStream home time', () => {
  it('CHT-006: carries the home zone to every row', () => {
    render(
      <ChronicleTripStream
        days={['2027-03-01']}
        blocksByDay={new Map([['2027-03-01', [tokyoMuseum]]])}
        overlapsByDay={new Map()}
        todayKey={null}
        selectedDay="2027-03-01"
        selectedKey={null}
        displayCurrency="JPY"
        tripTimezone="Asia/Tokyo"
        homeTimezone="America/Los_Angeles"
        inlineInspectKey={null}
        renderInspector={() => null}
        onSelectBlock={() => {}}
      />
    );
    const day = screen.getByTestId('trip-day-2027-03-01');
    expect(within(day).getByTestId('home-time')).toHaveTextContent('5:00 PM PST');
  });
});

describe('useShowHomeTime', () => {
  beforeEach(() => installMemoryLocalStorage());

  it('CHT-007: starts off, remembers the choice and keeps users apart', () => {
    const first = renderHook(() => useShowHomeTime(1));
    expect(first.result.current[0]).toBe(false);
    act(() => first.result.current[1](true));
    expect(first.result.current[0]).toBe(true);
    expect(localStorage.getItem(homeTimeStorageKey(1))).toBe('1');
    first.unmount();

    // Back again: still on. Another user: off.
    expect(renderHook(() => useShowHomeTime(1)).result.current[0]).toBe(true);
    expect(renderHook(() => useShowHomeTime(2)).result.current[0]).toBe(false);

    const again = renderHook(() => useShowHomeTime(1));
    act(() => again.result.current[1](false));
    expect(localStorage.getItem(homeTimeStorageKey(1))).toBe('0');
    expect(renderHook(() => useShowHomeTime(1)).result.current[0]).toBe(false);
  });
});
