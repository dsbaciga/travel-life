import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useAuthStore } from '../../../store/authStore';

const mocks = vi.hoisted(() => ({
  getTripById: vi.fn(),
  getLocationsByTrip: vi.fn(),
  getActivitiesByTrip: vi.fn(),
  getTransportationByTrip: vi.fn(),
  getLodgingByTrip: vi.fn(),
  getJournalEntriesByTrip: vi.fn(),
  getTagsByTrip: vi.fn(),
  getChecklistsByTripId: vi.fn(),
  getCompanionsByTrip: vi.fn(),
  getAlbumsByTrip: vi.fn(),
  getBudgetSummary: vi.fn(),
}));

vi.mock('../../../services/trip.service', () => ({ default: { getTripById: mocks.getTripById } }));
vi.mock('../../../services/location.service', () => ({ default: { getLocationsByTrip: mocks.getLocationsByTrip } }));
vi.mock('../../../services/activity.service', () => ({ default: { getActivitiesByTrip: mocks.getActivitiesByTrip } }));
vi.mock('../../../services/transportation.service', () => ({ default: { getTransportationByTrip: mocks.getTransportationByTrip } }));
vi.mock('../../../services/lodging.service', () => ({ default: { getLodgingByTrip: mocks.getLodgingByTrip } }));
vi.mock('../../../services/journalEntry.service', () => ({ default: { getJournalEntriesByTrip: mocks.getJournalEntriesByTrip } }));
vi.mock('../../../services/tag.service', () => ({ default: { getTagsByTrip: mocks.getTagsByTrip } }));
vi.mock('../../../services/checklist.service', () => ({ default: { getChecklistsByTripId: mocks.getChecklistsByTripId } }));
vi.mock('../../../services/companion.service', () => ({ default: { getCompanionsByTrip: mocks.getCompanionsByTrip } }));
vi.mock('../../../services/photo.service', () => ({ default: { getAlbumsByTrip: mocks.getAlbumsByTrip } }));
vi.mock('../../../services/expense.service', () => ({ default: { getBudgetSummary: mocks.getBudgetSummary } }));

import { useTripDetailQueries } from '../useTripDetailQueries';

function createWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe('useTripDetailQueries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: null });
    mocks.getTripById.mockResolvedValue({ id: 7, title: 'Lisbon' });
    mocks.getLocationsByTrip.mockResolvedValue([]);
    mocks.getActivitiesByTrip.mockResolvedValue([]);
    mocks.getTransportationByTrip.mockResolvedValue([]);
    mocks.getLodgingByTrip.mockResolvedValue([]);
    mocks.getJournalEntriesByTrip.mockResolvedValue([]);
    mocks.getTagsByTrip.mockResolvedValue([]);
    mocks.getChecklistsByTripId.mockResolvedValue([]);
    mocks.getCompanionsByTrip.mockResolvedValue([]);
    mocks.getAlbumsByTrip.mockResolvedValue({ albums: [], totalCount: 0 });
    mocks.getBudgetSummary.mockResolvedValue({ budget: 1500, spent: 400, currency: 'EUR' });
  });

  it('fetches and returns budgetData when costs are shown', async () => {
    const { result } = renderHook(() => useTripDetailQueries(7), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.budgetData).toEqual({ budget: 1500, spent: 400, currency: 'EUR' }));
    expect(mocks.getBudgetSummary).toHaveBeenCalledWith(7);
  });

  it('skips budget-summary fetch and returns null budgetData when costs are hidden', async () => {
    useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null, showBudget: false } });
    try {
      const { result } = renderHook(() => useTripDetailQueries(7), { wrapper: createWrapper() });
      await waitFor(() => expect(result.current.trip).toEqual({ id: 7, title: 'Lisbon' }));
      expect(mocks.getBudgetSummary).not.toHaveBeenCalled();
      expect(result.current.budgetData).toBeNull();
    } finally {
      useAuthStore.setState({ user: null });
    }
  });
});
