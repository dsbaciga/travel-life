/**
 * PlacePicker - choose the one place an item is at
 *
 * Test cases:
 * - PP-001: Lists the trip's places with their city and picks one
 * - PP-002: Typing filters by name or city
 * - PP-003: Keyboard: arrows and Enter choose, Escape closes
 * - PP-004: "Add a new place" searches the geocoder and creates the place with its city
 * - PP-005: Clear removes the place
 * - PP-006: Enter picks the first search result, and does nothing while the search runs
 * - PP-007: Pressing the mouse on the list (its scrollbar) keeps it open
 * - PP-008: Text left without choosing stays, with a note that nothing is linked
 * - PP-009: Leaving a picker that has a place puts that place's name back
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Location } from '../../types/location';

const h = vi.hoisted(() => ({
  getLocationsByTrip: vi.fn(),
  createLocation: vi.fn(),
  searchPlaces: vi.fn(),
}));

vi.mock('../../services/location.service', () => ({
  default: { getLocationsByTrip: h.getLocationsByTrip, createLocation: h.createLocation },
}));
vi.mock('../../services/geocoding.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/geocoding.service')>();
  return { ...actual, default: { searchPlaces: h.searchPlaces } };
});
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

import PlacePicker from '../PlacePicker';

const TRIP_ID = 5;

const place = (over: Partial<Location>): Location => ({
  id: 1,
  tripId: TRIP_ID,
  parentId: null,
  name: 'Louvre',
  address: 'Rue de Rivoli, Paris',
  city: 'Paris',
  countryCode: 'FR',
  latitude: 48.86,
  longitude: 2.33,
  categoryId: null,
  visitDatetime: null,
  visitDurationMinutes: null,
  notes: null,
  isFavorite: false,
  excludeFromMap: false,
  openingHours: null,
  openingHoursSource: null,
  timezone: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...over,
});

const LOUVRE = place({ id: 1, name: 'Louvre', city: 'Paris' });
const COLOSSEUM = place({ id: 2, name: 'Colosseum', city: 'Rome', address: 'Piazza del Colosseo' });

function renderPicker(props: Partial<React.ComponentProps<typeof PlacePicker>> = {}) {
  const onChange = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PlacePicker tripId={TRIP_ID} value={null} onChange={onChange} ariaLabel="Place" {...props} />
    </QueryClientProvider>
  );
  return { onChange, client };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.getLocationsByTrip.mockResolvedValue([LOUVRE, COLOSSEUM]);
});

describe('PlacePicker', () => {
  it('PP-001: lists places with their city and picks one', async () => {
    const { onChange } = renderPicker();
    fireEvent.focus(screen.getByRole('combobox', { name: 'Place' }));

    await screen.findByRole('option', { name: /Louvre/ });
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['ColosseumRome', 'LouvreParis', 'Add a new place']);

    fireEvent.click(screen.getByRole('option', { name: /Louvre/ }));
    expect(onChange).toHaveBeenCalledWith(1, LOUVRE);
  });

  it('PP-002: typing filters by name or city', async () => {
    renderPicker();
    const input = screen.getByRole('combobox', { name: 'Place' });
    fireEvent.focus(input);
    await screen.findByRole('option', { name: /Louvre/ });

    fireEvent.change(input, { target: { value: 'rome' } });
    expect(screen.queryByRole('option', { name: /Louvre/ })).toBeNull();
    expect(screen.getByRole('option', { name: /Colosseum/ })).toBeInTheDocument();
  });

  it('PP-003: keyboard picks with arrows and Enter, and Escape closes', async () => {
    const { onChange } = renderPicker();
    const input = screen.getByRole('combobox', { name: 'Place' });
    fireEvent.focus(input);
    await screen.findByRole('option', { name: /Louvre/ });

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith(1, LOUVRE);
    expect(screen.queryByRole('listbox')).toBeNull();

    fireEvent.focus(input);
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('PP-004: adds a new place from the geocoder with its city', async () => {
    h.searchPlaces.mockResolvedValue([
      {
        place_id: 99,
        display_name: 'Sagrada Familia, Carrer de Mallorca, Barcelona, Spain',
        lat: '41.4036',
        lon: '2.1744',
        address: { city: 'Barcelona', country: 'Spain', country_code: 'es' },
      },
    ]);
    const created = place({ id: 9, name: 'Sagrada Familia', city: 'Barcelona', countryCode: 'ES' });
    h.createLocation.mockResolvedValue(created);

    const { onChange, client } = renderPicker();
    const input = screen.getByRole('combobox', { name: 'Place' });
    fireEvent.focus(input);
    fireEvent.click(await screen.findByRole('option', { name: 'Add a new place' }));

    await userEvent.type(screen.getByRole('combobox', { name: 'Place' }), 'sagrada');
    const result = await screen.findByRole('option', { name: /Sagrada Familia/ }, { timeout: 2000 });
    fireEvent.click(result);

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(9, created));
    expect(h.createLocation).toHaveBeenCalledWith({
      tripId: TRIP_ID,
      name: 'Sagrada Familia',
      address: 'Sagrada Familia, Carrer de Mallorca, Barcelona, Spain',
      countryCode: 'ES',
      city: 'Barcelona',
      latitude: 41.4036,
      longitude: 2.1744,
    });
    const cached = client.getQueryData<Location[]>(['locations', TRIP_ID]);
    expect(cached?.some((p) => p.id === 9)).toBe(true);
  });

  it('PP-005: Clear removes the place', async () => {
    const { onChange } = renderPicker({ value: 1 });
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveValue('Louvre · Paris'));
    fireEvent.click(screen.getByRole('button', { name: 'Clear place' }));
    expect(onChange).toHaveBeenCalledWith(null, null);
  });

  it('PP-006: Enter picks the first search result, and does nothing while the search runs', async () => {
    h.searchPlaces.mockResolvedValue([
      { place_id: 7, display_name: 'Tokyo Station, Chiyoda, Japan', lat: '35.68', lon: '139.76' },
    ]);
    const created = place({ id: 7, name: 'Tokyo Station', city: 'Chiyoda' });
    h.createLocation.mockResolvedValue(created);
    const { onChange } = renderPicker();
    const input = screen.getByRole('combobox', { name: 'Place' });
    fireEvent.focus(input);
    await screen.findByRole('option', { name: /Louvre/ });
    fireEvent.change(input, { target: { value: 'Tokyo Station' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    // Still searching: the typed text must survive a second Enter.
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input).toHaveValue('Tokyo Station');

    await screen.findByRole('option', { name: /Tokyo Station/ }, { timeout: 2000 });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(7, created));
  });

  it('PP-007: pressing the mouse on the list does not take focus from the input', async () => {
    renderPicker();
    fireEvent.focus(screen.getByRole('combobox', { name: 'Place' }));
    const list = await screen.findByRole('listbox');
    // fireEvent returns false when the default (moving focus) was prevented.
    expect(fireEvent.mouseDown(list)).toBe(false);
  });

  it('PP-008: keeps text that was not chosen and says nothing is linked', async () => {
    const { onChange } = renderPicker();
    const input = screen.getByRole('combobox', { name: 'Place' });
    await userEvent.type(input, 'Narita');
    await userEvent.tab();

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input).toHaveValue('Narita');
    expect(screen.getByRole('status')).toHaveTextContent('No place linked yet');
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.click(input);
    expect(screen.getByRole('option', { name: 'Add a new place' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('PP-009: leaving a picker that has a place puts its name back', async () => {
    renderPicker({ value: 1 });
    const input = screen.getByRole('combobox', { name: 'Place' });
    await waitFor(() => expect(input).toHaveValue('Louvre · Paris'));
    await userEvent.type(input, 'xyz');
    fireEvent.blur(input);
    expect(input).toHaveValue('Louvre · Paris');
    expect(screen.queryByRole('status')).toBeNull();
  });
});
