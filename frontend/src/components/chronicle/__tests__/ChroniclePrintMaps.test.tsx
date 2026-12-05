/**
 * Chronicle print with maps
 *
 * Test cases:
 * - CPM-001: The Print menu offers "with maps" choices that pass withMaps to onPrint
 * - CPM-002: The plain choices still call onPrint with the scope alone
 * - CPM-003: A day's map has one pin per mapped item (a leg counts both ends) and is fetched eagerly
 * - CPM-004: No map for a day with nothing mapped, and none when maps are off
 * - CPM-005: The print dialog waits for the map images to load
 * - CPM-006: A map that fails to load does not block printing
 * - CPM-007: Printing with no maps opens the dialog at once
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChroniclePrintHost, { ChroniclePrintable } from '../ChroniclePrintable';
import ChroniclePrintMenu from '../ChroniclePrintMenu';
import { testBlock } from './chronicleTestBlocks';

const museum = testBlock('activity-1', {
  title: 'Museum',
  point: { latitude: 35.01, longitude: 139.7 },
});
const flight = testBlock('transportation-2', {
  entityType: 'transportation',
  title: 'Flight to Osaka',
  point: { latitude: 35.55, longitude: 139.78 },
  endPoint: { latitude: 34.43, longitude: 135.24 },
});
const nowhere = testBlock('activity-3', { title: 'Free time' });

const printable = (showMaps: boolean, blocks = [museum, flight]) => (
  <ChroniclePrintable
    tripTitle="Japan"
    tripTimezone="Asia/Tokyo"
    defaultCurrency="JPY"
    showMaps={showMaps}
    days={[
      { day: '2027-03-01', dayNumber: 1, blocks },
      { day: '2027-03-02', dayNumber: 2, blocks: [nowhere] },
    ]}
  />
);

describe('ChroniclePrintMenu with maps', () => {
  it('CPM-001: offers the with-maps choices', async () => {
    const user = userEvent.setup();
    const onPrint = vi.fn();
    render(<ChroniclePrintMenu dayLabel="Day 3" onPrint={onPrint} />);
    await user.click(screen.getByRole('button', { name: 'Print' }));
    await user.click(screen.getByRole('button', { name: 'This day with maps (Day 3)' }));
    expect(onPrint).toHaveBeenLastCalledWith('day', true);
    await user.click(screen.getByRole('button', { name: 'Print' }));
    await user.click(screen.getByRole('button', { name: 'Whole trip with maps' }));
    expect(onPrint).toHaveBeenLastCalledWith('trip', true);
  });

  it('CPM-002: the plain choices pass the scope alone', async () => {
    const user = userEvent.setup();
    const onPrint = vi.fn();
    render(<ChroniclePrintMenu dayLabel="Day 3" onPrint={onPrint} />);
    await user.click(screen.getByRole('button', { name: 'Print' }));
    await user.click(screen.getByRole('button', { name: 'Whole trip' }));
    expect(onPrint).toHaveBeenLastCalledWith('trip');
  });
});

describe('ChroniclePrintable maps', () => {
  it('CPM-003: draws one map per mapped day with a pin for each mapped item', () => {
    const { container } = render(printable(true));
    const maps = screen.getAllByTestId('print-day-map');
    expect(maps).toHaveLength(1);
    const img = maps[0].querySelector('img') as HTMLImageElement;
    // Museum, the leg's start and the leg's end.
    expect(img.src.match(/,red/g)).toHaveLength(3);
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.alt).toBe('Map of Day 1');
    expect(container.querySelectorAll('.print-mini-map-image')).toHaveLength(1);
  });

  it('CPM-004: no map without mapped items, or with maps off', () => {
    const { unmount } = render(printable(true, [nowhere]));
    expect(screen.queryByTestId('print-day-map')).toBeNull();
    unmount();
    render(printable(false));
    expect(screen.queryByTestId('print-day-map')).toBeNull();
  });
});

describe('ChroniclePrintHost map loading', () => {
  afterEach(() => vi.restoreAllMocks());

  const host = (showMaps: boolean) => (
    <ChroniclePrintHost
      tripTitle="Japan"
      tripTimezone="Asia/Tokyo"
      defaultCurrency="JPY"
      showMaps={showMaps}
      days={[{ day: '2027-03-01', dayNumber: 1, blocks: [museum] }]}
      onDone={vi.fn()}
    />
  );

  it('CPM-005: waits for the map images before opening the print dialog', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(host(true));
    const img = document.body.querySelector('.print-itinerary-wrapper img.print-mini-map-image') as HTMLImageElement;
    expect(img).not.toBeNull();
    // Give any early print a chance to happen: it must not.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(print).not.toHaveBeenCalled();
    act(() => {
      img.dispatchEvent(new Event('load'));
    });
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  });

  it('CPM-006: a map that fails to load does not block printing', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(host(true));
    const img = document.body.querySelector('.print-itinerary-wrapper img.print-mini-map-image') as HTMLImageElement;
    act(() => {
      img.dispatchEvent(new Event('error'));
    });
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  });

  it('CPM-007: with no maps the dialog opens straight away', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(host(false));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  });
});
