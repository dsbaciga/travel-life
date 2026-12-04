import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TravelStatsWidget from '../TravelStatsWidget';
import { TripStatus, type Trip, type TripStatusType } from '../../../types/trip';

const mocks = vi.hoisted(() => ({
  getTrips: vi.fn(),
  getAllTripLocations: vi.fn(),
  getAllTransportation: vi.fn(),
}));

vi.mock('../../../services/trip.service', () => ({
  default: { getTrips: mocks.getTrips },
}));
vi.mock('../../../services/location.service', () => ({
  default: { getAllTripLocations: mocks.getAllTripLocations },
}));
vi.mock('../../../services/transportation.service', () => ({
  default: {
    getAllTransportation: mocks.getAllTransportation,
    recalculateDistancesForTrip: vi.fn(),
  },
}));
vi.mock('../../../hooks/useUnits', () => ({
  useUnits: () => ({ system: 'metric' }),
}));

function makeTrip(id: number, status: TripStatusType, locations: number, photos = 0): Trip {
  return {
    id,
    title: `Trip ${id}`,
    status,
    _count: { locations, photos, transportation: 0, activities: 0, lodging: 0, journalEntries: 0 },
  } as unknown as Trip;
}

function renderWidget() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <TravelStatsWidget />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function tile(label: string): HTMLElement {
  const link = screen.getByText(label).closest('a');
  if (!link) throw new Error(`No tile for ${label}`);
  return link;
}

describe('TravelStatsWidget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getTrips.mockResolvedValue({
      trips: [
        makeTrip(1, TripStatus.COMPLETED, 4, 10),
        makeTrip(2, TripStatus.PLANNING, 3, 5),
        makeTrip(3, TripStatus.CANCELLED, 50, 99),
      ],
    });
    // Only two of the seven places are mappable.
    mocks.getAllTripLocations.mockResolvedValue([
      { id: 1, address: 'Rua A, Lisbon, Portugal' },
      { id: 2, address: 'Via B, Rome, Italy' },
    ]);
    mocks.getAllTransportation.mockResolvedValue([
      { id: 1, calculatedDistance: '100.5' },
      { id: 2, calculatedDistance: '200' },
      { id: 3, calculatedDistance: null },
    ]);
  });

  it('takes Places from the trip counts, excluding cancelled trips', async () => {
    renderWidget();

    await screen.findByText('Across every trip');
    expect(tile('Places')).toHaveTextContent('7');
    expect(tile('Trips')).toHaveTextContent('2');
    expect(tile('Photos')).toHaveTextContent('15');
  });

  it('counts countries from the fetched places and sums distance from the transport legs', async () => {
    renderWidget();

    await screen.findByText('Across every trip');
    expect(tile('Countries')).toHaveTextContent('2');
    expect(tile('Distance')).toHaveTextContent('301 km');
    expect(mocks.getAllTripLocations).toHaveBeenCalledTimes(1);
    expect(mocks.getAllTransportation).toHaveBeenCalledTimes(1);
  });

  it('links the Countries, Places and Distance tiles to the all-trips map', async () => {
    renderWidget();

    await screen.findByText('Across every trip');
    for (const label of ['Countries', 'Places', 'Distance']) {
      expect(tile(label)).toHaveAttribute('href', '/places-visited?scope=all');
    }
    expect(tile('Trips')).toHaveAttribute('href', '/trips');
    expect(tile('Photos')).toHaveAttribute('href', '/albums');
  });
});
