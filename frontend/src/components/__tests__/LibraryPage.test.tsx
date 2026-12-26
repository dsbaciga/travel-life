/**
 * LibraryPage
 *
 * - LIP-001: cards carry the summary's counts, and the next trip and checklist progress
 * - LIP-002: recent photos and places link into their trips
 * - LIP-003: the links still work when the summary fails
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LibraryPage from '../../pages/LibraryPage';
import libraryService, { type LibrarySummary } from '../../services/library.service';

vi.mock('../../services/library.service', () => ({ default: { getSummary: vi.fn() } }));

const summary: LibrarySummary = {
  counts: {
    placesVisited: 7, albums: 1, meals: 0, completedTrips: 4, checklists: 1,
    checklistItems: 7, checklistItemsDone: 4, companions: 4, tripSeries: 0,
  },
  nextTrip: { id: 3, title: 'Banff', startDate: '2027-02-13T00:00:00.000Z' },
  recentPhotos: [
    { id: 15, tripId: 2, tripTitle: 'Japan', source: 'local', thumbnailPath: '/t.jpg', localPath: '/p.jpg', caption: null, takenAt: null },
  ],
  recentPlaces: [{ id: 8, name: 'Prado', city: 'Madrid', tripId: 6, tripTitle: 'Spain' }],
};

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <LibraryPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('LibraryPage', () => {
  it('LIP-001: cards carry the counts, the next trip and checklist progress', async () => {
    vi.mocked(libraryService.getSummary).mockResolvedValue(summary);
    renderPage();
    expect(await screen.findByRole('link', { name: /Places.*7 places/ })).toHaveAttribute('href', '/places-visited');
    expect(screen.getByRole('link', { name: /Albums.*1 album$/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Checklists.*4 of 7 items done/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Trip calendar.*Next: Banff, Feb 13, 2027/ })).toBeInTheDocument();
    // Nothing logged yet: the description, not a zero.
    expect(screen.getByRole('link', { name: /Food log/ })).not.toHaveTextContent('0');
  });

  it('LIP-002: recent photos and places link into their trips', async () => {
    vi.mocked(libraryService.getSummary).mockResolvedValue(summary);
    renderPage();
    expect(await screen.findByRole('link', { name: 'Photo from Japan' })).toHaveAttribute('href', '/trips/2?view=photos&photo=15');
    expect(screen.getByRole('link', { name: /Prado/ }).getAttribute('href')).toContain('/trips/6?');
  });

  it('LIP-003: the links still work when the summary fails', async () => {
    vi.mocked(libraryService.getSummary).mockRejectedValue(new Error('offline'));
    renderPage();
    await waitFor(() => expect(screen.queryByText('Recent photos')).not.toBeInTheDocument());
    expect(screen.getByRole('link', { name: /Companions/ })).toHaveAttribute('href', '/companions');
  });
});
