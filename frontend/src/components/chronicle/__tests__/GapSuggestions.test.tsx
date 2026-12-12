import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({
  getTripCities: vi.fn(),
  getSavedLinks: vi.fn(),
  updateSavedLink: vi.fn(),
  search: vi.fn(),
  nearby: vi.fn(),
  createActivity: vi.fn(),
  createLocation: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock('../../../services/tripCities.service', () => ({ default: { getTripCities: h.getTripCities } }));
vi.mock('../../../services/savedLink.service', () => ({
  savedLinkService: { getSavedLinks: h.getSavedLinks, updateSavedLink: h.updateSavedLink },
}));
vi.mock('../../../services/foodLog.service', () => ({ default: { search: h.search } }));
vi.mock('../../../services/nearbyFood.service', () => ({ default: { search: h.nearby } }));
vi.mock('../../../services/activity.service', () => ({ activityService: { createActivity: h.createActivity } }));
vi.mock('../../../services/location.service', () => ({ default: { createLocation: h.createLocation } }));
vi.mock('react-hot-toast', () => ({ default: { error: h.toastError, success: h.toastSuccess } }));

import GapSuggestions from '../GapSuggestions';

const gap = {
  afterKey: 'a', beforeKey: 'b', startIso: '2027-03-01T10:00:00.000Z', endIso: '2027-03-01T13:00:00.000Z',
  freeMinutes: 180, near: { latitude: 48.86, longitude: 2.35 },
};
const cities = {
  cities: [
    { key: 'FR|paris', city: 'Paris', countryCode: 'FR', places: [
      { saved: true, place: { id: 11, name: 'Sainte-Chapelle', latitude: 48.855, longitude: 2.345 } },
      { saved: false, place: { id: 12, name: 'Louvre', latitude: 48.86, longitude: 2.336 } },
    ] },
  ],
};

function renderGap(props: Partial<React.ComponentProps<typeof GapSuggestions>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <GapSuggestions tripId={5} dayKey="2027-03-01" gap={gap} canEdit {...props} />
    </QueryClientProvider>
  );
}

describe('GapSuggestions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getTripCities.mockResolvedValue(cities);
    h.getSavedLinks.mockResolvedValue([{ id: 3, tripId: null, title: 'Secret garden', url: 'https://g.example' }]);
    h.search.mockResolvedValue([
      { id: 9, tripId: 2, locationId: 90, restaurantName: 'Chez Paul', dish: 'Soup', orderAgain: true, location: { id: 90, name: 'Chez Paul', city: 'Paris', countryCode: 'FR' } },
    ]);
    h.nearby.mockResolvedValue({ places: [{ id: 'node/1', name: 'Cafe Uno', category: 'cafe', cuisine: [], latitude: 48.86, longitude: 2.35, distanceMeters: 250, openingHours: 'Mo-Su 08:00-18:00', address: '1 Rue X' }] });
    h.createActivity.mockResolvedValue({ id: 100 });
    h.createLocation.mockResolvedValue({ id: 200 });
    h.updateSavedLink.mockResolvedValue({});
  });

  it('shows nothing for a viewer, a short gap, or a gap with no known position', () => {
    renderGap({ canEdit: false });
    expect(screen.queryByText('Ideas nearby')).not.toBeInTheDocument();
    renderGap({ gap: { ...gap, freeMinutes: 45 } });
    renderGap({ gap: { ...gap, near: null } });
    expect(screen.queryByText('Ideas nearby')).not.toBeInTheDocument();
  });

  it('loads nothing until it is opened', async () => {
    renderGap();
    expect(h.getTripCities).not.toHaveBeenCalled();
    expect(h.nearby).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /Ideas nearby/ }));
    await screen.findByText('Sainte-Chapelle');
    expect(screen.queryByText('Louvre')).not.toBeInTheDocument(); // already used by an item
    expect(screen.getByText('Secret garden')).toBeInTheDocument();
    expect(screen.getByText('Chez Paul')).toBeInTheDocument();
    expect(screen.getByText('Cafe Uno')).toBeInTheDocument();
  });

  it('adds a saved place at the gap start, with the place attached', async () => {
    renderGap();
    await userEvent.click(screen.getByRole('button', { name: /Ideas nearby/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Add Sainte-Chapelle to this day' }));
    await waitFor(() => expect(h.createActivity).toHaveBeenCalled());
    expect(h.createActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        tripId: 5,
        name: 'Sainte-Chapelle',
        locationId: 11,
        startTime: '2027-03-01T10:00:00.000Z',
        endTime: '2027-03-01T11:00:00.000Z',
      })
    );
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalled());
  });

  it('moves an Inbox link into the trip when it is added', async () => {
    renderGap();
    await userEvent.click(screen.getByRole('button', { name: /Ideas nearby/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Add Secret garden to this day' }));
    await waitFor(() => expect(h.updateSavedLink).toHaveBeenCalledWith(3, { tripId: 5 }));
    expect(h.createActivity).toHaveBeenCalledWith(expect.objectContaining({ name: 'Secret garden', bookingUrl: 'https://g.example' }));
  });

  it('saves nearby food as a place first, then plans it', async () => {
    renderGap();
    await userEvent.click(screen.getByRole('button', { name: /Ideas nearby/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Add Cafe Uno to this day' }));
    await waitFor(() => expect(h.createActivity).toHaveBeenCalled());
    expect(h.createLocation).toHaveBeenCalledWith(expect.objectContaining({ tripId: 5, name: 'Cafe Uno', latitude: 48.86 }));
    expect(h.createActivity).toHaveBeenCalledWith(expect.objectContaining({ locationId: 200, category: 'Dining' }));
  });

  it('keeps the other sources when one fails, quietly', async () => {
    h.nearby.mockRejectedValue(new Error('Overpass is busy'));
    h.getSavedLinks.mockRejectedValue(new Error('nope'));
    renderGap();
    await userEvent.click(screen.getByRole('button', { name: /Ideas nearby/ }));
    await screen.findByText('Sainte-Chapelle');
    expect(screen.getByText('Chez Paul')).toBeInTheDocument();
    expect(screen.queryByText('Cafe Uno')).not.toBeInTheDocument();
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it('reports a failed add and does not claim success', async () => {
    h.createActivity.mockRejectedValue(new Error('boom'));
    renderGap();
    await userEvent.click(screen.getByRole('button', { name: /Ideas nearby/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Add Sainte-Chapelle to this day' }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalled());
    expect(h.toastSuccess).not.toHaveBeenCalled();
  });

  it('reuses the place made for nearby food when an add is retried', async () => {
    h.createActivity.mockRejectedValueOnce(new Error('boom'));
    renderGap();
    await userEvent.click(screen.getByRole('button', { name: /Ideas nearby/ }));
    const add = await screen.findByRole('button', { name: 'Add Cafe Uno to this day' });
    await userEvent.click(add);
    await waitFor(() => expect(h.toastError).toHaveBeenCalled());
    await waitFor(() => expect(add).toBeEnabled());
    await userEvent.click(add);
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalled());
    expect(h.createLocation).toHaveBeenCalledTimes(1);
    expect(h.createActivity).toHaveBeenCalledTimes(2);
    expect(h.createActivity).toHaveBeenLastCalledWith(expect.objectContaining({ locationId: 200 }));
  });
});
