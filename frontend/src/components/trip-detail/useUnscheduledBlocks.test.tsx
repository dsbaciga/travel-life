import { describe, it, expect, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useUnscheduledBlocks } from './useUnscheduledBlocks';
import { buildUnscheduledChronicle } from '../../utils/dayChronicle';
import type { Activity } from '../../types/activity';
import type { Transportation } from '../../types/transportation';
import type { CustomItem } from '../../types/customItem';
import type { FoodLogEntry } from '../../types/foodLog';
import type { JournalEntry } from '../../types/journalEntry';
import type { TripExpense } from '../../types/expense';

const data = vi.hoisted(() => ({
  activities: [
    { id: 1, tripId: 9, name: 'Someday', allDay: false, startTime: null, timezone: null },
    { id: 2, tripId: 9, name: 'Dated', allDay: false, startTime: '2026-05-10T01:00:00Z', timezone: null },
  ] as unknown[],
  transportation: [{ id: 3, tripId: 9, type: 'train', departureTime: null }] as unknown[],
  customItems: [{ id: 4, tripId: 9, name: 'Tea', allDay: false, startTime: null, timezone: null }] as unknown[],
  foodLogs: [{ id: 5, tripId: 9, restaurantName: 'Ramen Ya', dish: '', date: null, activityId: null, photos: [] }] as unknown[],
  journal: [{ id: 6, tripId: 9, title: null, content: 'x', date: null }] as unknown[],
  expenses: [
    { id: 7, tripId: 9, description: 'Souvenirs', category: 'shopping', amount: 5, date: null, linkedEntity: null },
  ] as unknown[],
}));

vi.mock('../../services/activity.service', () => ({ default: { getActivitiesByTrip: async () => data.activities } }));
vi.mock('../../services/transportation.service', () => ({ default: { getTransportationByTrip: async () => data.transportation } }));
vi.mock('../../services/location.service', () => ({ default: { getLocationsByTrip: async () => [] } }));
vi.mock('../../services/entityLink.service', () => ({ default: { getLinksByTargetType: async () => [] } }));
vi.mock('../../services/customItem.service', () => ({ default: { getCustomItemsByTrip: async () => data.customItems } }));
vi.mock('../../services/journalEntry.service', () => ({ default: { getJournalEntriesByTrip: async () => data.journal } }));
vi.mock('../../services/foodLog.service', () => ({ default: { getEntriesByTrip: async () => data.foodLogs } }));
vi.mock('../../services/expense.service', () => ({ default: { getExpensesByTrip: async () => data.expenses } }));

describe('useUnscheduledBlocks', () => {
  it('counts exactly what the Triage tray lists', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useUnscheduledBlocks(9, 'Asia/Tokyo'), { wrapper });

    await waitFor(() => expect(result.current.blocks.length).toBeGreaterThan(0));

    // The tray is `buildUnscheduledChronicle` over the same data.
    const tray = buildUnscheduledChronicle({
      activities: data.activities as Activity[],
      transportation: data.transportation as Transportation[],
      customItems: data.customItems as CustomItem[],
      foodLogs: data.foodLogs as FoodLogEntry[],
      journalEntries: data.journal as JournalEntry[],
      expenses: data.expenses as TripExpense[],
      locations: [],
      locationLinks: [],
      resolveTimezone: (tz) => tz ?? 'Asia/Tokyo',
    });
    expect(result.current.blocks.map((b) => b.key)).toEqual(tray.map((b) => b.key));
    // The dated activity is not here; a custom item, meal, journal entry and expense are.
    expect(result.current.blocks).toHaveLength(6);
  });
});
