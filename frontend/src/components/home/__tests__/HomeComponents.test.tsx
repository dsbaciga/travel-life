import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PlanningTripCard from '../PlanningTripCard';
import HeroTripSwitcher from '../HeroTripSwitcher';
import TripPipelineSection from '../TripPipelineSection';
import RecentCompletedTripsSection from '../RecentCompletedTripsSection';
import TodayMap from '../../today/TodayMap';
import type { PlacesStatus } from '../../../hooks/useTripAgendaData';
import locationService from '../../../services/location.service';
import transportationService from '../../../services/transportation.service';
import { TripStatus, PrivacyLevel, type Trip } from '../../../types/trip';
import { useAuthStore } from '../../../store/authStore';
import type { AgendaItem } from '../../../utils/dayAgenda';
import type { Transportation } from '../../../types/transportation';
import type { Location } from '../../../types/location';

vi.mock('../../../services/checklist.service', () => ({
  default: {
    getChecklistsByTripId: vi.fn(async () => []),
  },
}));

vi.mock('../../../services/trip.service', () => ({
  default: {
    getValidationStatus: vi.fn(async () => ({
      status: 'okay',
      activeIssues: 0,
      dismissedIssues: 0,
    })),
  },
}));

vi.mock('../../../services/location.service', () => ({
  default: {
    getAllTripLocations: vi.fn(async () => [
      {
        id: 99,
        tripId: 10,
        name: 'Lisbon',
        latitude: 38.7223,
        longitude: -9.1393,
      },
    ]),
  },
}));

vi.mock('../../../services/transportation.service', () => ({
  default: {
    getAllTransportation: vi.fn(async () => []),
  },
}));

vi.mock('../../../hooks/useImmichThumbnail', () => ({
  useImmichThumbnail: () => null,
}));

vi.mock('../../PlacesVisitedMapContainer', () => ({
  default: ({ locations, transportation }: { locations: Location[]; transportation: unknown[] }) => (
    <div data-testid="places-map" data-legs={transportation.length}>Map with {locations.length} locations</div>
  ),
}));

vi.mock('../../agenda/AgendaMap', () => ({
  default: ({ items }: { items: AgendaItem[] }) => (
    <div data-testid="agenda-map">{JSON.stringify(items.map((i) => [i.point, i.endPoint]))}</div>
  ),
}));

vi.mock('../../PhotosMapView', () => ({
  default: () => <div data-testid="photos-map">Photos map</div>,
}));

function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 1,
    userId: 1,
    title: 'Kyoto Autumn',
    description: null,
    startDate: null,
    endDate: null,
    timezone: null,
    status: TripStatus.PLANNING,
    tripType: null,
    tripTypeEmoji: null,
    privacyLevel: PrivacyLevel.PRIVATE,
    addToPlacesVisited: true,
    excludeFromAutoShare: false,
    archived: false,
    coverPhotoId: null,
    coverImagePath: null,
    coverImageThumbnailPath: null,
    bannerPhotoId: null,
    seriesId: null,
    seriesOrder: null,
    series: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    _count: {
      locations: 0,
      photos: 0,
      transportation: 0,
      activities: 0,
      lodging: 0,
      journalEntries: 0,
    },
    ...overrides,
  };
}

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('PlanningTripCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows placeholder readiness prompts when a planning trip has no dates or details yet', () => {
    const placeholder = makeTrip({ title: 'Japan Placeholder', status: TripStatus.PLANNING });
    renderWithProviders(<PlanningTripCard trip={placeholder} countdown={null} />);

    expect(screen.getByText('Currently planning')).toBeInTheDocument();
    expect(screen.getByText('Japan Placeholder')).toBeInTheDocument();
    expect(screen.getByText('No dates yet')).toBeInTheDocument();
    expect(screen.getByText('Start shaping this trip')).toBeInTheDocument();
    expect(screen.getByText('0 of 6 started')).toBeInTheDocument();
    expect(screen.getByText('Add dates')).toBeInTheDocument();
    expect(screen.getByText('Add places')).toBeInTheDocument();
    expect(screen.getByText('Add stays')).toBeInTheDocument();
  });

  it('surfaces counts and countdown for a trip with partial plans', () => {
    const trip = makeTrip({
      title: 'Lisbon Spring',
      status: TripStatus.PLANNED,
      startDate: '2027-04-10',
      endDate: '2027-04-15',
      _count: {
        locations: 4,
        photos: 0,
        transportation: 2,
        activities: 3,
        lodging: 1,
        journalEntries: 0,
      },
    });
    renderWithProviders(<PlanningTripCard trip={trip} countdown={12} />);

    expect(screen.getByText('Next trip')).toBeInTheDocument();
    expect(screen.getByText(/Starts in 12 days/)).toBeInTheDocument();
    expect(screen.getByText('Planning progress')).toBeInTheDocument();
    expect(screen.getByText('5 of 6 started')).toBeInTheDocument();
    expect(screen.getByText('4 places')).toBeInTheDocument();
    expect(screen.getByText('2 legs')).toBeInTheDocument();
    expect(screen.getByText('1 stay')).toBeInTheDocument();
  });

  it('shows the budget unless the user hides it', () => {
    const trip = makeTrip({ status: TripStatus.PLANNED, budget: 2500, budgetCurrency: 'EUR' });
    const { unmount } = renderWithProviders(<PlanningTripCard trip={trip} countdown={12} />);
    expect(screen.getByText(/^Budget: 2,500 EUR$/)).toBeInTheDocument();
    unmount();

    useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null, showBudget: false } });
    try {
      renderWithProviders(<PlanningTripCard trip={trip} countdown={12} />);
      expect(screen.queryByText(/^Budget:/)).not.toBeInTheDocument();
    } finally {
      useAuthStore.setState({ user: null });
    }
  });

  it('labels a Dream trip as a Trip idea', () => {
    const dream = makeTrip({ title: 'Patagonia', status: TripStatus.DREAM });
    renderWithProviders(<PlanningTripCard trip={dream} countdown={null} />);

    expect(screen.getByText('Trip idea')).toBeInTheDocument();
    expect(screen.getByText('Dream')).toBeInTheDocument();
  });
});

describe('TripPipelineSection', () => {
  it('excludes the featured trip and includes Dream placeholder trips', () => {
    const trips = [
      makeTrip({ id: 1, title: 'Featured Trip', status: TripStatus.PLANNING }),
      makeTrip({ id: 2, title: 'Iceland Dream', status: TripStatus.DREAM }),
      makeTrip({ id: 3, title: 'Rome Trip', status: TripStatus.PLANNED, startDate: '2027-06-01' }),
      makeTrip({ id: 4, title: 'Old Trip', status: TripStatus.COMPLETED }),
    ];

    renderWithProviders(<TripPipelineSection trips={trips} featuredTripId={1} />);

    expect(screen.queryByText('Featured Trip')).not.toBeInTheDocument();
    expect(screen.queryByText('Old Trip')).not.toBeInTheDocument();
    expect(screen.getByText('Rome Trip')).toBeInTheDocument();
    expect(screen.getByText('Iceland Dream')).toBeInTheDocument();
    expect(screen.getByText(/Dream placeholder/)).toBeInTheDocument();
  });
});

describe('RecentCompletedTripsSection', () => {
  it('renders nothing when there are no completed trips', () => {
    const { container } = renderWithProviders(
      <RecentCompletedTripsSection trips={[makeTrip({ status: TripStatus.PLANNING })]} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders recent completed trips with highlights', () => {
    const completed = makeTrip({
      id: 7,
      title: 'Amalfi Coast',
      status: TripStatus.COMPLETED,
      startDate: '2026-05-01',
      endDate: '2026-05-08',
      _count: {
        locations: 5,
        photos: 42,
        transportation: 2,
        activities: 6,
        lodging: 2,
        journalEntries: 3,
      },
    });
    renderWithProviders(<RecentCompletedTripsSection trips={[completed]} />);

    expect(screen.getByText('Recent trips')).toBeInTheDocument();
    expect(screen.getByText('Amalfi Coast')).toBeInTheDocument();
    expect(screen.getByText('5 places · 42 photos · 3 entries')).toBeInTheDocument();
  });
});

describe('TodayMap smart fallback', () => {
  it('falls back to all trips map when the active/planning trip has no coordinates yet', async () => {
    renderWithProviders(
      <TodayMap
        agenda={[]}
        activeKey={null}
        onSelect={vi.fn()}
        hasToday={false}
        hasTrip={true}
        tripId={1}
        tripLocations={[]}
        tripTransportation={[]}
        placesStatus="success"
      />
    );

    // Should not show the empty "This trip has no places with coordinates yet" state.
    expect(
      screen.queryByText('This trip has no places with coordinates yet.')
    ).not.toBeInTheDocument();

    // Should render the All trips map with the cached location.
    await waitFor(() => {
      expect(screen.getByTestId('places-map')).toHaveTextContent('Map with 1 locations');
    });
  });

  it('defaults to This trip when the planning trip has mapped coordinates', async () => {
    const mappedLocation = {
      id: 1,
      tripId: 1,
      name: 'Kyoto Station',
      latitude: 34.9858,
      longitude: 135.7588,
    } as Location;

    renderWithProviders(
      <TodayMap
        agenda={[]}
        activeKey={null}
        onSelect={vi.fn()}
        hasToday={false}
        hasTrip={true}
        tripId={1}
        tripLocations={[mappedLocation]}
        tripTransportation={[]}
        placesStatus="success"
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('places-map')).toHaveTextContent('Map with 1 locations');
    });
    expect(screen.getByRole('button', { name: 'This trip' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });
});

describe('TodayMap and places excluded from the map', () => {
  const place = (id: number, excludeFromMap: boolean) =>
    ({ id, tripId: 1, name: `Place ${id}`, latitude: 35 + id, longitude: 135, excludeFromMap }) as Location;
  const leg = (id: number, fromLocationId: number, toLocationId: number) =>
    ({ id, type: 'flight', fromLocationId, toLocationId }) as Transportation;
  const flight = (over: Partial<AgendaItem>): AgendaItem => ({
    key: 'transportation-1',
    number: 1,
    type: 'transportation',
    entityId: 1,
    title: 'Home to Madrid',
    subtitle: null,
    time: '2026-05-10T01:00:00Z',
    timezone: 'Europe/Madrid',
    allDay: false,
    point: { latitude: 1, longitude: 1 },
    endPoint: { latitude: 2, longitude: 2 },
    ...over,
  });
  const show = (agenda: AgendaItem[], placesStatus: PlacesStatus = 'success') =>
    renderWithProviders(
      <TodayMap
        agenda={agenda}
        activeKey={null}
        onSelect={vi.fn()}
        hasToday={agenda.length > 0}
        hasTrip
        tripId={1}
        tripLocations={[place(1, true), place(2, false), place(3, false)]}
        tripTransportation={[leg(1, 1, 2), leg(2, 2, 3)]}
        placesStatus={placesStatus}
      />
    );

  it('leaves the place and its legs off the trip map', async () => {
    show([]);
    const map = await screen.findByTestId('places-map');
    expect(map).toHaveTextContent('Map with 2 locations');
    expect(map).toHaveAttribute('data-legs', '1');
  });

  it('still shows every place and leg under All trips', async () => {
    vi.mocked(locationService.getAllTripLocations).mockResolvedValueOnce([place(1, true), place(2, false)]);
    vi.mocked(transportationService.getAllTransportation).mockResolvedValueOnce([leg(1, 1, 2), leg(2, 2, 9)]);
    show([]);
    fireEvent.click(screen.getByRole('button', { name: 'All trips' }));
    await waitFor(() => expect(screen.getByTestId('places-map')).toHaveAttribute('data-legs', '2'));
    expect(screen.getByTestId('places-map')).toHaveTextContent('Map with 2 locations');
  });

  it('keeps only the visible end of a leg on the Today map', async () => {
    show([flight({ pointHidden: true })]);
    expect(await screen.findByTestId('agenda-map')).toHaveTextContent('[[null,{"latitude":2,"longitude":2}]]');
  });

  it('draws no Today pins until the places are in, or when they fail to load', async () => {
    const { unmount } = show([flight({})], 'pending');
    expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('agenda-map')).not.toBeInTheDocument();
    unmount();

    show([flight({})], 'error');
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(await screen.findByText(/Couldn\u2019t load today\u2019s places/)).toBeInTheDocument();
    expect(screen.queryByTestId('agenda-map')).not.toBeInTheDocument();
  });

  it('does not blame excluded places when only an untimed item sits at one', async () => {
    show([
      flight({ point: null, endPoint: null }),
      flight({ key: 'food-2', number: 0, type: 'food', entityId: 2, point: null, endPoint: null, pointHidden: true }),
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(await screen.findByText(/Add a place to today\u2019s items/)).toBeInTheDocument();
  });

  it('says so when every place today is excluded', async () => {
    show([flight({ pointHidden: true, endPointHidden: true })]);
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(await screen.findByText('Today\u2019s places are excluded from the map.')).toBeInTheDocument();
    expect(screen.queryByTestId('agenda-map')).not.toBeInTheDocument();
  });
});

describe('HeroTripSwitcher', () => {
  it('renders nothing when there is only one trip', () => {
    const { container } = renderWithProviders(
      <HeroTripSwitcher current={1} total={1} onPrevious={vi.fn()} onNext={vi.fn()} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows position and invokes previous/next callbacks when multiple trips exist', () => {
    const onPrevious = vi.fn();
    const onNext = vi.fn();
    renderWithProviders(
      <HeroTripSwitcher current={1} total={3} onPrevious={onPrevious} onNext={onNext} />
    );

    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next trip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous trip' }));
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onPrevious).toHaveBeenCalledTimes(1);
  });
});
