/**
 * Trip story page
 *
 * - TSP-001: A failed photo request shows a short error with a retry, and not the "add photos" prompt
 * - TSP-002: Retrying asks for the photos again
 * - TSP-003: The photos are requested with a sort the API accepts
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../../services/trip.service', () => ({
  default: {
    getTripById: vi.fn().mockResolvedValue({
      id: 5,
      title: 'Portugal',
      description: null,
      startDate: '2027-05-01',
      endDate: '2027-05-03',
      timezone: 'UTC',
    }),
  },
}));
vi.mock('../../services/photo.service', () => ({
  default: { getPhotosByTrip: vi.fn() },
}));
vi.mock('../../services/foodLog.service', () => ({
  default: { getEntriesByTrip: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../hooks/useTripAgendaData', () => ({
  useTripAgendaData: () => ({ activities: [], journalEntries: [], locations: [] }),
}));
vi.mock('../../hooks/useTripEditAccess', () => ({ useTripEditAccess: () => ({ canEdit: true }) }));
vi.mock('../../hooks/useTripCoverPhotoUrl', () => ({ useTripCoverPhotoUrl: () => null }));
vi.mock('../../hooks/useTimezoneResolver', () => ({
  useTimezoneResolver: () => (...c: Array<string | null | undefined>) => c.find((x) => x) ?? 'UTC',
}));
vi.mock('../../components/story/TripIntroEditor', () => ({ default: () => null }));

import TripStoryPage from '../TripStoryPage';
import photoService from '../../services/photo.service';

const photos = vi.mocked(photoService);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/trips/5/story']}>
        <Routes>
          <Route path="/trips/:id/story" element={<TripStoryPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TripStoryPage photos', () => {
  it('shows an error with a retry instead of the add photos prompt (TSP-001)', async () => {
    photos.getPhotosByTrip.mockRejectedValue(new Error('400'));
    renderPage();

    expect(await screen.findByText(/Couldn't load the photos for this story/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(/Add photos from the trip/)).not.toBeInTheDocument();
  });

  it('asks again on Try again and clears the error once photos load (TSP-002)', async () => {
    photos.getPhotosByTrip.mockRejectedValueOnce(new Error('400')).mockResolvedValue({ photos: [], total: 0, hasMore: false });
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(screen.queryByText(/Couldn't load the photos/)).not.toBeInTheDocument());
    expect(photos.getPhotosByTrip).toHaveBeenCalledTimes(2);
    expect(await screen.findByText(/Add photos from the trip/)).toBeInTheDocument();
  });

  it('requests photos sorted by a field the API accepts (TSP-003)', async () => {
    photos.getPhotosByTrip.mockResolvedValue({ photos: [], total: 0, hasMore: false });
    renderPage();
    await waitFor(() => expect(photos.getPhotosByTrip).toHaveBeenCalled());
    expect(photos.getPhotosByTrip).toHaveBeenCalledWith(5, expect.objectContaining({ sortBy: 'date', sortOrder: 'asc' }));
  });
});
