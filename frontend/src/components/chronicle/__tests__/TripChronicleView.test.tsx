import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import KeyboardShortcutsHelp from '../../KeyboardShortcutsHelp';
import TripChronicleView from '../TripChronicleView';
import type { Trip } from '../../../types/trip';
import type { Activity } from '../../../types/activity';
import type { Lodging } from '../../../types/lodging';
import type { CustomItem } from '../../../types/customItem';
import type { TripExpense } from '../../../types/expense';

const mocks = vi.hoisted(() => ({
  updateActivity: vi.fn(),
  updateLodging: vi.fn(),
  updateCustomItem: vi.fn(),
  getCustomItems: vi.fn(),
  getExpenses: vi.fn(),
  getDeadlines: vi.fn(),
  validateTrip: vi.fn(),
}));

vi.mock('../../../services/trip.service', () => ({
  default: { validateTrip: (...args: unknown[]) => mocks.validateTrip(...args), dismissValidationIssue: vi.fn() },
}));
vi.mock('../../../services/weather.service', () => ({
  default: { getWeatherForTrip: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../cities/TripCitiesView', () => ({ default: () => <div>Places list</div> }));
vi.mock('../../agenda/AgendaMap', () => ({ default: () => <div>map</div> }));
vi.mock('../../PdfUploadModal', () => ({ default: () => null }));
// Stands in for the composer: shows when it is open and can report unsaved edits.
vi.mock('../TripItemComposerModal', () => ({
  default: ({ isOpen, onDirtyChange }: { isOpen: boolean; onDirtyChange?: (dirty: boolean) => void }) =>
    isOpen ? (
      <button type="button" onClick={() => onDirtyChange?.(true)}>
        composer open
      </button>
    ) : null,
}));
vi.mock('../DayPhotoStrip', () => ({ default: () => null }));
vi.mock('../../../services/activity.service', () => ({
  default: { updateActivity: mocks.updateActivity, deleteActivity: vi.fn() },
}));
vi.mock('../../../services/transportation.service', () => ({
  default: { updateTransportation: vi.fn(), deleteTransportation: vi.fn() },
}));
vi.mock('../../../services/lodging.service', () => ({
  default: { updateLodging: mocks.updateLodging, deleteLodging: vi.fn() },
}));
vi.mock('../../../services/foodLog.service', () => ({
  foodLogService: { getEntriesByTrip: vi.fn().mockResolvedValue([]), updateEntry: vi.fn(), deleteEntry: vi.fn() },
}));
vi.mock('../../../services/expense.service', () => ({
  expenseService: {
    getExpensesByTrip: (...args: unknown[]) => mocks.getExpenses(...args),
    updateExpense: vi.fn(),
    deleteExpense: vi.fn(),
  },
}));
vi.mock('../../../services/entityLink.service', () => ({
  default: { getLinksByTargetType: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../../services/savedLink.service', () => ({
  default: {
    getSavedLinksByTrip: vi.fn().mockResolvedValue([{ id: 1, title: 'Ramen guide', url: 'https://ramen.test' }]),
  },
}));
vi.mock('../../../services/journalEntry.service', () => ({
  default: { updateJournalEntry: vi.fn(), deleteJournalEntry: vi.fn(), createJournalEntry: vi.fn() },
}));
vi.mock('../../../services/customItem.service', () => ({
  default: {
    getCustomItemsByTrip: (...args: unknown[]) => mocks.getCustomItems(...args),
    updateCustomItem: (...args: unknown[]) => mocks.updateCustomItem(...args),
    deleteCustomItem: vi.fn(),
    getTypes: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock('../../../services/bookingDeadline.service', () => ({
  default: { getDeadlinesByTrip: (...args: unknown[]) => mocks.getDeadlines(...args) },
}));
vi.mock('../../../services/location.service', () => ({
  default: { getLocationsByTrip: vi.fn().mockResolvedValue([]) },
}));

const trip = {
  id: 10,
  title: 'Japan',
  status: 'Planning',
  startDate: '2027-03-01',
  endDate: '2027-03-03',
  timezone: 'Asia/Tokyo',
} as unknown as Trip;

const custom = (overrides: Partial<CustomItem>): CustomItem =>
  ({
    id: 8,
    tripId: 10,
    typeId: null,
    name: 'Tea ceremony',
    notes: null,
    allDay: false,
    startTime: '2027-03-01T05:00:00.000Z',
    endTime: null,
    timezone: 'Asia/Tokyo',
    locationId: null,
    cost: 4000,
    currency: 'JPY',
    url: null,
    confirmationNumber: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  }) as CustomItem;

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.search}</output>;
}

function renderChronicle(
  props: { activities?: Activity[]; lodging?: Lodging[]; onOpenLegacyTab?: () => void; url?: string } = {}
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onOpenLegacyTab = props.onOpenLegacyTab ?? vi.fn();
  const { container } = render(
    <MemoryRouter initialEntries={[props.url ?? '/trips/10']}>
    <QueryClientProvider client={client}>
      <LocationProbe />
      <KeyboardShortcutsHelp />
      <TripChronicleView
        trip={trip}
        activities={props.activities ?? []}
        transportation={[]}
        lodging={props.lodging ?? []}
        locations={[]}
        journalEntries={[]}
        checklists={[]}
        companions={[]}
        totalPhotosCount={0}
        budgetData={{ budget: null, spent: 0, currency: 'JPY' }}
        onToggleChecklistItem={vi.fn()}
        onOpenLegacyTab={onOpenLegacyTab}
        onShare={vi.fn()}
      />
    </QueryClientProvider>
    </MemoryRouter>
  );
  // `screen` also sees the print copy portalled to document.body; `view` is the page itself.
  return { onOpenLegacyTab, view: within(container) };
}

describe('TripChronicleView parity with the tabbed layout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCustomItems.mockResolvedValue([
      custom({}),
      custom({ id: 9, name: 'Spa day', startTime: null, cost: null, currency: null }),
    ]);
    mocks.getExpenses.mockResolvedValue([
      // The linked expense of the tea ceremony: its cost lives on the custom block, so this row is not a second one.
      { id: 70, customItemId: 8, description: 'Tea ceremony', amount: 4000, currency: 'JPY', category: 'other', date: '2027-03-01' } as TripExpense,
    ]);
    mocks.getDeadlines.mockResolvedValue([
      {
        id: 1,
        tripId: 10,
        entityType: null,
        entityId: null,
        title: 'Cancel the ryokan',
        kind: 'cancellation',
        dueAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
        note: null,
        dismissedAt: null,
        createdAt: '2027-01-01T00:00:00.000Z',
        updatedAt: '2027-01-01T00:00:00.000Z',
      },
    ]);
    mocks.updateActivity.mockResolvedValue({});
    mocks.updateLodging.mockResolvedValue({});
    mocks.updateCustomItem.mockResolvedValue({});
  });

  it('shows a custom item as a block on its day, and counts its cost once in the day spend', async () => {
    renderChronicle();
    const block = await screen.findByRole('button', { name: /Tea ceremony/ });
    expect(within(block).getByText('Custom:')).toBeInTheDocument();
    expect(within(block).getByText(/¥4,000|JP¥4,000/)).toBeInTheDocument();
    // Budget tab (desktop side panel): the day spend is the item cost, not doubled by its linked expense.
    // The side panel's Budget tab (the phone switch is a separate radio group).
    await userEvent.click(screen.getByRole('tab', { name: 'Budget' }));
    expect(screen.getByText('Day spend').nextSibling).toHaveTextContent(/4,000/);
    expect(screen.getByText('Day spend').nextSibling).not.toHaveTextContent(/8,000/);
  });

  it('lists unscheduled activities and custom items in the Triage tray and opens one in the Inspector', async () => {
    const user = userEvent.setup();
    renderChronicle({
      activities: [{ id: 3, tripId: 10, name: 'Hike', startTime: null, endTime: null, allDay: false, timezone: null } as Activity],
    });
    const tray = await screen.findByTestId('triage-items');
    expect(await within(tray).findByRole('button', { name: 'Open Spa day' })).toBeInTheDocument();
    expect(within(tray).getByRole('button', { name: 'Open Hike' })).toBeInTheDocument();
    expect(within(tray).getByText('Ramen guide')).toBeInTheDocument();

    await user.click(within(tray).getByRole('button', { name: 'Open Spa day' }));
    // The Inspector is in the side panel (and inline on phones): both name the item and offer Edit and Delete.
    expect(screen.getAllByRole('heading', { name: 'Spa day' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Edit' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Delete' }).length).toBeGreaterThan(0);
  });

  it('schedules an unscheduled custom item as all-day, not at 10:00', async () => {
    const user = userEvent.setup();
    renderChronicle();
    const tray = await screen.findByTestId('triage-items');
    await user.click(await within(tray).findByRole('button', { name: 'Schedule Spa day on Day 1' }));
    // Midnight in Tokyo on 2027-03-01.
    expect(mocks.updateCustomItem).toHaveBeenCalledWith(9, {
      startTime: '2027-02-28T15:00:00.000Z',
      allDay: true,
    });
  });

  it('schedules an unscheduled activity as all-day', async () => {
    const user = userEvent.setup();
    renderChronicle({
      activities: [{ id: 3, tripId: 10, name: 'Hike', startTime: null, endTime: null, allDay: false, timezone: null } as Activity],
    });
    const tray = await screen.findByTestId('triage-items');
    await user.click(await within(tray).findByRole('button', { name: 'Schedule Hike on Day 1' }));
    expect(mocks.updateActivity).toHaveBeenCalledWith(3, {
      startTime: '2027-02-28T15:00:00.000Z',
      allDay: true,
      timezone: 'Asia/Tokyo',
    });
  });

  it('reaches the Triage tray and deadlines from the phone surface switcher', async () => {
    const user = userEvent.setup();
    renderChronicle();
    const surface = await screen.findByRole('radio', { name: /^Triage \(1\)$/ });
    await user.click(surface);
    const section = screen.getByRole('region', { name: 'Trip essentials' });
    expect(within(section).getByText('Triage tray')).toBeInTheDocument();
    expect(await within(section).findByText('Cancel the ryokan')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Import PDF' })).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Overview' })).toBeInTheDocument();
  });

  it('puts Links in the Quick access grid', async () => {
    const user = userEvent.setup();
    const { onOpenLegacyTab } = renderChronicle();
    await user.click(screen.getByRole('tab', { name: 'Essentials' }));
    await user.click(await screen.findByRole('button', { name: /^Links \(1\)$/ }));
    expect(onOpenLegacyTab).toHaveBeenCalledWith('links');
  });
});

describe('TripChronicleView whole-trip view, overlaps, attention and print', () => {
  const act1 = (id: number, name: string, startTime: string, endTime: string | null): Activity =>
    ({ id, tripId: 10, name, startTime, endTime, allDay: false, timezone: null, category: null } as unknown as Activity);
  // Tokyo is UTC+9: 10:00-12:00 and 11:00-13:00 on 1 March, and a day-2 visit.
  const activities = [
    act1(1, 'Museum', '2027-03-01T01:00:00.000Z', '2027-03-01T03:00:00.000Z'),
    act1(2, 'Market', '2027-03-01T02:00:00.000Z', '2027-03-01T04:00:00.000Z'),
    act1(3, 'Temple', '2027-03-02T01:00:00.000Z', null),
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCustomItems.mockResolvedValue([]);
    mocks.getExpenses.mockResolvedValue([]);
    mocks.getDeadlines.mockResolvedValue([]);
    mocks.validateTrip.mockResolvedValue(null);
  });

  it('warns on blocks that overlap in the day view', async () => {
    renderChronicle({ activities });
    await screen.findAllByText('Museum');
    expect(screen.getAllByTestId('chronicle-overlap-chip')).toHaveLength(2);
  });

  it('shows every day in one stream and selects a block on another day', async () => {
    const user = userEvent.setup();
    const { view } = renderChronicle({ activities });
    await screen.findAllByText('Museum');
    // Day view shows day 1 only.
    expect(view.queryByText('Temple')).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('radio', { name: 'Whole trip' })[0]);
    const stream = screen.getByTestId('chronicle-trip-stream');
    expect(within(stream).getByTestId('trip-day-2027-03-01')).toBeInTheDocument();
    expect(within(stream).getByTestId('trip-day-2027-03-03')).toBeInTheDocument();
    expect(within(stream).getByText('2 overlapping')).toBeInTheDocument();

    await user.click(within(stream).getByText('Temple'));
    // The Inspector opens on it and the day moves to day 2.
    expect(await screen.findAllByRole('heading', { name: 'Temple' })).not.toHaveLength(0);
    await user.click(screen.getAllByRole('radio', { name: 'Day' })[0]);
    expect((await view.findAllByText('Temple')).length).toBeGreaterThan(0);
    expect(view.queryByText('Museum')).not.toBeInTheDocument();
  });

  it('keeps the active lens in the whole-trip view', async () => {
    const user = userEvent.setup();
    const { view } = renderChronicle({ activities });
    await screen.findAllByText('Museum');
    await user.click(screen.getAllByRole('radio', { name: 'Whole trip' })[0]);
    expect(view.getByText('Temple')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Logistics/ }));
    expect(view.queryByText('Temple')).not.toBeInTheDocument();
  });

  it('prints this day and the whole trip', async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderChronicle({ activities });
    await screen.findAllByText('Museum');

    await user.click(screen.getByRole('button', { name: 'Print' }));
    await user.click(screen.getByRole('button', { name: /This day/ }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    let paper = document.body.querySelector('.print-itinerary-wrapper') as HTMLElement;
    expect(within(paper).getByText('Museum')).toBeInTheDocument();
    expect(within(paper).queryByText('Temple')).not.toBeInTheDocument();
    // Never two itineraries at once.
    expect(document.body.querySelectorAll('.print-itinerary-wrapper')).toHaveLength(1);
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    // Back to the always-mounted copy of the view on screen (here, day 1).
    expect(document.body.querySelectorAll('.print-itinerary-wrapper')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Print' }));
    await user.click(screen.getByRole('button', { name: 'Whole trip' }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(2));
    paper = document.body.querySelector('.print-itinerary-wrapper') as HTMLElement;
    expect(within(paper).getByText('Temple')).toBeInTheDocument();
    expect(within(paper).getByText('Museum')).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    print.mockRestore();
  });

  it('keeps a printable copy of the view on screen mounted, so Ctrl+P is not blank', async () => {
    const user = userEvent.setup();
    renderChronicle({ activities });
    await screen.findAllByText('Museum');
    const wrappers = () => document.body.querySelectorAll<HTMLElement>('.print-itinerary-wrapper');
    expect(wrappers()).toHaveLength(1);
    expect(within(wrappers()[0]).getByText('Museum')).toBeInTheDocument();
    expect(within(wrappers()[0]).queryByText('Temple')).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('radio', { name: 'Whole trip' })[0]);
    expect(wrappers()).toHaveLength(1);
    expect(within(wrappers()[0]).getByText('Temple')).toBeInTheDocument();
    expect(within(wrappers()[0]).getByText('Museum')).toBeInTheDocument();
  });

  it('lists what needs attention in the Plan phase and jumps to the block', async () => {
    const user = userEvent.setup();
    mocks.validateTrip.mockResolvedValue({
      tripId: 10,
      status: 'potential_issues',
      issuesByCategory: {
        SCHEDULE: [
          {
            id: 'invalid_date:3',
            category: 'SCHEDULE',
            type: 'invalid_date',
            message: 'Temple has an odd date',
            affectedItems: [3],
            isDismissed: false,
          },
        ],
        ACCOMMODATIONS: [],
        TRANSPORTATION: [],
        COMPLETENESS: [],
        DOCUMENTS: [],
      },
      totalIssues: 1,
      activeIssues: 1,
      dismissedIssues: 0,
    });
    const { view } = renderChronicle({ activities });
    await user.click((await screen.findAllByRole('button', { name: '1 thing needs attention' }))[0]);
    await user.click(screen.getAllByRole('button', { name: 'Show in plan' })[0]);
    expect((await view.findAllByText('Temple')).length).toBeGreaterThan(0);
    expect(view.queryByText('Museum')).not.toBeInTheDocument();
  });
});

describe('TripChronicleView day numbers, URL state and data states', () => {
  const act = (id: number, name: string, startTime: string): Activity =>
    ({ id, tripId: 10, name, startTime, endTime: null, allDay: false, timezone: null, category: null } as unknown as Activity);
  // Tokyo is UTC+9. Temple is on 2 March; Flight prep is on 28 February, before the trip starts.
  const activities = [
    act(1, 'Museum', '2027-03-01T01:00:00.000Z'),
    act(3, 'Temple', '2027-03-02T01:00:00.000Z'),
    act(5, 'Flight prep', '2027-02-28T01:00:00.000Z'),
  ];
  const search = () => screen.getByTestId('location').textContent;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCustomItems.mockResolvedValue([]);
    mocks.getExpenses.mockResolvedValue([]);
    mocks.getDeadlines.mockResolvedValue([]);
    mocks.validateTrip.mockResolvedValue(null);
  });

  it('numbers days from the trip start and labels a day before it', async () => {
    const user = userEvent.setup();
    renderChronicle({ activities });
    // With nothing chosen the first listed day opens: the day before the trip.
    expect(await screen.findByRole('button', { name: 'Add to Feb 28' })).toBeInTheDocument();
    const outline = screen.getByRole('heading', { name: 'Days' }).closest('div')!.parentElement!;
    expect(within(outline).getByText(/^Before the trip · /)).toBeInTheDocument();
    expect(within(outline).getByText(/^Day 1 · Mar 1/)).toBeInTheDocument();
    expect(within(outline).getByText(/^Day 3 · Mar 3/)).toBeInTheDocument();

    await user.click(within(outline).getByText(/^Day 2 · /));
    expect(screen.getByRole('button', { name: 'Add to Day 2' })).toBeInTheDocument();
    expect(search()).toBe('?day=2027-03-02');
  });

  it('opens the day and item named in the URL, in the Inspector', async () => {
    renderChronicle({ activities, url: '/trips/10?tab=chronicle&day=2027-03-02&item=activity-3' });
    expect((await screen.findAllByRole('heading', { name: 'Temple' })).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Add to Day 2' })).toBeInTheDocument();
    expect(search()).toContain('tab=chronicle');
    expect(search()).toContain('item=activity-3');
  });

  it('finds the day of an item when the URL has only an item', async () => {
    renderChronicle({ activities, url: '/trips/10?item=activity-3' });
    expect((await screen.findAllByRole('heading', { name: 'Temple' })).length).toBeGreaterThan(0);
    await waitFor(() => expect(search()).toContain('day=2027-03-02'));
    expect(screen.getByRole('button', { name: 'Add to Day 2' })).toBeInTheDocument();
  });

  it('drops values it cannot use and keeps other params', async () => {
    renderChronicle({ activities, url: '/trips/10?tab=chronicle&day=soon&item=hotel-3&view=map&place=7&phase=later' });
    await screen.findByRole('button', { name: 'Add to Feb 28' });
    await waitFor(() => expect(search()).toBe('?tab=chronicle'));
  });

  it('writes the phase only when it differs from the automatic one', async () => {
    const user = userEvent.setup();
    renderChronicle({ activities });
    await screen.findByRole('button', { name: 'Add to Feb 28' });
    await user.click(screen.getByRole('radio', { name: '3. Relive' }));
    expect(search()).toBe('?phase=relive');
    await user.click(screen.getByRole('radio', { name: '1. Plan' }));
    expect(search()).toBe('');
  });

  it('keeps the Days and Places switch in the URL', async () => {
    const user = userEvent.setup();
    renderChronicle({ activities });
    await screen.findByRole('button', { name: 'Add to Feb 28' });
    await user.click(screen.getAllByRole('radio', { name: 'Places' }).at(-1)!);
    expect(await screen.findByText('Places list')).toBeInTheDocument();
    expect(search()).toBe('?view=places');
    await user.click(screen.getAllByRole('radio', { name: 'Days' })[0]);
    expect(search()).toBe('');
  });

  it('opens an old view=cities link as Places and rewrites the URL', async () => {
    renderChronicle({ activities, url: '/trips/10?view=cities&place=7' });
    expect(await screen.findByText('Places list')).toBeInTheDocument();
    await waitFor(() => expect(search()).toBe('?view=places&place=7'));
  });

  it('opens the Inspector on the first click, even with the Map tab showing', async () => {
    const user = userEvent.setup();
    const { view } = renderChronicle({ activities, url: '/trips/10?day=2027-03-02' });
    await view.findAllByText('Temple');
    // The Map tab is showing: no Details heading yet.
    expect(screen.queryByRole('heading', { name: 'Temple' })).not.toBeInTheDocument();
    await user.click(view.getAllByText('Temple')[0]);
    expect((await screen.findAllByRole('heading', { name: 'Temple' })).length).toBeGreaterThan(0);
    expect(search()).toContain('item=activity-3');
    // Focus lands on the Details heading, and the choice is announced.
    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Details: Activity/));
    expect(document.activeElement?.tagName).toBe('H2');
    expect(screen.getByText('Showing details for Temple')).toBeInTheDocument();
  });

  it('opens the item from "Show details" under the map, and shows it inline for a phone', async () => {
    const user = userEvent.setup();
    renderChronicle({ activities, url: '/trips/10?day=2027-03-02' });
    await user.click(await screen.findByRole('button', { name: 'Show details' }));
    expect((await screen.findAllByRole('heading', { name: 'Temple' })).length).toBeGreaterThan(0);
    // The phone's inline Inspector sits under the row, with its close button.
    expect(screen.getByRole('button', { name: 'Close details' })).toBeInTheDocument();
  });

  it('says so when something fails to load, instead of showing an empty day', async () => {
    const user = userEvent.setup();
    mocks.getExpenses.mockRejectedValueOnce(new Error('boom'));
    const { view } = renderChronicle({ activities: [], url: '/trips/10?day=2027-03-02' });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Couldn't load/);
    expect(view.queryByText(/Nothing planned/)).not.toBeInTheDocument();
    mocks.getExpenses.mockResolvedValue([]);
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await view.findByText(/Nothing planned for/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('TripChronicleView keyboard shortcuts and leaving with unsaved edits', () => {
  const makeActivity = (id: number, name: string, startTime: string): Activity =>
    ({ id, tripId: 10, name, startTime, endTime: null, allDay: false, timezone: null, category: null } as unknown as Activity);
  // Tokyo is UTC+9: Museum is on 1 March, Temple on 2 March.
  const activities = [
    makeActivity(1, 'Museum', '2027-03-01T01:00:00.000Z'),
    makeActivity(3, 'Temple', '2027-03-02T01:00:00.000Z'),
  ];
  const search = () => screen.getByTestId('location').textContent;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCustomItems.mockResolvedValue([]);
    mocks.getExpenses.mockResolvedValue([]);
    mocks.getDeadlines.mockResolvedValue([]);
    mocks.validateTrip.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState(null, '', '/');
  });

  describe('shortcuts', () => {
    it('moves to the next and previous day with ] and [', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-01' });
      await screen.findByRole('button', { name: 'Add to Day 1' });
      await user.keyboard(']');
      expect(await screen.findByRole('button', { name: 'Add to Day 2' })).toBeInTheDocument();
      expect(search()).toBe('?day=2027-03-02');
      await user.keyboard('[[');
      expect(await screen.findByRole('button', { name: 'Add to Day 1' })).toBeInTheDocument();
      expect(search()).toBe('?day=2027-03-01');
    });

    it('stays put at the last day', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-03' });
      await screen.findByRole('button', { name: 'Add to Day 3' });
      await user.keyboard(']');
      expect(search()).toBe('?day=2027-03-03');
    });

    it('does nothing on t when today is not a day of the trip', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-01' });
      await screen.findByRole('button', { name: 'Add to Day 1' });
      await user.keyboard('t');
      expect(search()).toBe('?day=2027-03-01');
    });

    it('jumps to today with t when today is a day of the trip', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-03-03T03:00:00.000Z'));
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-01' });
      await screen.findByRole('button', { name: 'Add to Day 1' });
      await user.keyboard('t');
      expect(await screen.findByRole('button', { name: 'Add to Day 3' })).toBeInTheDocument();
      expect(search()).toBe('?day=2027-03-03');
    });

    it('opens Add to Day with a', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-01' });
      await screen.findByRole('button', { name: 'Add to Day 1' });
      expect(screen.queryByText('composer open')).not.toBeInTheDocument();
      await user.keyboard('a');
      expect(await screen.findByText('composer open')).toBeInTheDocument();
    });

    it('closes Details with Escape', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-02&item=activity-3' });
      expect((await screen.findAllByRole('heading', { name: 'Temple' })).length).toBeGreaterThan(0);
      await user.keyboard('{Escape}');
      await waitFor(() => expect(search()).toBe('?day=2027-03-02'));
    });

    it('goes through the discard prompt on Escape when Details has unsaved edits', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-02&item=activity-3' });
      await screen.findAllByRole('heading', { name: 'Temple' });
      await user.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
      await user.type(screen.getByLabelText('Notes'), 'Bring cash');
      // Leave the field, as a keyboard user would, then press Escape.
      (document.activeElement as HTMLElement).blur();
      await user.keyboard('{Escape}');
      expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Keep editing' }));
      expect(search()).toContain('item=activity-3');
      expect(screen.getAllByLabelText('Notes')[0]).toHaveValue('Bring cash');
    });

    it('ignores single keys while typing, with a modifier held, or with a dialog open', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-01' });
      await screen.findByRole('button', { name: 'Add to Day 1' });

      const field = document.createElement('input');
      document.body.appendChild(field);
      field.focus();
      await user.keyboard(']');
      expect(field).toHaveValue(']');
      field.remove();
      expect(search()).toBe('?day=2027-03-01');

      await user.keyboard('{Control>}]{/Control}');
      await user.keyboard('{Alt>}]{/Alt}');
      await user.keyboard('{Meta>}a{/Meta}');
      expect(search()).toBe('?day=2027-03-01');
      expect(screen.queryByText('composer open')).not.toBeInTheDocument();

      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      document.body.appendChild(dialog);
      await user.keyboard(']');
      expect(search()).toBe('?day=2027-03-01');
      dialog.remove();
    });

    it('lists the Chronicle keys, and the search key, in the help dialog', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-01' });
      await screen.findByRole('button', { name: 'Add to Day 1' });
      await user.keyboard('?');
      const help = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
      expect(within(help).getByRole('heading', { name: 'Trip' })).toBeInTheDocument();
      ['Previous day', 'Next day', 'Go to today', 'Add to the day', 'Close Details', 'Search and commands'].forEach(
        (text) => expect(within(help).getByText(text)).toBeInTheDocument()
      );
    });
  });

  describe('leaving the page', () => {
    const editDetails = async (user: ReturnType<typeof userEvent.setup>) => {
      await screen.findAllByRole('heading', { name: 'Temple' });
      await user.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
      await user.type(screen.getByLabelText('Notes'), 'Bring cash');
    };
    // What a link does in the app: a history push, outside the router's own state.
    const followLink = (url: string) => act(() => window.history.pushState({ idx: 1 }, '', url));

    it('asks before following a link away while Details has unsaved edits', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-02&item=activity-3' });
      await editDetails(user);

      followLink('/dashboard');
      expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
      expect(window.location.pathname).toBe('/');

      await user.click(screen.getByRole('button', { name: 'Keep editing' }));
      expect(window.location.pathname).toBe('/');
      expect(screen.getByLabelText('Notes')).toHaveValue('Bring cash');

      followLink('/dashboard');
      await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
      await waitFor(() => expect(window.location.pathname).toBe('/dashboard'));
    });

    it('does not ask when nothing is edited', async () => {
      renderChronicle({ activities, url: '/trips/10?day=2027-03-02&item=activity-3' });
      await screen.findAllByRole('heading', { name: 'Temple' });
      followLink('/dashboard');
      expect(window.location.pathname).toBe('/dashboard');
      expect(screen.queryByText('Discard unsaved changes?')).not.toBeInTheDocument();
    });

    it('does not ask when the Chronicle rewrites its own day, item or view parameters', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-02&item=activity-3' });
      await editDetails(user);

      act(() => window.history.replaceState(null, '', '/?day=2027-03-03&item=activity-1&view=trip&phase=live'));
      expect(window.location.search).toBe('?day=2027-03-03&item=activity-1&view=trip&phase=live');
      expect(screen.queryByText('Discard unsaved changes?')).not.toBeInTheDocument();
    });

    it('asks before leaving with an Add to Day form that has edits', async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-01' });
      await user.click(await screen.findByRole('button', { name: 'Add to Day 1' }));
      await user.click(await screen.findByText('composer open'));

      followLink('/dashboard');
      expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
      expect(screen.getByText('Your edits to this form will be lost.')).toBeInTheDocument();
    });
  });
});
