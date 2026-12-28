import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PlacesVisitedPage from '../PlacesVisitedPage';
import type { Location } from '../../types/location';

const mocks = vi.hoisted(() => ({
  getAllVisitedLocations: vi.fn(),
  getAllTripLocations: vi.fn(),
  getFavoriteLocations: vi.fn(),
  getAllTransportation: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('../../services/location.service', () => ({
  default: {
    getAllVisitedLocations: mocks.getAllVisitedLocations,
    getAllTripLocations: mocks.getAllTripLocations,
    getFavoriteLocations: mocks.getFavoriteLocations,
  },
}));
vi.mock('../../services/transportation.service', () => ({
  default: { getAllTransportation: mocks.getAllTransportation },
}));
vi.mock('react-hot-toast', () => ({
  default: { error: mocks.toastError, success: vi.fn() },
}));
vi.mock('../../components/PlacesVisitedMapContainer', () => ({
  default: ({ locations }: { locations: Location[] }) => (
    <div data-testid="places-map">{locations.length} on map</div>
  ),
}));
vi.mock('../../components/LibraryBackLink', () => ({ default: () => null }));

function place(id: number): Location {
  return { id, name: `Place ${id}`, latitude: 1, longitude: 2 } as unknown as Location;
}

function renderPage(url = '/places-visited') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <PlacesVisitedPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const allTripsChip = () => screen.getByRole('button', { name: 'All trips' });
const favoritesChip = () => screen.getByRole('button', { name: /favorites/i });

describe('PlacesVisitedPage all trips toggle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAllVisitedLocations.mockResolvedValue([place(1)]);
    mocks.getAllTripLocations.mockResolvedValue([place(1), place(2), place(3)]);
    mocks.getFavoriteLocations.mockResolvedValue([place(2)]);
    mocks.getAllTransportation.mockResolvedValue([]);
  });

  it('loads only the completed-trips list until the toggle is used', async () => {
    renderPage();

    expect(await screen.findByTestId('places-map')).toHaveTextContent('1 on map');
    expect(mocks.getAllTripLocations).not.toHaveBeenCalled();
    expect(allTripsChip()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/from completed trips/)).toBeInTheDocument();

    fireEvent.click(allTripsChip());

    await waitFor(() => expect(screen.getByTestId('places-map')).toHaveTextContent('3 on map'));
    expect(mocks.getAllTripLocations).toHaveBeenCalledTimes(1);
    expect(allTripsChip()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/across all trips/)).toBeInTheDocument();

    // Toggling off and on again reuses the loaded list.
    fireEvent.click(allTripsChip());
    fireEvent.click(allTripsChip());
    expect(mocks.getAllTripLocations).toHaveBeenCalledTimes(1);
  });

  it('starts on all trips when the address has scope=all', async () => {
    renderPage('/places-visited?scope=all');

    await waitFor(() => expect(screen.getByTestId('places-map')).toHaveTextContent('3 on map'));
    expect(allTripsChip()).toHaveAttribute('aria-pressed', 'true');
    expect(mocks.getAllTripLocations).toHaveBeenCalledTimes(1);
  });

  it('turns all trips on when clicked while favorites are showing', async () => {
    renderPage();
    await screen.findByTestId('places-map');

    fireEvent.click(favoritesChip());
    await waitFor(() => expect(screen.getByTestId('places-map')).toHaveTextContent('1 on map'));
    expect(favoritesChip()).toHaveAttribute('aria-pressed', 'true');
    expect(allTripsChip()).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(allTripsChip());

    await waitFor(() => expect(screen.getByTestId('places-map')).toHaveTextContent('3 on map'));
    expect(favoritesChip()).toHaveAttribute('aria-pressed', 'false');
    expect(allTripsChip()).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the chip on-looking state in step when all trips is on and favorites are shown', async () => {
    renderPage('/places-visited?scope=all');
    await waitFor(() => expect(screen.getByTestId('places-map')).toHaveTextContent('3 on map'));

    fireEvent.click(favoritesChip());

    // Favorites hide the all-trips state, so the chip is not pressed...
    await waitFor(() => expect(allTripsChip()).toHaveAttribute('aria-pressed', 'false'));

    // ...and clicking it leaves favorites with all trips on, not off.
    fireEvent.click(allTripsChip());
    await waitFor(() => expect(screen.getByTestId('places-map')).toHaveTextContent('3 on map'));
    expect(allTripsChip()).toHaveAttribute('aria-pressed', 'true');
  });

  it('requests the all-trips list once when the visited list arrives after it started', async () => {
    let resolveVisited: (v: Location[]) => void = () => {};
    mocks.getAllVisitedLocations.mockReturnValue(
      new Promise<Location[]>((resolve) => {
        resolveVisited = resolve;
      })
    );

    renderPage('/places-visited?scope=all');
    await waitFor(() => expect(mocks.getAllTripLocations).toHaveBeenCalledTimes(1));

    resolveVisited([place(1)]);

    await waitFor(() => expect(screen.getByTestId('places-map')).toHaveTextContent('3 on map'));
    expect(mocks.getAllTripLocations).toHaveBeenCalledTimes(1);
  });

  it('defaults to all trips when there are no completed-trip places', async () => {
    mocks.getAllVisitedLocations.mockResolvedValue([]);

    renderPage();

    await waitFor(() => expect(screen.getByTestId('places-map')).toHaveTextContent('3 on map'));
    expect(allTripsChip()).toHaveAttribute('aria-pressed', 'true');
    expect(mocks.getAllTripLocations).toHaveBeenCalledTimes(1);
  });

  it('shows a toast and stays on completed trips when the all-trips list cannot load', async () => {
    mocks.getAllTripLocations.mockRejectedValue(new Error('boom'));
    renderPage();
    await screen.findByTestId('places-map');

    fireEvent.click(allTripsChip());

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("Couldn't load places from all trips. Try again.")
    );
    expect(allTripsChip()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('places-map')).toHaveTextContent('1 on map');
  });
});
