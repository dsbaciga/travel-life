/**
 * TripCitiesView - a trip browsed by city
 *
 * Test cases:
 * - TCV-001: Cities come in the server's order, with "Other places" last
 * - TCV-002: A city shows its country, counts and its places
 * - TCV-003: Items are grouped by type with their day, in their own timezone
 * - TCV-004: Places nothing points at are listed under "Saved places"
 * - TCV-005: Clicking an item reports its type, id and day
 * - TCV-006: Deleting a place asks first, then deletes it
 * - TCV-007: Editing a place opens the form with its values; "Saved place" opens an empty one
 * - TCV-008: An empty trip says so and offers to save a place
 * - TCV-010: A city with only saved places counts its places, not "0 items"
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import type { Location } from '../../../types/location';
import type { TripCitiesResponse, TripCityPlace } from '../../../types/tripCities';

const h = vi.hoisted(() => ({
  getTripCities: vi.fn(),
  getLocationsByTrip: vi.fn(),
  deleteLocation: vi.fn(),
  getCategories: vi.fn(),
}));

vi.mock('../../../services/tripCities.service', () => ({ default: { getTripCities: h.getTripCities } }));
vi.mock('../../../services/location.service', () => ({
  default: {
    getLocationsByTrip: h.getLocationsByTrip,
    deleteLocation: h.deleteLocation,
    getCategories: h.getCategories,
    updateLocation: vi.fn(),
    createLocation: vi.fn(),
  },
}));
vi.mock('../../LocationSearchMap', () => ({ default: () => <div data-testid="map-search" /> }));
vi.mock('../PlacePhotoStrip', () => ({ default: () => <div data-testid="photo-strip" /> }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

import TripCitiesView from '../TripCitiesView';

const TRIP_ID = 3;

const basePlace = (id: number, name: string, city: string | null, countryCode: string | null) => ({
  id,
  parentId: null,
  name,
  address: `${name}, ${city ?? 'Nowhere'}`,
  city,
  countryCode,
  latitude: 38.7,
  longitude: -9.1,
  categoryId: null,
  isFavorite: false,
  excludeFromMap: false,
});

const entry = (over: Partial<TripCityPlace> & { place: TripCityPlace['place'] }): TripCityPlace => ({
  saved: false,
  firstDate: null,
  activities: [],
  lodgings: [],
  customItems: [],
  foodLogEntries: [],
  journalEntries: [],
  transportation: [],
  photoCount: 0,
  photoIds: [],
  ...over,
});

const hotel = entry({
  place: basePlace(1, 'Hotel Alfama', 'Lisbon', 'PT'),
  firstDate: '2026-06-01T14:00:00.000Z',
  lodgings: [
    {
      id: 11,
      name: 'Hotel Alfama',
      type: 'hotel',
      checkInDate: '2026-06-01T14:00:00.000Z',
      checkOutDate: '2026-06-04T10:00:00.000Z',
      timezone: 'Europe/Lisbon',
    },
  ],
});

const market = entry({
  place: basePlace(2, 'Time Out Market', 'Lisbon', 'PT'),
  firstDate: '2026-06-02T22:30:00.000Z',
  // 22:30 UTC is already the next morning in Tokyo, but the day in Lisbon is June 2.
  activities: [
    {
      id: 21,
      name: 'Late snack',
      category: 'food',
      allDay: false,
      startTime: '2026-06-02T22:30:00.000Z',
      endTime: null,
      timezone: 'Europe/Lisbon',
    },
  ],
  foodLogEntries: [
    { id: 31, restaurantName: 'Time Out Market', dish: 'Bifana', rating: 5, activityId: null, date: '2026-06-02', createdAt: '2026-06-02T12:00:00.000Z' },
  ],
  photoCount: 6,
  photoIds: [1, 2, 3, 4],
});

const miradouro = entry({ place: basePlace(3, 'Miradouro da Graca', 'Lisbon', 'PT'), saved: true });
const ribeira = entry({
  place: basePlace(4, 'Ribeira', 'Porto', 'PT'),
  firstDate: '2026-06-05T09:00:00.000Z',
  journalEntries: [{ id: 41, title: 'By the river', date: '2026-06-05', entryType: 'daily', mood: null }],
});
const mystery = entry({ place: basePlace(5, 'Old fort', null, null), saved: true });

const response: TripCitiesResponse = {
  cities: [
    {
      key: 'PT|lisbon',
      city: 'Lisbon',
      countryCode: 'PT',
      firstDate: '2026-06-01T14:00:00.000Z',
      itemCount: 3,
      photoCount: 6,
      places: [hotel, market, miradouro],
    },
    {
      key: 'PT|porto',
      city: 'Porto',
      countryCode: 'PT',
      firstDate: '2026-06-05T09:00:00.000Z',
      itemCount: 1,
      photoCount: 0,
      places: [ribeira],
    },
    { key: '|', city: null, countryCode: null, firstDate: null, itemCount: 0, photoCount: 0, places: [mystery] },
  ],
};

const location = (p: TripCityPlace['place']): Location =>
  ({
    ...p,
    tripId: TRIP_ID,
    visitDatetime: null,
    visitDurationMinutes: null,
    notes: 'Book ahead',
    openingHours: null,
    openingHoursSource: null,
    timezone: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  }) as Location;

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.search}</output>;
}

function renderView(onOpenItem = vi.fn(), url = '/trips/1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <LocationProbe />
        <TripCitiesView tripId={TRIP_ID} tripTimezone="Europe/Lisbon" onOpenItem={onOpenItem} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { onOpenItem, client };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.getTripCities.mockResolvedValue(response);
  h.getLocationsByTrip.mockResolvedValue(response.cities.flatMap((c) => c.places.map((p) => location(p.place))));
  h.getCategories.mockResolvedValue([]);
  h.deleteLocation.mockResolvedValue(undefined);
});

describe('TripCitiesView', () => {
  it('TCV-001: lists cities in the server order with "Other places" last', async () => {
    renderView();
    await screen.findByRole('heading', { level: 3, name: /Lisbon/ });
    const headings = screen.getAllByRole('heading', { level: 3 }).map((el) => el.textContent ?? '');
    expect(headings[0]).toMatch(/^Lisbon/);
    expect(headings[1]).toMatch(/^Porto/);
    expect(headings[2]).toBe('Other places');
  });

  it('TCV-002: shows the country, counts and places of a city', async () => {
    renderView();
    const lisbon = await screen.findByRole('region', { name: /Lisbon/ });
    expect(within(lisbon).getByText(/Portugal/)).toBeInTheDocument();
    expect(within(lisbon).getByText(/3 places · 3 items · 6 photos/)).toBeInTheDocument();
    expect(within(lisbon).getByRole('heading', { level: 4, name: 'Hotel Alfama' })).toBeInTheDocument();
    expect(within(lisbon).getByRole('heading', { level: 4, name: 'Time Out Market' })).toBeInTheDocument();
    expect(within(lisbon).getAllByTestId('photo-strip')).toHaveLength(1);
  });

  it('TCV-003: groups items by type with days in the item timezone', async () => {
    renderView();
    const lisbon = await screen.findByRole('region', { name: /Lisbon/ });
    const marketCard = within(lisbon).getByRole('heading', { level: 4, name: 'Time Out Market' }).closest('li')!;
    expect(within(marketCard).getByText('Activities')).toBeInTheDocument();
    expect(within(marketCard).getByText('Meals')).toBeInTheDocument();
    // 22:30 UTC on June 2 is 11:30 PM in Lisbon (UTC+1), still June 2.
    expect(within(marketCard).getByText(/Jun 2, 11:30 PM/)).toBeInTheDocument();
    expect(within(marketCard).getByText('Bifana at Time Out Market')).toBeInTheDocument();
    const hotelCard = within(lisbon).getByRole('heading', { level: 4, name: 'Hotel Alfama' }).closest('li')!;
    expect(within(hotelCard).getByText('Jun 1 to Jun 4')).toBeInTheDocument();
  });

  it('TCV-004: lists places nothing points at under "Saved places"', async () => {
    renderView();
    const lisbon = await screen.findByRole('region', { name: /Lisbon/ });
    const savedHeading = within(lisbon).getByRole('heading', { level: 4, name: 'Saved places' });
    const savedList = savedHeading.nextElementSibling as HTMLElement;
    expect(within(savedList).getByText('Miradouro da Graca')).toBeInTheDocument();
    expect(within(savedList).queryByText('Hotel Alfama')).toBeNull();
    // A saved place in the group with no city sits under it as well.
    const other = screen.getByRole('region', { name: 'Other places' });
    expect(within(other).getByText('Old fort')).toBeInTheDocument();
  });

  it('TCV-010: a city with only saved places counts its places, not "0 items"', async () => {
    renderView();
    const other = await screen.findByRole('region', { name: 'Other places' });
    expect(within(other).getByText('1 place')).toBeInTheDocument();
    expect(screen.queryByText(/0 items/)).toBeNull();
  });

  it('TCV-005: clicking an item reports its type, id and day', async () => {
    const user = userEvent.setup();
    const { onOpenItem } = renderView();
    await user.click(await screen.findByRole('button', { name: /Late snack/ }));
    expect(onOpenItem).toHaveBeenCalledWith({ type: 'activity', id: 21, dayKey: '2026-06-02' });

    await user.click(screen.getByRole('button', { name: /By the river/ }));
    expect(onOpenItem).toHaveBeenLastCalledWith({ type: 'journal', id: 41, dayKey: '2026-06-05' });
  });

  it('TCV-006: deleting a place asks first and then deletes it', async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByRole('button', { name: 'Delete Hotel Alfama' }));
    expect(await screen.findByText(/no longer has a place/)).toBeInTheDocument();
    expect(h.deleteLocation).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete place' }));
    await waitFor(() => expect(h.deleteLocation).toHaveBeenCalledWith(1));
  });

  it('TCV-007: edit opens the place form filled in; "Saved place" opens an empty one', async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByRole('button', { name: 'Edit Hotel Alfama' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Name/)).toHaveValue('Hotel Alfama');
    expect(screen.getByLabelText('City')).toHaveValue('Lisbon');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Saved place' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Name/)).toHaveValue('');
  });

  it('TCV-009: ?action=new opens an empty place form once and clears the param', async () => {
    renderView(vi.fn(), '/trips/1?view=places&action=new');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Name/)).toHaveValue('');
    expect(screen.getByTestId('location').textContent).toBe('?view=places');
  });

  it('TCV-008: says so when the trip has no places', async () => {
    h.getTripCities.mockResolvedValue({ cities: [] });
    renderView();
    expect(await screen.findByText('No places yet')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Save a place|Saved place/ }).length).toBeGreaterThan(0);
  });
});
