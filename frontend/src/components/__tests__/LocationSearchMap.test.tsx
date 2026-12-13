/**
 * LocationSearchMap - place search above the map
 *
 * Test cases:
 * - LSM-001: No "No places match" line while the search is still debouncing
 * - LSM-002: The line shows after a search for the current text found nothing
 * - LSM-003: A failed search shows the toast and no "No places match" line
 * - LSM-004: Editing the query hides the line again and a late answer for the old text is ignored
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const h = vi.hoisted(() => ({
  searchPlaces: vi.fn(),
  reverseGeocode: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children?: React.ReactNode }) => <div data-testid="map">{children}</div>,
  TileLayer: () => null,
  Marker: () => null,
  useMapEvents: () => null,
  useMap: () => ({}),
}));
vi.mock('../../utils/mapUtils', () => ({}));
vi.mock('../map/MapUnmountGuard', () => ({ default: () => null }));
vi.mock('../../hooks/useMapTiles', () => ({
  useMapTiles: () => ({ url: 'tiles', attribution: '', maxZoom: 18 }),
}));
vi.mock('../../services/geocoding.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/geocoding.service')>();
  return { ...actual, default: { searchPlaces: h.searchPlaces, reverseGeocode: h.reverseGeocode } };
});
vi.mock('react-hot-toast', () => ({ default: { error: h.toastError, success: vi.fn() } }));

import LocationSearchMap from '../LocationSearchMap';

const NO_MATCH = /No places match/;

const type = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText(/Search for a place/), { target: { value } });

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('LocationSearchMap', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('LSM-001: says nothing about matches while the search is still debouncing', async () => {
    h.searchPlaces.mockResolvedValue([]);
    render(<LocationSearchMap onLocationSelect={vi.fn()} />);

    type('Atlantis');
    await advance(300);

    expect(h.searchPlaces).not.toHaveBeenCalled();
    expect(screen.queryByText(NO_MATCH)).not.toBeInTheDocument();
  });

  it('LSM-002: says no places match after a search that really found nothing', async () => {
    h.searchPlaces.mockResolvedValue([]);
    render(<LocationSearchMap onLocationSelect={vi.fn()} />);

    type('Atlantis');
    await advance(600);

    expect(h.searchPlaces).toHaveBeenCalledWith('Atlantis');
    expect(screen.getByText(NO_MATCH)).toHaveTextContent('Atlantis');
  });

  it('LSM-003: a failed search shows the toast and no "No places match" line', async () => {
    h.searchPlaces.mockRejectedValue(new Error('offline'));
    render(<LocationSearchMap onLocationSelect={vi.fn()} />);

    type('Atlantis');
    await advance(600);

    expect(h.toastError).toHaveBeenCalledWith("Couldn't search for that place. Try again.");
    expect(screen.queryByText(NO_MATCH)).not.toBeInTheDocument();
  });

  it('LSM-004: editing the query clears the line, and a late answer for the old text is ignored', async () => {
    let resolveSlow: (value: never[]) => void = () => {};
    h.searchPlaces.mockImplementationOnce(() => new Promise((resolve) => { resolveSlow = resolve; }));
    render(<LocationSearchMap onLocationSelect={vi.fn()} />);

    type('Atlantis');
    await advance(600); // request in flight
    type('Atl'); // query changed while it is in flight
    await act(async () => { resolveSlow([]); });

    // The old answer is for different text: no message, and the spinner is not stuck.
    expect(screen.queryByText(NO_MATCH)).not.toBeInTheDocument();
    expect(document.querySelector('.animate-spin')).toBeNull();

    h.searchPlaces.mockResolvedValue([]);
    await advance(600);
    expect(screen.getByText(NO_MATCH)).toHaveTextContent('Atl');
  });
});
