import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import GettingStartedCard from '../GettingStartedCard';
import { TripStatus, type Trip } from '../../../types/trip';

const h = vi.hoisted(() => ({
  user: { id: 5, timezone: 'Europe/Lisbon' } as { id: number; timezone: string | null },
  getPdfImports: vi.fn(),
  getSavedLinks: vi.fn(),
  getLinkIngestSettings: vi.fn(),
}));

vi.mock('../../../store/authStore', () => ({ useUser: () => h.user }));
vi.mock('../../../services/pdfImport.service', () => ({ default: { getPdfImports: h.getPdfImports } }));
vi.mock('../../../services/savedLink.service', () => ({ default: { getSavedLinks: h.getSavedLinks } }));
vi.mock('../../../services/user.service', () => ({
  default: { getLinkIngestSettings: h.getLinkIngestSettings },
}));

const trip = (over: Partial<Trip> = {}): Trip =>
  ({
    id: 1,
    title: 'T',
    status: TripStatus.PLANNING,
    archived: false,
    _count: { locations: 0, photos: 0, transportation: 0, activities: 0, lodging: 0, journalEntries: 0 },
    ...over,
  }) as Trip;

function renderCard(trips: Trip[] | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <GettingStartedCard trips={trips} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  // The global test setup stubs localStorage with inert mocks; back it with a real map here.
  const store = new Map<string, string>();
  vi.mocked(localStorage.getItem).mockImplementation((key: string) => store.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key: string, value: string) => {
    store.set(key, value);
  });
  h.user = { id: 5, timezone: 'Europe/Lisbon' };
  h.getPdfImports.mockReset().mockResolvedValue([]);
  h.getSavedLinks.mockReset().mockResolvedValue([]);
  h.getLinkIngestSettings.mockReset().mockResolvedValue({ ingestEnabled: false, ingestMailbox: null });
});

describe('GettingStartedCard', () => {
  it('shows the checklist for a new user, with ticks from real data', async () => {
    renderCard([trip()]);
    expect(await screen.findByRole('heading', { name: 'Set up your first trip' })).toBeInTheDocument();
    expect(screen.getByText('1 of 4 done')).toBeInTheDocument();
    expect(screen.getByText('Create a trip').textContent).toContain('(done)');
  });

  it('names the forwarding address only when ingest is configured', async () => {
    h.getLinkIngestSettings.mockResolvedValue({ ingestEnabled: true, ingestMailbox: 'drop@example.com' });
    renderCard([]);
    expect(await screen.findByText(/forward it to drop@example.com/)).toBeInTheDocument();
  });

  it('omits the forwarding address when the integration is off', async () => {
    renderCard([]);
    await screen.findByRole('heading', { name: 'Set up your first trip' });
    expect(screen.queryByText(/forward it to/)).toBeNull();
  });

  it('renders nothing for an established user and does not even fetch', async () => {
    renderCard([trip({ status: TripStatus.COMPLETED })]);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Get started')).toBeNull();
    expect(h.getPdfImports).not.toHaveBeenCalled();
  });

  it('renders nothing while trips are loading', async () => {
    renderCard(null);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Get started')).toBeNull();
  });

  it('hides once everything is done', async () => {
    h.getPdfImports.mockResolvedValue([{ id: 1 }]);
    h.getSavedLinks.mockResolvedValue([{ id: 1 }]);
    renderCard([trip({ _count: { locations: 0, photos: 0, transportation: 1, activities: 0, lodging: 0, journalEntries: 0 } })]);
    await waitFor(() => expect(h.getSavedLinks).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Get started')).toBeNull();
  });

  it('dismisses per user and stays dismissed', async () => {
    const { unmount } = renderCard([]);
    fireEvent.click(await screen.findByRole('button', { name: /Dismiss the getting started checklist/ }));
    expect(screen.queryByText('Get started')).toBeNull();
    expect(localStorage.getItem('travel-life:getting-started-dismissed:5')).toBe('1');
    unmount();

    renderCard([]);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Get started')).toBeNull();

    // A different user in the same browser still sees it.
    h.user = { id: 6, timezone: 'Europe/Lisbon' };
    renderCard([]);
    expect(await screen.findByText('Get started')).toBeInTheDocument();
  });
});
