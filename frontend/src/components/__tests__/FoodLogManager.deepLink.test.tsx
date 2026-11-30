/**
 * FoodLogManager - Chronicle deep link and meal day
 *
 * Test cases:
 * - FLD-001: ?edit=<id> opens that entry's edit form, filled in
 * - FLD-002: An unknown ?edit id opens nothing
 * - FLD-003: The Day field is saved with the entry as a calendar date
 * - FLD-004: Clearing the Day field sends null so the meal becomes undated
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { FoodLogEntry } from '../../types/foodLog';

const h = vi.hoisted(() => ({
  foodLog: {
    getEntriesByTrip: vi.fn(),
    createEntry: vi.fn(),
    updateEntry: vi.fn(),
    deleteEntry: vi.fn(),
    attachPhotos: vi.fn(),
    attachImmichAssets: vi.fn(),
    removePhoto: vi.fn(),
  },
  immich: { getSettings: vi.fn() },
}));

vi.mock('../../services/foodLog.service', () => ({ default: h.foodLog, foodLogService: h.foodLog }));
vi.mock('../../services/immich.service', () => ({ default: h.immich }));
vi.mock('../../services/photo.service', () => ({ default: { uploadPhoto: vi.fn() } }));
vi.mock('../../services/activity.service', () => ({
  default: { getActivitiesByTrip: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../services/location.service', () => ({
  default: { getLocationsByTrip: vi.fn().mockResolvedValue([]) },
}));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

import FoodLogManager from '../FoodLogManager';

const TRIP_ID = 42;

const entry = (over: Partial<FoodLogEntry> = {}): FoodLogEntry => ({
  id: 7,
  tripId: TRIP_ID,
  activityId: null,
  locationId: null,
  restaurantName: 'Trattoria',
  dish: 'Carbonara',
  rating: 5,
  notes: null,
  orderAgain: false,
  date: null,
  photos: [],
  createdAt: '2026-07-01T00:00:00Z',
  updatedAt: '2026-07-01T00:00:00Z',
  ...over,
});

function renderManager(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <FoodLogManager tripId={TRIP_ID} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('FoodLogManager Chronicle deep link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.foodLog.getEntriesByTrip.mockResolvedValue([
      entry(),
      entry({ id: 8, restaurantName: 'Sushi Dai', dish: 'Omakase', date: '2026-07-03T00:00:00.000Z' }),
    ]);
    h.foodLog.updateEntry.mockResolvedValue(entry());
    h.immich.getSettings.mockResolvedValue({ immichConfigured: false });
  });

  it('FLD-001: opens the edit form for ?edit=<id>', async () => {
    renderManager('/?edit=8');
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    expect(screen.getByLabelText('Restaurant')).toHaveValue('Sushi Dai');
    expect(screen.getByLabelText('Dish')).toHaveValue('Omakase');
    expect(screen.getByLabelText('Day (optional)')).toHaveValue('2026-07-03');
  });

  it('FLD-002: ignores an id that is not in the log', async () => {
    renderManager('/?edit=999');
    await screen.findByText('Trattoria');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument());
  });

  it('FLD-003: saves the chosen day as a calendar date', async () => {
    renderManager('/?edit=7');
    const day = await screen.findByLabelText('Day (optional)');
    fireEvent.change(day, { target: { value: '2026-07-05' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(h.foodLog.updateEntry).toHaveBeenCalled());
    expect(h.foodLog.updateEntry).toHaveBeenCalledWith(
      TRIP_ID,
      7,
      expect.objectContaining({ date: '2026-07-05' })
    );
  });

  it('FLD-004: clearing the day sends null', async () => {
    renderManager('/?edit=8');
    const day = await screen.findByLabelText('Day (optional)');
    fireEvent.change(day, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(h.foodLog.updateEntry).toHaveBeenCalled());
    expect(h.foodLog.updateEntry).toHaveBeenCalledWith(
      TRIP_ID,
      8,
      expect.objectContaining({ date: null })
    );
  });
});
