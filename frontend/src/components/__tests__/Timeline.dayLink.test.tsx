import { render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  activities: [] as unknown[],
}));

vi.mock('../../services/activity.service', () => ({
  default: { getActivitiesByTrip: () => Promise.resolve(mocks.activities), deleteActivity: vi.fn() },
}));
vi.mock('../../services/transportation.service', () => ({
  default: { getTransportationByTrip: () => Promise.resolve([]), deleteTransportation: vi.fn() },
}));
vi.mock('../../services/lodging.service', () => ({
  default: { getLodgingByTrip: () => Promise.resolve([]), deleteLodging: vi.fn() },
}));
vi.mock('../../services/journalEntry.service', () => ({
  default: { getJournalEntriesByTrip: () => Promise.resolve([]), deleteJournalEntry: vi.fn() },
}));
vi.mock('../../services/customItem.service', () => ({
  default: { getCustomItemsByTrip: () => Promise.resolve([]), deleteCustomItem: vi.fn() },
}));
vi.mock('../../services/weather.service', () => ({
  default: { getWeatherForTrip: () => Promise.resolve([]) },
}));
vi.mock('../../services/entityLink.service', () => ({
  default: {
    getLinksByTargetType: () => Promise.resolve([]),
    getTripLinkSummary: () => Promise.resolve({}),
  },
}));
vi.mock('../../services/location.service', () => ({
  default: { getLocationsByTrip: () => Promise.resolve([]) },
}));
vi.mock('../../hooks/useTripLinkSummary', () => ({
  useTripLinkSummary: () => ({ summaryMap: {}, invalidate: vi.fn() }),
}));
vi.mock('../journal/DayJournalComposer', () => ({
  useDayJournalComposer: () => ({ canEdit: false, canDraftOn: () => false, open: vi.fn(), composer: null }),
  DayJournalActions: () => null,
}));
vi.mock('../DayMiniMap', () => ({ default: () => null }));

import Timeline from '../Timeline';

function renderTimeline(scrollToDay?: string | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (day?: string | null) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Timeline
          tripId={5}
          tripTimezone="UTC"
          userTimezone="UTC"
          tripStartDate="2027-03-14"
          tripEndDate="2027-03-16"
          scrollToDay={day}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const result = render(ui(scrollToDay));
  return { ...result, rerenderWithDay: (day: string | null) => result.rerender(ui(day)) };
}

describe('Timeline ?day= deep link', () => {
  const scrollIntoView = vi.fn();

  beforeEach(() => {
    scrollIntoView.mockClear();
    Element.prototype.scrollIntoView = scrollIntoView;
    mocks.activities = [
      { id: 1, name: 'Louvre', startTime: '2027-03-15T10:00:00Z', timezone: 'UTC', category: null },
    ];
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('scrolls to the linked day, marks it and focuses its heading once the days load', async () => {
    renderTimeline('2027-03-15');

    await waitFor(() => expect(document.getElementById('timeline-day-2027-03-15')).not.toBeNull());
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));

    const section = document.getElementById('timeline-day-2027-03-15');
    expect(section).not.toBeNull();
    expect(scrollIntoView.mock.contexts[0]).toBe(section);
    expect(section).toHaveAttribute('aria-current', 'date');
    expect(section?.className).toContain('scroll-mt-[calc(5rem+var(--trip-floating-header-h,0px))]');
    const heading = section?.querySelector('[data-day-heading]');
    expect(heading).toHaveFocus();
    // Other days are not marked.
    expect(document.getElementById('timeline-day-2027-03-14')).not.toHaveAttribute('aria-current');
  });

  it('does not scroll without a day, or for a day outside the trip', async () => {
    const { rerenderWithDay } = renderTimeline(null);
    await waitFor(() => expect(document.getElementById('timeline-day-2027-03-15')).not.toBeNull());
    rerenderWithDay('2030-01-01');
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('scrolls again when the linked day changes while the Timeline stays open', async () => {
    const { rerenderWithDay } = renderTimeline('2027-03-15');
    await waitFor(() => expect(document.getElementById('timeline-day-2027-03-15')).not.toBeNull());
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));

    rerenderWithDay('2027-03-16');
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(2));
    expect(scrollIntoView.mock.contexts[1]).toBe(document.getElementById('timeline-day-2027-03-16'));
  });
});
