import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CompanionDossier } from '../../types/companion';

const h = vi.hoisted(() => ({
  getCompanionDossier: vi.fn(),
  updateCompanion: vi.fn(),
}));

vi.mock('../../services/companion.service', () => ({
  default: {
    getCompanionDossier: h.getCompanionDossier,
    updateCompanion: h.updateCompanion,
  },
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="dossier-map">{children}</div>
  ),
  Marker: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="dossier-marker">{children}</div>
  ),
  Popup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  useMap: () => ({ fitBounds: vi.fn(), setView: vi.fn(), stop: vi.fn() }),
}));

vi.mock('@changey/react-leaflet-markercluster', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../components/AppTileLayer', () => ({ default: () => null }));

import CompanionDossierPage from '../CompanionDossierPage';

const populatedDossier: CompanionDossier = {
  companion: {
    id: 7,
    name: 'Elena',
    email: 'elena@example.com',
    phone: '+1-555-0100',
    notes: 'Always picks great ramen spots',
    relationship: 'Best friend',
    isMyself: false,
    avatarUrl: null,
    dietaryPreferences: ['vegetarian'],
    userId: 1,
    createdAt: '2026-01-01T00:00:00Z',
  },
  stats: {
    tripCount: 2,
    completedTripCount: 1,
    totalDays: 12,
    countryCount: 2,
    cityCount: 3,
    placeCount: 5,
    photoCount: 18,
    mealCount: 4,
  },
  trips: [
    {
      id: 10,
      title: 'Autumn in Japan',
      status: 'Completed',
      startDate: '2026-10-10',
      endDate: '2026-10-18',
      tripType: 'Culture',
      tripTypeEmoji: '⛩️',
      countryCode: 'JP',
      coverPhotoUrl: '/uploads/covers/japan.jpg',
      coverPhotoSource: 'local',
    },
  ],
  places: [
    {
      id: 101,
      name: 'Fushimi Inari Shrine',
      city: 'Kyoto',
      countryCode: 'JP',
      latitude: 34.9671,
      longitude: 135.7727,
      rating: 5,
      tripId: 10,
      tripTitle: 'Autumn in Japan',
    },
  ],
  topPlaces: [
    {
      id: 101,
      name: 'Fushimi Inari Shrine',
      city: 'Kyoto',
      countryCode: 'JP',
      rating: 5,
      tripId: 10,
      tripTitle: 'Autumn in Japan',
    },
    {
      id: 103,
      name: 'Gyeongbokgung',
      city: 'Seoul',
      countryCode: 'KR',
      rating: 5,
      tripId: 11,
      tripTitle: 'Weekend in Seoul',
    },
  ],
  topMeals: [
    {
      id: 201,
      restaurantName: 'Honke Owariya',
      dish: 'Horai Soba',
      rating: 5,
      orderAgain: true,
      date: '2026-10-12',
      tripId: 10,
      tripTitle: 'Autumn in Japan',
    },
  ],
  recentPhotos: [
    {
      id: 301,
      tripId: 10,
      tripTitle: 'Autumn in Japan',
      source: 'local',
      mediaType: 'image',
      immichAssetId: null,
      localPath: '/uploads/photos/torii.jpg',
      thumbnailPath: '/uploads/thumbs/torii.jpg',
      caption: 'Sunset gates',
      takenAt: '2026-10-12T17:30:00Z',
      isFavorite: true,
    },
    {
      id: 302,
      tripId: 11,
      tripTitle: 'Weekend in Seoul',
      source: 'immich',
      mediaType: 'image',
      immichAssetId: 'pending-immich-1',
      localPath: null,
      thumbnailPath: null,
      caption: null,
      takenAt: '2026-11-01T09:00:00Z',
      isFavorite: false,
    },
  ],
};

function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderPage(initialEntry = '/companions/7', client: QueryClient = makeClient()) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/companions/:id" element={<CompanionDossierPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const emptyStats = {
  tripCount: 0,
  completedTripCount: 0,
  totalDays: 0,
  countryCount: 0,
  cityCount: 0,
  placeCount: 0,
  photoCount: 0,
  mealCount: 0,
};

describe('CompanionDossierPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.title = 'Travel Life';
  });

  it('renders stats, map, trips, top places (including unmapped), favorite meals, accessible photo links, title, and Plan a trip CTA', async () => {
    h.getCompanionDossier.mockResolvedValue(populatedDossier);

    renderPage();

    expect(await screen.findByRole('heading', { name: 'Elena' })).toBeInTheDocument();
    expect(document.title).toBe('Elena — Companions — Travel Life');

    // Plan a trip together CTA links to /trips/new?companionId=7
    const planLink = screen.getByRole('link', { name: /Plan a trip together/i });
    expect(planLink).toHaveAttribute('href', '/trips/new?companionId=7');

    // Stats strip
    expect(screen.getByText('Shared trips')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('Days together')).toBeInTheDocument();

    // Shared Atlas Map (only geocoded places) + Top-rated places (includes unmapped 5-star place)
    expect(screen.getByTestId('dossier-map')).toBeInTheDocument();
    expect(screen.getAllByTestId('dossier-marker')).toHaveLength(1);
    expect(screen.getAllByText(/Autumn in Japan/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Fushimi Inari Shrine').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Gyeongbokgung')).toBeInTheDocument();
    expect(screen.getByText('Horai Soba')).toBeInTheDocument();
    expect(screen.getByText('Order again')).toBeInTheDocument();

    // Accessible photo links (both captioned and pending Immich thumbnail without caption)
    expect(screen.getByAltText('Sunset gates')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View photo: Sunset gates' })).toHaveAttribute(
      'href',
      '/trips/10?view=photos&photo=301'
    );
    expect(screen.getByRole('link', { name: 'View photo from Weekend in Seoul' })).toHaveAttribute(
      'href',
      '/trips/11?view=photos&photo=302'
    );
  });

  it('passes null (not undefined) when clearing optional fields in the Edit modal', async () => {
    h.getCompanionDossier.mockResolvedValue(populatedDossier);
    h.updateCompanion.mockResolvedValue({
      ...populatedDossier.companion,
      relationship: null,
      email: null,
      phone: null,
      notes: null,
    });

    renderPage();

    expect(await screen.findByRole('heading', { name: 'Elena' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    const relationshipInput = await screen.findByLabelText('Relationship');
    expect(relationshipInput).toHaveAttribute('maxLength', '255');

    fireEvent.change(relationshipInput, { target: { value: '   ' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: '  ' } });

    fireEvent.submit(document.getElementById('dossier-companion-edit-form') as HTMLFormElement);

    await waitFor(() => {
      expect(h.updateCompanion).toHaveBeenCalledWith(7, {
        name: 'Elena',
        relationship: null,
        email: null,
        phone: null,
        notes: null,
        dietaryPreferences: ['vegetarian'],
      });
    });
  });

  it('renders empty state and Plan a trip CTA when companion has 0 shared trips', async () => {
    h.getCompanionDossier.mockResolvedValue({
      ...populatedDossier,
      stats: {
        tripCount: 0,
        completedTripCount: 0,
        totalDays: 0,
        countryCount: 0,
        cityCount: 0,
        placeCount: 0,
        photoCount: 0,
        mealCount: 0,
      },
      trips: [],
      places: [],
      topPlaces: [],
      topMeals: [],
      recentPhotos: [],
    });

    renderPage();

    expect(await screen.findByText('No trips with Elena yet')).toBeInTheDocument();
    expect(screen.queryByTestId('dossier-map')).not.toBeInTheDocument();

    const planLinks = screen.getAllByRole('link', { name: /Plan a trip together/i });
    expect(planLinks.length).toBeGreaterThanOrEqual(1);
    expect(planLinks[0]).toHaveAttribute('href', '/trips/new?companionId=7');

    await waitFor(() => {
      expect(document.title).toBe('Elena — Companions — Travel Life');
    });
  });

  it('sets fallback document title when companion id is invalid or dossier fails to load', async () => {
    renderPage('/companions/not-a-number');
    expect(await screen.findByText('Companion not found')).toBeInTheDocument();
    expect(document.title).toBe('Companion — Travel Life');

    document.title = 'Travel Life';
    h.getCompanionDossier.mockRejectedValue(new Error('Not found'));
    renderPage('/companions/999');
    expect(await screen.findByText("Couldn't load this dossier")).toBeInTheDocument();
    expect(document.title).toBe('Companion — Travel Life');
  });

  it('offers a retry on a load failure that fetches again', async () => {
    h.getCompanionDossier.mockRejectedValueOnce(new Error('Network Error'));
    h.getCompanionDossier.mockResolvedValue(populatedDossier);

    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Elena' })).toBeInTheDocument();
    expect(h.getCompanionDossier).toHaveBeenCalledTimes(2);
  });

  it('keeps the page when a background refetch fails and data is already cached', async () => {
    const client = makeClient();
    client.setQueryData(['companion-dossier', 7], populatedDossier);
    h.getCompanionDossier.mockRejectedValue(new Error('Network Error'));

    renderPage('/companions/7', client);

    await waitFor(() => expect(h.getCompanionDossier).toHaveBeenCalled());
    await waitFor(() => expect(client.getQueryState(['companion-dossier', 7])?.status).toBe('error'));
    expect(screen.getByRole('heading', { name: 'Elena' })).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load this dossier")).not.toBeInTheDocument();
  });

  it('refetches on mount even when cached data is fresh', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    client.setQueryData(['companion-dossier', 7], populatedDossier);
    h.getCompanionDossier.mockResolvedValue(populatedDossier);

    renderPage('/companions/7', client);

    await waitFor(() => expect(h.getCompanionDossier).toHaveBeenCalledTimes(1));
  });

  it('hides Plan a trip together on your own dossier, including the empty state', async () => {
    h.getCompanionDossier.mockResolvedValue({
      ...populatedDossier,
      companion: { ...populatedDossier.companion, name: 'Me', isMyself: true },
      stats: emptyStats,
      trips: [],
      places: [],
      topPlaces: [],
      topMeals: [],
      recentPhotos: [],
    });

    renderPage();

    expect(await screen.findByText('No trips with Me yet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Plan a trip together/i })).not.toBeInTheDocument();
  });

  it('hides Plan a trip together on your own dossier when it has trips', async () => {
    h.getCompanionDossier.mockResolvedValue({
      ...populatedDossier,
      companion: { ...populatedDossier.companion, name: 'Me', isMyself: true },
    });

    renderPage();

    expect(await screen.findByRole('heading', { name: 'Me' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Plan a trip together/i })).not.toBeInTheDocument();
  });

  it('explains zero days and places when every shared trip is still upcoming', async () => {
    h.getCompanionDossier.mockResolvedValue({
      ...populatedDossier,
      stats: { ...emptyStats, tripCount: 1 },
      trips: [{ ...populatedDossier.trips[0], status: 'Planning' }],
      places: [],
      topPlaces: [],
      topMeals: [],
      recentPhotos: [],
    });

    renderPage();

    expect(await screen.findByText(/fill in once a shared trip is under way/i)).toBeInTheDocument();
  });

  it('does not show the upcoming-trips note once days are counted', async () => {
    h.getCompanionDossier.mockResolvedValue(populatedDossier);

    renderPage();

    await screen.findByRole('heading', { name: 'Elena' });
    expect(screen.queryByText(/fill in once a shared trip is under way/i)).not.toBeInTheDocument();
  });

  it('invalidates every dossier after saving the edit form', async () => {
    const client = makeClient();
    const spy = vi.spyOn(client, 'invalidateQueries');
    h.getCompanionDossier.mockResolvedValue(populatedDossier);
    h.updateCompanion.mockResolvedValue(populatedDossier.companion);

    renderPage('/companions/7', client);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByLabelText('Relationship');
    fireEvent.submit(document.getElementById('dossier-companion-edit-form') as HTMLFormElement);

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith({ queryKey: ['companion-dossier'] })
    );
  });

  it('sends one update when the edit form is submitted twice quickly', async () => {
    h.getCompanionDossier.mockResolvedValue(populatedDossier);
    let resolveUpdate: (value: unknown) => void = () => {};
    h.updateCompanion.mockReturnValue(
      new Promise((resolve) => {
        resolveUpdate = resolve;
      })
    );

    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByLabelText('Relationship');
    const form = document.getElementById('dossier-companion-edit-form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(h.updateCompanion).toHaveBeenCalledTimes(1);
    resolveUpdate(populatedDossier.companion);
    await waitFor(() => expect(screen.queryByLabelText('Relationship')).not.toBeInTheDocument());
  });
});
