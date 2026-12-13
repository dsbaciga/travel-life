/**
 * PublicTripPage - the anonymous shared-trip view
 *
 * Test cases:
 * - PTP-001: Places are grouped by city in trip order, "Other places" last
 * - PTP-002: With no city on any place, the flat list is shown (older payload)
 * - PTP-003: Meals read "Dish at Restaurant" on their day; custom items sit on theirs
 * - PTP-004: Items with no day go under "No day yet", untimed after timed
 * - PTP-005: Transport shows carrier and number
 * - PTP-006: An older payload without the new fields still renders
 * - PTP-012: The replay toggle reports whether the replay is on
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { PublicTrip } from '../../services/share.service';

const h = vi.hoisted(() => ({ getPublicTrip: vi.fn() }));

vi.mock('../../services/share.service', () => ({ default: { getPublicTrip: h.getPublicTrip } }));
vi.mock('react-leaflet', () => ({
  MapContainer: () => <div data-testid="map" />,
  Marker: () => null,
  Popup: () => null,
}));
vi.mock('../../components/AppTileLayer', () => ({ default: () => null }));
vi.mock('../../components/MarkdownRenderer', () => ({
  default: ({ content }: { content: string }) => <p>{content}</p>,
}));
vi.mock('../../components/map/RouteReplayPlayer', () => ({
  default: () => <div data-testid="replay-player" />,
}));
vi.mock('leaflet/dist/leaflet.css', () => ({}));
vi.mock('../../utils/mapUtils', () => ({}));

import PublicTripPage from '../PublicTripPage';

const place = (
  id: number,
  name: string,
  city: string | null,
  firstDate: string | null,
  countryCode: string | null = 'PT'
) => ({
  id,
  name,
  category: null,
  latitude: null,
  longitude: null,
  notes: null,
  excludeFromMap: false,
  city,
  countryCode: city ? countryCode : null,
  firstDate,
});

const baseTrip = (): PublicTrip => ({
  title: 'Portugal',
  description: null,
  startDate: '2026-07-01',
  endDate: '2026-07-05',
  timezone: 'Europe/Lisbon',
  tripType: null,
  tripTypeEmoji: null,
  locations: [],
  activities: [],
  transportation: [],
  lodging: [],
  customItems: [],
  meals: [],
  journalEntries: [],
  photos: [],
});

async function renderPage(trip: PublicTrip) {
  h.getPublicTrip.mockResolvedValue(trip);
  render(
    <MemoryRouter initialEntries={['/share/tok']}>
      <Routes>
        <Route path="/share/:token" element={<PublicTripPage />} />
      </Routes>
    </MemoryRouter>
  );
  await screen.findByRole('heading', { level: 1, name: 'Portugal' });
}

const dayList = (label: string): HTMLElement => {
  const heading = screen.getByRole('heading', { level: 3, name: label });
  return heading.parentElement as HTMLElement;
};

beforeEach(() => {
  h.getPublicTrip.mockReset();
});

describe('PublicTripPage', () => {
  it('PTP-001: groups places by city in trip order, with Other places last', async () => {
    const trip = baseTrip();
    trip.locations = [
      place(1, 'Livraria', 'Porto', '2026-07-03T09:00:00.000Z'),
      place(2, 'Castelo', 'Lisbon', '2026-07-01T09:00:00.000Z'),
      place(3, 'Mystery spot', null, null),
      place(4, 'Time Out Market', 'Lisbon', '2026-07-02T09:00:00.000Z'),
    ];
    await renderPage(trip);

    const places = screen.getByRole('region', { name: 'Places' });
    const headings = within(places)
      .getAllByRole('heading', { level: 3 })
      .map((el) => el.textContent);
    expect(headings).toEqual(['Lisbon', 'Porto', 'Other places']);
    expect(within(places).getByRole('heading', { level: 3, name: 'Lisbon' })).toHaveClass('font-display');

    const lisbon = within(places).getByRole('heading', { level: 3, name: 'Lisbon' }).parentElement as HTMLElement;
    expect(within(lisbon).getByText(/Portugal · 2 places/)).toHaveClass('eyebrow');
    const names = within(lisbon).getAllByRole('listitem').map((el) => el.textContent);
    expect(names).toEqual(['Castelo', 'Time Out Market']);
  });

  it('PTP-002: shows the flat list when no place has a city', async () => {
    const trip = baseTrip();
    trip.locations = [place(1, 'Castelo', null, null), place(2, 'Livraria', null, null)];
    await renderPage(trip);

    const places = screen.getByRole('region', { name: 'Places' });
    expect(within(places).queryByRole('heading', { level: 3 })).toBeNull();
    expect(within(places).getAllByRole('listitem')).toHaveLength(2);
  });

  it('PTP-003: meals and custom items appear on their days', async () => {
    const trip = baseTrip();
    trip.activities = [
      {
        id: 10,
        name: 'Tram 28',
        category: null,
        allDay: false,
        startTime: '2026-07-02T10:00:00.000Z',
        endTime: null,
        timezone: 'Europe/Lisbon',
        locationName: null,
        notes: null,
      },
    ];
    trip.meals = [
      {
        id: 1,
        restaurantName: 'Da Enzo',
        dish: 'Carbonara',
        date: '2026-07-02',
        activityId: null,
        locationName: 'Alfama',
      },
      { id: 2, restaurantName: 'Cafe Beira', dish: '', date: null, activityId: 10, locationName: null },
    ];
    trip.customItems = [
      {
        id: 5,
        name: 'Fado night',
        type: 'Concert',
        allDay: false,
        startTime: '2026-07-02T20:00:00.000Z',
        endTime: null,
        timezone: 'Europe/Lisbon',
        locationName: 'Alfama',
      },
    ];
    await renderPage(trip);

    const day = within(screen.getByRole('region', { name: 'Itinerary' }));
    expect(day.getByText('Carbonara at Da Enzo')).toBeInTheDocument();
    // No dish: just the restaurant; it falls on the linked activity's day, at its time.
    expect(day.getByText('Cafe Beira')).toBeInTheDocument();
    expect(day.getByText('Fado night')).toBeInTheDocument();
    expect(day.getByText('Concert · Alfama')).toBeInTheDocument();
    // All three share one day heading.
    expect(day.getAllByRole('heading', { level: 3 })).toHaveLength(1);
  });

  it('PTP-004: items with no day go under No day yet, untimed after timed', async () => {
    const trip = baseTrip();
    trip.customItems = [
      {
        id: 6,
        name: 'Untimed thing',
        type: null,
        allDay: false,
        startTime: null,
        endTime: null,
        timezone: null,
        locationName: null,
      },
    ];
    trip.meals = [
      { id: 3, restaurantName: 'Somewhere', dish: 'Soup', date: null, activityId: null, locationName: null },
    ];
    await renderPage(trip);

    const list = dayList('No day yet');
    expect(within(list).getByText('Soup at Somewhere')).toBeInTheDocument();
    expect(within(list).getByText('Untimed thing')).toBeInTheDocument();
  });

  it('PTP-005: transport shows carrier and number', async () => {
    const trip = baseTrip();
    trip.transportation = [
      {
        id: 7,
        type: 'flight',
        scheduledStart: '2026-07-01T08:00:00.000Z',
        scheduledEnd: '2026-07-01T10:00:00.000Z',
        startTimezone: 'Europe/Lisbon',
        endTimezone: 'Europe/Lisbon',
        from: 'Lisbon',
        to: 'Porto',
        carrier: 'TAP Air Portugal',
        vehicleNumber: 'TP 1952',
      },
    ];
    await renderPage(trip);
    expect(screen.getByText('Flight · TAP Air Portugal TP 1952')).toBeInTheDocument();
  });

  it('PTP-006: an older payload without the new fields still renders', async () => {
    const trip = baseTrip();
    delete trip.customItems;
    delete trip.meals;
    trip.locations = [
      {
        id: 1,
        name: 'Castelo',
        category: null,
        latitude: null,
        longitude: null,
        notes: null,
        excludeFromMap: false,
      },
    ];
    trip.transportation = [
      {
        id: 7,
        type: 'train',
        scheduledStart: '2026-07-01T08:00:00.000Z',
        scheduledEnd: null,
        startTimezone: null,
        endTimezone: null,
        from: 'Lisbon',
        to: 'Porto',
      },
    ];
    await renderPage(trip);
    expect(screen.getByText('Castelo')).toBeInTheDocument();
    expect(screen.getByText('Train')).toBeInTheDocument();
  });

  const photo = (id: number, isFavorite: boolean, caption: string) => ({
    id,
    caption,
    takenAt: null,
    isFavorite,
    url: `/api/public/trips/tok/photos/${id}/file`,
    thumbnailUrl: `/api/public/trips/tok/photos/${id}/thumbnail`,
  });

  it('PTP-007: a highlight is not shown again under More photos, and the lightbox runs highlights first', async () => {
    const trip = baseTrip();
    trip.photos = [photo(1, false, 'plain one'), photo(2, true, 'starred'), photo(3, false, 'plain two')];
    await renderPage(trip);

    const highlights = screen.getByRole('region', { name: 'Highlights' });
    const more = screen.getByRole('region', { name: 'More photos' });
    expect(within(highlights).getAllByRole('button')).toHaveLength(1);
    expect(within(more).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'plain one',
      'plain two',
    ]);

    // Open the first "more" photo: the next photo in the lightbox is the other plain one,
    // and going back lands on the highlight that leads the sequence.
    fireEvent.click(within(more).getByLabelText('plain one'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('img')).toHaveAttribute('alt', 'plain one');
    fireEvent.click(within(dialog).getByLabelText('Previous photo'));
    expect(within(dialog).getByRole('img')).toHaveAttribute('alt', 'starred');
  });

  it('PTP-008: with no highlights the photos keep the plain Photos heading', async () => {
    const trip = baseTrip();
    trip.photos = [photo(1, false, 'only')];
    await renderPage(trip);
    expect(screen.getByRole('region', { name: 'Photos' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Highlights' })).toBeNull();
  });

  it('PTP-009: Read the story appears only with journal text or highlights', async () => {
    const withStory = baseTrip();
    withStory.photos = [photo(2, true, 'starred')];
    await renderPage(withStory);
    expect(screen.getByRole('link', { name: 'Read the story' })).toHaveAttribute('href', '/share/tok/story');
    cleanup();

    await renderPage(baseTrip());
    expect(screen.queryByRole('link', { name: 'Read the story' })).toBeNull();
  });

  it('PTP-010: a dead link explains why and offers a next step', async () => {
    h.getPublicTrip.mockRejectedValue(Object.assign(new Error('nf'), { isAxiosError: true, response: { status: 404 } }));
    render(
      <MemoryRouter initialEntries={['/share/tok']}>
        <Routes>
          <Route path="/share/:token" element={<PublicTripPage />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { name: 'Trip not available' })).toBeInTheDocument();
    expect(screen.getByText(/Ask whoever sent it for a new link/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Travel Life' })).toHaveAttribute('href', '/login');
  });

  it('PTP-011: a network failure offers a retry instead of claiming the link is dead', async () => {
    h.getPublicTrip.mockRejectedValue(new Error('offline'));
    render(
      <MemoryRouter initialEntries={['/share/tok']}>
        <Routes>
          <Route path="/share/:token" element={<PublicTripPage />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { name: "Couldn't load this trip" })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('PTP-012: the replay toggle reports whether the replay is on', async () => {
    const trip = baseTrip();
    trip.timezone = 'Europe/Lisbon';
    trip.locations = [
      { ...place(1, 'Sé', 'Lisbon', null), latitude: 38.7, longitude: -9.1 },
      { ...place(2, 'Torre', 'Lisbon', null), latitude: 38.69, longitude: -9.2 },
    ];
    trip.activities = [
      {
        id: 1,
        name: 'Cathedral',
        category: null,
        allDay: false,
        startTime: '2026-07-02T09:00:00Z',
        endTime: null,
        timezone: null,
        locationName: 'Sé',
        locationId: 1,
        notes: null,
      },
      {
        id: 2,
        name: 'Tower',
        category: null,
        allDay: false,
        startTime: '2026-07-02T13:00:00Z',
        endTime: null,
        timezone: null,
        locationName: 'Torre',
        locationId: 2,
        notes: null,
      },
    ];
    await renderPage(trip);
    const toggle = screen.getByRole('button', { name: /Replay journey/ });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: /Static map/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('replay-player')).toBeInTheDocument();
  });
});
