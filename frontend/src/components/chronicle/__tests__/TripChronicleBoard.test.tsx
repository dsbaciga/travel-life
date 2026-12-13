import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { configure, render, screen, within, waitFor, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import toast, { Toaster } from 'react-hot-toast';
import {
  rectIntersection,
  type DndContextProps,
  type DragEndEvent,
  type DragStartEvent,
  type Announcements,
} from '@dnd-kit/core';
import KeyboardShortcutsHelp from '../../KeyboardShortcutsHelp';
import TripChronicleView from '../TripChronicleView';
import { BOARD_TRIAGE_TARGET } from '../ChronicleBoardView';
import { boardCollisionDetection } from '../boardCollision';
import type { ChronicleDragData } from '../ChronicleDraggable';
import weatherService from '../../../services/weather.service';
import { useTripCommandStore } from '../../../store/tripCommandStore';
import { buildDayChronicle, buildUnscheduledChronicle, type ChronicleBlock } from '../../../utils/dayChronicle';
import type { Trip } from '../../../types/trip';
import type { Activity } from '../../../types/activity';
import type { Lodging } from '../../../types/lodging';
import type { Transportation } from '../../../types/transportation';
import type { CustomItem } from '../../../types/customItem';
import type { JournalEntry } from '../../../types/journalEntry';
import type { FoodLogEntry } from '../../../types/foodLog';

// Whole-page tests: opening the Board, a dialog and typing in it take a few seconds, more when the full suite
// runs in parallel. The inner waitFor timeouts stay well below this.
vi.setConfig({ testTimeout: 20_000 });
configure({ asyncUtilTimeout: 5000 });

const mocks = vi.hoisted(() => ({
  updateActivity: vi.fn(),
  updateTransportation: vi.fn(),
  updateLodging: vi.fn(),
  updateCustomItem: vi.fn(),
  updateFood: vi.fn(),
  updateJournal: vi.fn(),
  getCustomItems: vi.fn(),
  getFoodLogs: vi.fn(),
  validateTrip: vi.fn(),
  access: { canEdit: true },
}));

// DndContext is the real one, but its props are recorded so a test can call the drag handlers the way
// dnd-kit would: jsdom has no layout to drag across.
const dnd = vi.hoisted(() => ({ props: null as DndContextProps | null }));
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      dnd.props = props;
      return <actual.DndContext {...props} />;
    },
  };
});

vi.mock('../../../hooks/useTripEditAccess', () => ({
  useTripEditAccess: () => ({ canEdit: mocks.access.canEdit, isOwner: mocks.access.canEdit, isLoading: false }),
}));
vi.mock('../../../services/trip.service', () => ({
  default: { validateTrip: (...args: unknown[]) => mocks.validateTrip(...args), dismissValidationIssue: vi.fn() },
}));
vi.mock('../../../services/weather.service', () => ({
  default: { getWeatherForTrip: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../cities/TripCitiesView', () => ({
  default: ({
    onOpenItem,
  }: {
    onOpenItem: (item: { type: 'activity' | 'custom'; id: number; dayKey: string | null }) => void;
  }) => (
    <div>
      Places list
      <button type="button" onClick={() => onOpenItem({ type: 'activity', id: 1, dayKey: '2027-03-01' })}>
        open Museum from Places
      </button>
      <button type="button" onClick={() => onOpenItem({ type: 'activity', id: 3, dayKey: null })}>
        open Hike from Places
      </button>
    </div>
  ),
}));
vi.mock('../views/ChroniclePhotosView', () => ({ default: () => <div>Photos workspace</div> }));
vi.mock('../views/ChronicleBudgetView', () => ({ default: () => <div>Budget workspace</div> }));
vi.mock('../views/ChronicleEssentialsView', () => ({ default: () => <div>Essentials workspace</div> }));
vi.mock('../../agenda/AgendaMap', () => ({ default: () => <div>map</div> }));
// Stands in for the composer: shows when it is open and which day it is for.
vi.mock('../TripItemComposerModal', () => ({
  default: ({
    isOpen,
    dayKey,
    dayLabel,
    initialNoDay,
  }: {
    isOpen: boolean;
    dayKey?: string | null;
    dayLabel?: string;
    initialNoDay?: boolean;
  }) =>
    isOpen ? (
      <div data-testid="composer" data-no-day={String(Boolean(initialNoDay))} data-target={`${dayLabel} ${dayKey}`}>
        composer open
      </div>
    ) : null,
}));
vi.mock('../DayPhotoStrip', () => ({ default: () => null }));
vi.mock('../../../services/activity.service', () => ({
  default: { updateActivity: (...args: unknown[]) => mocks.updateActivity(...args), deleteActivity: vi.fn() },
}));
vi.mock('../../../services/transportation.service', () => ({
  default: {
    updateTransportation: (...args: unknown[]) => mocks.updateTransportation(...args),
    deleteTransportation: vi.fn(),
  },
}));
vi.mock('../../../services/lodging.service', () => ({
  default: { updateLodging: (...args: unknown[]) => mocks.updateLodging(...args), deleteLodging: vi.fn() },
}));
vi.mock('../../../services/foodLog.service', () => ({
  foodLogService: {
    getEntriesByTrip: (...args: unknown[]) => mocks.getFoodLogs(...args),
    updateEntry: (...args: unknown[]) => mocks.updateFood(...args),
    deleteEntry: vi.fn(),
  },
}));
vi.mock('../../../services/expense.service', () => ({
  expenseService: {
    getExpensesByTrip: vi.fn().mockResolvedValue([]),
    updateExpense: vi.fn(),
    deleteExpense: vi.fn(),
  },
}));
vi.mock('../../../services/entityLink.service', () => ({
  default: { getLinksByTargetType: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../../services/savedLink.service', () => ({
  default: { getSavedLinksByTrip: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../../services/journalEntry.service', () => ({
  default: {
    updateJournalEntry: (...args: unknown[]) => mocks.updateJournal(...args),
    deleteJournalEntry: vi.fn(),
    createJournalEntry: vi.fn(),
  },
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
  default: { getDeadlinesByTrip: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../../services/location.service', () => ({
  default: { getLocationsByTrip: vi.fn().mockResolvedValue([]) },
}));

// ---------------------------------------------------------------------------------------------
// Fixtures. Tokyo is UTC+9, so 2027-03-01T01:00Z is 10:00 on Day 1 and 2027-03-01T15:00Z is
// midnight at the start of Day 2.
// ---------------------------------------------------------------------------------------------

const TRIP_TZ = 'Asia/Tokyo';
const DAY1 = '2027-03-01';
const DAY2 = '2027-03-02';
const DAY3 = '2027-03-03';

const trip = {
  id: 10,
  title: 'Japan',
  status: 'Planning',
  startDate: DAY1,
  endDate: DAY3,
  timezone: TRIP_TZ,
} as unknown as Trip;

const activity = (overrides: Partial<Activity>): Activity =>
  ({
    id: 1,
    tripId: 10,
    name: 'Museum',
    startTime: '2027-03-01T01:00:00.000Z',
    endTime: '2027-03-01T03:00:00.000Z',
    allDay: false,
    timezone: null,
    category: null,
    ...overrides,
  }) as unknown as Activity;

const museum = activity({});
// All-day: undoing its move must bring the flag back.
const market = activity({ id: 2, name: 'Market', startTime: '2027-03-01T15:00:00.000Z', endTime: null, allDay: true });
const hike = activity({ id: 3, name: 'Hike', startTime: null, endTime: null });
const onsen = activity({ id: 4, name: 'Onsen', startTime: '2027-03-03T05:00:00.000Z', endTime: null });

const train = {
  id: 5,
  tripId: 10,
  type: 'train',
  departureTime: '2027-03-02T00:00:00.000Z',
  arrivalTime: '2027-03-02T03:30:00.000Z',
  startTimezone: TRIP_TZ,
  endTimezone: TRIP_TZ,
  fromLocationName: 'Tokyo',
  toLocationName: 'Kyoto',
} as unknown as Transportation;
const undatedLeg = {
  id: 6,
  tripId: 10,
  type: 'bus',
  departureTime: null,
  arrivalTime: null,
  startTimezone: null,
  endTimezone: null,
  fromLocationName: 'Osaka',
  toLocationName: 'Nara',
} as unknown as Transportation;

const ryokan = {
  id: 20,
  tripId: 10,
  type: 'hotel',
  name: 'Ryokan',
  checkInDate: '2027-03-01T06:00:00.000Z',
  checkOutDate: '2027-03-03T01:00:00.000Z',
  timezone: TRIP_TZ,
} as unknown as Lodging;

const customItem = (overrides: Partial<CustomItem>): CustomItem =>
  ({
    id: 8,
    tripId: 10,
    typeId: null,
    name: 'Tea ceremony',
    notes: null,
    allDay: false,
    startTime: '2027-03-01T05:00:00.000Z',
    endTime: '2027-03-01T07:00:00.000Z',
    timezone: TRIP_TZ,
    locationId: null,
    cost: null,
    currency: null,
    url: null,
    confirmationNumber: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  }) as CustomItem;
const tea = customItem({});
const spa = customItem({ id: 9, name: 'Spa day', startTime: null, endTime: null });

const meal = {
  id: 40,
  tripId: 10,
  restaurantName: 'Ichiran',
  dish: null,
  date: DAY2,
  activityId: null,
  locationId: null,
} as unknown as FoodLogEntry;
const journalEntry = {
  id: 30,
  tripId: 10,
  title: 'Evening notes',
  content: '',
  date: DAY2,
} as unknown as JournalEntry;

interface Fixtures {
  activities: Activity[];
  transportation: Transportation[];
  lodging: Lodging[];
  journalEntries: JournalEntry[];
}
const baseFixtures: Fixtures = {
  activities: [museum, market, hike, onsen],
  transportation: [train, undatedLeg],
  lodging: [],
  journalEntries: [journalEntry],
};

const resolveTz = (tz: string | null | undefined) => tz || TRIP_TZ;
const builderInput = (fx: Fixtures) => ({
  activities: fx.activities,
  transportation: fx.transportation,
  lodging: fx.lodging,
  locations: [],
  locationLinks: [],
  journalEntries: fx.journalEntries,
  foodLogs: [meal],
  expenses: [],
  customItems: [tea, spa],
  resolveTimezone: resolveTz,
});

/** The block the real builder makes for `key` on `day`. */
function blockOn(day: string, key: string, fx: Fixtures = baseFixtures): ChronicleBlock {
  const found = buildDayChronicle({ ...builderInput(fx), dayKey: day }).find((b) => b.key === key);
  if (!found) throw new Error(`no ${key} on ${day}`);
  return found;
}
/** The block the real builder puts in the "No day yet" column. */
function undatedBlock(key: string): ChronicleBlock {
  const found = buildUnscheduledChronicle(builderInput(baseFixtures)).find((b) => b.key === key);
  if (!found) throw new Error(`no undated ${key}`);
  return found;
}
const fromDay = (day: string, key: string, fx?: Fixtures): ChronicleDragData => ({
  source: 'stream',
  block: blockOn(day, key, fx),
  fromDay: day,
});
const fromTriage = (key: string): ChronicleDragData => ({ source: 'triage', block: undatedBlock(key), fromDay: null });

// ---------------------------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------------------------

/** A window whose width can change, so "narrowing below desktop" can be done. */
const media = {
  width: 1280,
  listeners: new Set<{ query: string; callback: () => void }>(),
};
function queryMatches(query: string): boolean {
  const min = /min-width:\s*(\d+)px/.exec(query);
  if (min) return media.width >= Number(min[1]);
  const max = /max-width:\s*(\d+)px/.exec(query);
  if (max) return media.width <= Number(max[1]);
  return false;
}
function installMatchMedia() {
  media.width = 1280;
  media.listeners.clear();
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      get matches() {
        return queryMatches(query);
      },
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (_type: string, callback: () => void) => media.listeners.add({ query, callback }),
      removeEventListener: (_type: string, callback: () => void) => {
        media.listeners.forEach((entry) => {
          if (entry.callback === callback) media.listeners.delete(entry);
        });
      },
      dispatchEvent: () => false,
    }),
  });
}
function setWidth(width: number) {
  media.width = width;
  act(() => media.listeners.forEach((entry) => entry.callback()));
}

/** Every Board column scrolled into view, in order. */
const scrolledDays: string[] = [];

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.search}</output>;
}
function GoTo({ to }: { to: string }) {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(to)}>
      go to {to}
    </button>
  );
}

interface MountProps extends Partial<Fixtures> {
  url?: string;
  goTo?: string;
}

function mount(props: MountProps = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (p: MountProps) => (
    <MemoryRouter initialEntries={[props.url ?? '/trips/10']}>
      <QueryClientProvider client={client}>
        <Toaster />
        <LocationProbe />
        {props.goTo && <GoTo to={props.goTo} />}
        <KeyboardShortcutsHelp />
        <TripChronicleView
          trip={trip}
          activities={p.activities ?? baseFixtures.activities}
          transportation={p.transportation ?? baseFixtures.transportation}
          lodging={p.lodging ?? baseFixtures.lodging}
          locations={[]}
          journalEntries={p.journalEntries ?? baseFixtures.journalEntries}
          checklists={[]}
          companions={[]}
          totalPhotosCount={0}
          budgetData={{ budget: null, spent: 0, currency: 'JPY' }}
          onToggleChecklistItem={vi.fn()}
          onShare={vi.fn()}
        />
      </QueryClientProvider>
    </MemoryRouter>
  );
  const result = render(tree(props));
  return { ...result, rerenderWith: (next: MountProps) => result.rerender(tree(next)) };
}

async function openBoard(props: MountProps = {}) {
  const user = userEvent.setup();
  const result = mount(props);
  await user.click(screen.getAllByRole('radio', { name: 'Board' })[0]);
  await screen.findByTestId('chronicle-board-view');
  // The custom items come from a query: once one is on the Board, the trip's data is in.
  await within(screen.getByTestId(`board-column-${DAY1}`)).findByRole('button', { name: /Tea ceremony/ });
  await waitFor(() => expect(screen.queryByText(/Loading this trip/)).not.toBeInTheDocument());
  return { user, ...result };
}

async function dropOn(data: ChronicleDragData, targetDay: string | null) {
  await act(async () => {
    await dnd.props!.onDragEnd!(dragEvent(data, targetDay));
  });
}
const dragEvent = (data: ChronicleDragData, targetDay: string | null) =>
  ({
    active: { id: `drag-${data.block.key}`, data: { current: data } },
    over: targetDay === null ? null : { id: `over-${targetDay}`, data: { current: { targetDay } } },
  }) as unknown as DragEndEvent;

const toastText = () =>
  Array.from(document.querySelectorAll('[role="status"]'))
    .map((el) => el.textContent ?? '')
    .join(' | ');
// An Undo refetches the whole trip before it reports back.
const SLOW = { timeout: 5000 };
const noRequest = () => {
  expect(mocks.updateActivity).not.toHaveBeenCalled();
  expect(mocks.updateCustomItem).not.toHaveBeenCalled();
  expect(mocks.updateTransportation).not.toHaveBeenCalled();
  expect(mocks.updateLodging).not.toHaveBeenCalled();
  expect(mocks.updateFood).not.toHaveBeenCalled();
  expect(mocks.updateJournal).not.toHaveBeenCalled();
};
const announcements = () => dnd.props!.accessibility!.announcements as Announcements;
const search = () => screen.getByTestId('location').textContent;
const dayRadio = () => screen.getAllByRole('radio', { name: 'Day' })[0];

beforeEach(() => {
  vi.clearAllMocks();
  installMatchMedia();
  mocks.access.canEdit = true;
  mocks.getCustomItems.mockResolvedValue([tea, spa]);
  mocks.getFoodLogs.mockResolvedValue([meal]);
  mocks.validateTrip.mockResolvedValue(null);
  for (const fn of [
    mocks.updateActivity,
    mocks.updateTransportation,
    mocks.updateLodging,
    mocks.updateCustomItem,
    mocks.updateFood,
    mocks.updateJournal,
  ]) {
    fn.mockResolvedValue({});
  }
  scrolledDays.length = 0;
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
    const day = this.getAttribute('data-board-day');
    if (day) scrolledDays.push(day);
  });
  dnd.props = null;
});

afterEach(() => {
  act(() => {
    toast.remove();
  });
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------------------------

describe('Trip Board: dropping on "No day yet"', () => {
  it.each([
    [
      'an activity',
      () => fromDay(DAY1, 'activity-1'),
      () => mocks.updateActivity,
      1,
      { startTime: null, endTime: null, allDay: false },
      { startTime: '2027-03-01T01:00:00.000Z', endTime: '2027-03-01T03:00:00.000Z', allDay: false },
      'Museum',
    ],
    [
      'an all-day activity',
      () => fromDay(DAY2, 'activity-2'),
      () => mocks.updateActivity,
      2,
      { startTime: null, endTime: null, allDay: false },
      { startTime: '2027-03-01T15:00:00.000Z', endTime: null, allDay: true },
      'Market',
    ],
    [
      'a custom item',
      () => fromDay(DAY1, 'custom-8'),
      () => mocks.updateCustomItem,
      8,
      { startTime: null, endTime: null, allDay: false },
      { startTime: '2027-03-01T05:00:00.000Z', endTime: '2027-03-01T07:00:00.000Z', allDay: false },
      'Tea ceremony',
    ],
    [
      'transport',
      () => fromDay(DAY2, 'transportation-5'),
      () => mocks.updateTransportation,
      5,
      { departureTime: null, arrivalTime: null },
      { departureTime: '2027-03-02T00:00:00.000Z', arrivalTime: '2027-03-02T03:30:00.000Z' },
      'Tokyo to Kyoto',
    ],
  ])('sends the exact patch for %s and Undo sends back what was stored', async (_label, drag, service, id, patch, undo, title) => {
    await openBoard();
    await dropOn(drag(), BOARD_TRIAGE_TARGET);

    expect(service()).toHaveBeenCalledTimes(1);
    expect(service()).toHaveBeenCalledWith(id, patch);
    await waitFor(() => expect(toastText()).toContain(`Moved ${title} to No day yet.`));

    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(service()).toHaveBeenCalledTimes(2));
    expect(service()).toHaveBeenLastCalledWith(id, undo);
    await waitFor(() => expect(toastText()).toContain('Put back on its day.'), SLOW);
  });

  it('sends one Undo however fast it is clicked twice', async () => {
    await openBoard();
    await dropOn(fromDay(DAY1, 'activity-1'), BOARD_TRIAGE_TARGET);
    const undo = await screen.findByRole('button', { name: 'Undo' });

    let release: () => void = () => {};
    mocks.updateActivity.mockImplementationOnce(() => new Promise<void>((resolve) => (release = () => resolve())));
    fireEvent.click(undo);
    fireEvent.click(undo);
    release();

    await waitFor(() => expect(toastText()).toContain('Put back on its day.'), SLOW);
    // The move, and one Undo.
    expect(mocks.updateActivity).toHaveBeenCalledTimes(2);
  });

  it('offers a second try when Undo itself fails', async () => {
    await openBoard();
    await dropOn(fromDay(DAY1, 'activity-1'), BOARD_TRIAGE_TARGET);
    mocks.updateActivity.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(toastText()).toContain("Couldn't undo that move. Try again."));
    fireEvent.click(screen.getAllByRole('button', { name: 'Undo' })[0]);
    await waitFor(() => expect(mocks.updateActivity).toHaveBeenCalledTimes(3));
  });

  it('says "Try again." and offers no Undo when the save fails', async () => {
    await openBoard();
    mocks.updateActivity.mockRejectedValueOnce(new Error('offline'));
    await dropOn(fromDay(DAY1, 'activity-1'), BOARD_TRIAGE_TARGET);
    await waitFor(() => expect(toastText()).toContain("Couldn't move that item to No day yet. Try again."));
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(toastText()).not.toContain('Moved Museum');
  });

  it('refuses a stay, a meal and a journal entry with a toast and sends nothing', async () => {
    await openBoard({ lodging: [ryokan] });
    const withStay: Fixtures = { ...baseFixtures, lodging: [ryokan] };
    for (const drag of [
      fromDay(DAY1, 'lodging-20-check-in', withStay),
      fromDay(DAY2, 'food-40'),
      fromDay(DAY2, 'journal-30'),
    ]) {
      await dropOn(drag, BOARD_TRIAGE_TARGET);
    }
    await waitFor(() => expect(screen.getAllByText("That kind of item can't go to No day yet. Open it to change its day.")).toHaveLength(3));
    noRequest();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('does nothing for an item that already has no day', async () => {
    await openBoard();
    await dropOn(fromTriage('activity-3'), BOARD_TRIAGE_TARGET);
    noRequest();
    expect(toastText()).not.toMatch(/Moved|Couldn't|can't go/);
  });

  it('does nothing when the drop lands on no target', async () => {
    await openBoard();
    await dropOn(fromDay(DAY1, 'activity-1'), null);
    noRequest();
  });
});

describe('Trip Board: dropping on a day', () => {
  it('moves an activity with the shifted times and says where it went', async () => {
    await openBoard();
    await dropOn(fromDay(DAY1, 'activity-1'), DAY2);
    expect(mocks.updateActivity).toHaveBeenCalledTimes(1);
    expect(mocks.updateActivity).toHaveBeenCalledWith(1, {
      startTime: '2027-03-02T01:00:00.000Z',
      endTime: '2027-03-02T03:00:00.000Z',
    });
    await waitFor(() => expect(toastText()).toContain('Moved Museum to Day 2.'));
  });

  it.each([
    ['a custom item', () => fromDay(DAY1, 'custom-8'), () => mocks.updateCustomItem, [8, { startTime: '2027-03-03T05:00:00.000Z', endTime: '2027-03-03T07:00:00.000Z' }]],
    ['a journal entry', () => fromDay(DAY2, 'journal-30'), () => mocks.updateJournal, [30, { entryDate: DAY3 }]],
    ['a meal', () => fromDay(DAY2, 'food-40'), () => mocks.updateFood, [10, 40, { date: DAY3 }]],
  ])('moves %s to the day it was dropped on', async (_label, drag, service, args) => {
    await openBoard();
    await dropOn(drag(), DAY3);
    expect(service()).toHaveBeenCalledTimes(1);
    expect(service()).toHaveBeenCalledWith(...args);
  });

  it('does nothing when a card is dropped on its own day', async () => {
    await openBoard();
    await dropOn(fromDay(DAY1, 'activity-1'), DAY1);
    noRequest();
    expect(toastText()).not.toMatch(/Moved|Couldn't/);
  });

  it('schedules an undated activity on the day as all-day', async () => {
    await openBoard();
    await dropOn(fromTriage('activity-3'), DAY2);
    expect(mocks.updateActivity).toHaveBeenCalledTimes(1);
    expect(mocks.updateActivity).toHaveBeenCalledWith(3, {
      startTime: '2027-03-01T15:00:00.000Z',
      allDay: true,
      timezone: TRIP_TZ,
    });
    await waitFor(() => expect(toastText()).toContain('Scheduled "Hike" on Day 2 as all-day.'));
  });

  it('schedules undated transport at the start of the day and opens it to set the time', async () => {
    await openBoard();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await dropOn(fromTriage('transportation-6'), DAY2);
    expect(mocks.updateTransportation).toHaveBeenCalledWith(6, {
      departureTime: '2027-03-01T15:00:00.000Z',
      startTimezone: TRIP_TZ,
    });
    await waitFor(() => expect(toastText()).toContain('Set its time in Details.'));
    expect(await screen.findByRole('dialog', { name: /Osaka to Nara/ })).toBeInTheDocument();
  });

  it('offers to shift the later days when an anchor booking moves, and shifts them on request', async () => {
    await openBoard();
    await dropOn(fromDay(DAY2, 'transportation-5'), DAY3);
    expect(mocks.updateTransportation).toHaveBeenCalledWith(5, {
      departureTime: '2027-03-03T00:00:00.000Z',
      arrivalTime: '2027-03-03T03:30:00.000Z',
    });
    await waitFor(() => expect(toastText()).toContain('Moved Tokyo to Kyoto (+1 day). Shift the next 1 item too?'));
    expect(mocks.updateActivity).not.toHaveBeenCalled();

    fireEvent.click(await screen.findByRole('button', { name: 'Shift all' }));
    await waitFor(() =>
      expect(mocks.updateActivity).toHaveBeenCalledWith(4, {
        startTime: '2027-03-04T05:00:00.000Z',
        endTime: undefined,
      })
    );
  });

  it('makes no shift offer when an ordinary item moves', async () => {
    await openBoard();
    await dropOn(fromDay(DAY1, 'activity-1'), DAY3);
    await waitFor(() => expect(toastText()).toContain('Moved Museum to Day 3.'));
    expect(screen.queryByRole('button', { name: 'Shift all' })).not.toBeInTheDocument();
  });
});

describe('Trip Board: dragging a stay card', () => {
  const stayFixtures = { ...baseFixtures, lodging: [ryokan] };

  it('moves only the check-out when the check-out card is dropped on another day', async () => {
    await openBoard({ lodging: [ryokan] });
    await dropOn(fromDay('2027-03-03', 'lodging-20-check-out', stayFixtures), DAY2);
    expect(mocks.updateLodging).toHaveBeenCalledTimes(1);
    // Same 10:00 Tokyo wall-clock time, one day earlier; the check-in is not sent.
    expect(mocks.updateLodging).toHaveBeenCalledWith(20, { checkOutDate: '2027-03-02T01:00:00.000Z' });
  });

  it('saves nothing and says why when the check-out would not be after the check-in', async () => {
    await openBoard({ lodging: [ryokan] });
    // 10:00 on Day 1 is before the 15:00 check-in on Day 1.
    await dropOn(fromDay('2027-03-03', 'lodging-20-check-out', stayFixtures), DAY1);
    noRequest();
    await waitFor(() => expect(toastText()).toContain('Check-out has to come after check-in.'));
  });
});

describe('Trip Board: where dragging is enabled', () => {
  const boardCard = (title: RegExp) =>
    within(screen.getByTestId(`board-column-${DAY1}`)).getByRole('button', { name: title }).closest('.cursor-grab');

  it.each(['plan', 'go', 'relive'])('is on in the %s phase', async (phase) => {
    await openBoard({ url: `/trips/10?phase=${phase}` });
    expect(boardCard(/Museum/)).not.toBeNull();
    // The "No day yet" column too.
    expect(screen.getByTestId('board-column-triage').querySelector('.cursor-grab')).not.toBeNull();
  });

  it('is on in the Day view only in the Plan phase', async () => {
    for (const [phase, expected] of [
      ['plan', true],
      ['go', false],
      ['relive', false],
    ] as const) {
      const { unmount } = mount({ url: `/trips/10?phase=${phase}` });
      await waitFor(() => expect(document.querySelector(`[data-block-id="${DAY1}|activity-1"]`)).not.toBeNull());
      const row = document.querySelector(`[data-block-id="${DAY1}|activity-1"]`)!;
      expect(row.closest('.cursor-grab') !== null, `phase ${phase}`).toBe(expected);
      unmount();
    }
  });

  it('is off for a view-only collaborator, on the Board and in the Day view', async () => {
    mocks.access.canEdit = false;
    const { unmount } = await openBoard();
    expect(boardCard(/Museum/)).toBeNull();
    expect(screen.getByTestId('board-column-triage').querySelector('.cursor-grab')).toBeNull();
    unmount();

    mount();
    await waitFor(() => expect(document.querySelector(`[data-block-id="${DAY1}|activity-1"]`)).not.toBeNull());
    expect(document.querySelector(`[data-block-id="${DAY1}|activity-1"]`)!.closest('.cursor-grab')).toBeNull();
  });

  it('is off while Details has unsaved edits, so a drop cannot race a save', async () => {
    const { user } = await openBoard();
    await user.click(within(screen.getByTestId(`board-column-${DAY1}`)).getByRole('button', { name: /Museum/ }));
    const dialog = await screen.findByRole('dialog', { name: /Museum/ });
    await user.click(within(dialog).getByRole('button', { name: 'Edit' }));
    await user.type(within(dialog).getByLabelText('Notes'), 'x');
    await waitFor(() => expect(boardCard(/Tea ceremony/)).toBeNull());
  });
});

describe('Trip Board: collision detection', () => {
  it('is the Board one on the Board and the plain one in the Day view', async () => {
    mount();
    await waitFor(() => expect(dnd.props).not.toBeNull());
    expect(dnd.props!.collisionDetection).toBe(rectIntersection);

    await userEvent.click(screen.getAllByRole('radio', { name: 'Board' })[0]);
    await screen.findByTestId('chronicle-board-view');
    expect(dnd.props!.collisionDetection).toBe(boardCollisionDetection);

    await userEvent.click(dayRadio());
    await waitFor(() => expect(screen.queryByTestId('chronicle-board-view')).not.toBeInTheDocument());
    expect(dnd.props!.collisionDetection).toBe(rectIntersection);
  });
});

describe('Trip Board: screen-reader announcements', () => {
  const event = (data: ChronicleDragData, targetDay: string | null) => dragEvent(data, targetDay);

  it('says what was picked up and cancelled', async () => {
    await openBoard();
    const data = fromDay(DAY1, 'activity-1');
    expect(announcements().onDragStart!(event(data, null) as unknown as DragStartEvent)).toBe('Picked up Museum.');
    expect(announcements().onDragCancel!(event(data, null))).toBe('Cancelled. Museum was not moved.');
  });

  it('names the day an item moved to, and No day yet', async () => {
    await openBoard();
    const data = fromDay(DAY1, 'activity-1');
    expect(announcements().onDragOver!(event(data, DAY2))).toBe('Museum is over Day 2.');
    expect(announcements().onDragEnd!(event(data, DAY2))).toBe('Dropped Museum on Day 2.');
    expect(announcements().onDragOver!(event(data, BOARD_TRIAGE_TARGET))).toBe('Museum is over No day yet.');
    expect(announcements().onDragEnd!(event(data, BOARD_TRIAGE_TARGET))).toBe('Dropped Museum on No day yet.');
    expect(announcements().onDragEnd!(event(fromTriage('activity-3'), DAY3))).toBe('Dropped Hike on Day 3.');
  });

  it('says a refused drop was not moved', async () => {
    await openBoard({ lodging: [ryokan] });
    const stay = fromDay(DAY1, 'lodging-20-check-in', { ...baseFixtures, lodging: [ryokan] });
    const title = stay.block.title;
    expect(announcements().onDragOver!(event(stay, BOARD_TRIAGE_TARGET))).toBe(`${title} can't move there.`);
    expect(announcements().onDragEnd!(event(stay, BOARD_TRIAGE_TARGET))).toBe(`Dropped ${title}. It was not moved.`);
    // An item with no day dropped back on No day yet is refused too.
    expect(announcements().onDragEnd!(event(fromTriage('activity-3'), BOARD_TRIAGE_TARGET))).toBe(
      'Dropped Hike. It was not moved.'
    );
  });

  it('says a same-day drop was not moved, and a drop on nothing is not over a day', async () => {
    await openBoard();
    const data = fromDay(DAY1, 'activity-1');
    expect(announcements().onDragEnd!(event(data, DAY1))).toBe('Dropped Museum. It was not moved.');
    expect(announcements().onDragOver!(event(data, DAY1))).toBe("Museum can't move there.");
    expect(announcements().onDragOver!(event(data, null))).toBe('Museum is not over a day.');
  });
});

describe('Trip Board: the details dialog', () => {
  const openMuseum = async (phase = 'plan') => {
    const board = await openBoard({ url: `/trips/10?phase=${phase}` });
    await board.user.click(within(screen.getByTestId(`board-column-${DAY1}`)).getByRole('button', { name: /Museum/ }));
    const dialog = await screen.findByRole('dialog', { name: /Museum/ });
    return { ...board, dialog };
  };
  const typeNotes = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, text: string) => {
    await user.click(within(dialog).getByRole('button', { name: 'Edit' }));
    await user.type(within(dialog).getByLabelText('Notes'), text);
  };

  it('shows the after-sunset note of the item own day, not the selected day', async () => {
    // Day 3, 5:55 PM JST; that day's sunset is 6:00 PM JST. Day 1 is the selected day and has no weather.
    vi.mocked(weatherService.getWeatherForTrip).mockResolvedValue([
      {
        id: 1,
        tripId: 10,
        locationId: null,
        date: DAY3,
        temperatureHigh: 60,
        temperatureLow: 45,
        conditions: 'Clear',
        precipitation: 0,
        humidity: 40,
        windSpeed: 5,
        sunrise: '2027-03-02T21:30:00.000Z',
        sunset: '2027-03-03T09:00:00.000Z',
        fetchedAt: '2027-02-01T00:00:00.000Z',
        createdAt: '2027-02-01T00:00:00.000Z',
      },
    ] as never);
    const ridge = activity({ id: 11, name: 'Ridge Hike', startTime: '2027-03-03T08:55:00.000Z', endTime: null });
    const board = await openBoard({ activities: [...baseFixtures.activities, ridge] });
    await board.user.click(
      await within(screen.getByTestId(`board-column-${DAY3}`)).findByRole('button', { name: /Ridge Hike/ })
    );
    const dialog = await screen.findByRole('dialog', { name: /Ridge Hike/ });
    expect(
      await within(dialog).findByText('Sunset is at 6:00 PM. This outdoor stop starts at 5:55 PM, just before dark.')
    ).toBeInTheDocument();
  });

  it('opens from a card and marks it', async () => {
    const { dialog } = await openMuseum();
    expect(within(dialog).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(
      within(screen.getByTestId(`board-column-${DAY1}`)).getByRole('button', { name: /Museum/ })
    ).toHaveAttribute('aria-current', 'true');
  });

  it('asks before closing over unsaved edits, and "Keep editing" keeps the typed text', async () => {
    const { user, dialog } = await openMuseum();
    await typeNotes(user, dialog, 'Cash');
    await user.click(within(dialog).getByRole('button', { name: 'Close modal' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByRole('dialog', { name: /Museum/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('Cash');

    await user.click(within(screen.getByRole('dialog', { name: /Museum/ })).getByRole('button', { name: 'Close modal' }));
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Museum/ })).not.toBeInTheDocument());
  });

  it('closes without a question when nothing was typed', async () => {
    const { user, dialog } = await openMuseum();
    await user.click(within(dialog).getByRole('button', { name: 'Close modal' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Museum/ })).not.toBeInTheDocument());
    expect(screen.queryByText('Discard unsaved changes?')).not.toBeInTheDocument();
  });

  it.each(['plan', 'go', 'relive'])('survives the window narrowing in the %s phase: the dialog and the typed text stay, and the page behind is the Day view', async (phase) => {
    const { user, dialog } = await openMuseum(phase);
    await typeNotes(user, dialog, 'Cash');

    setWidth(800);
    await waitFor(() => expect(screen.queryByTestId('chronicle-board-view')).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: /Museum/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('Cash');
    // The Day view's own controls are what is behind it.
    expect(dayRadio()).toBeChecked();

    // Not switched to Day yet: widening again brings the Board back, dialog and text intact.
    setWidth(1280);
    expect(await screen.findByTestId('chronicle-board-view')).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('Cash');
  });

  it.each(['plan', 'go', 'relive'])('becomes the Day view only once the dialog is closed (%s phase)', async (phase) => {
    const { user, dialog } = await openMuseum(phase);
    setWidth(800);
    await waitFor(() => expect(screen.queryByTestId('chronicle-board-view')).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: /Museum/ })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Close modal' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Museum/ })).not.toBeInTheDocument());

    setWidth(1280);
    await waitFor(() => expect(dayRadio()).toBeChecked());
    expect(screen.queryByTestId('chronicle-board-view')).not.toBeInTheDocument();
  });

  it('keeps the highlight on the card when an edit moves the item to another day', async () => {
    const { rerenderWith } = await openMuseum();
    expect(within(screen.getByTestId(`board-column-${DAY1}`)).getByRole('button', { name: /Museum/ })).toHaveAttribute(
      'aria-current',
      'true'
    );

    // The save refreshed the trip: Museum is now on Day 3.
    rerenderWith({
      activities: [
        { ...museum, startTime: '2027-03-03T01:00:00.000Z', endTime: '2027-03-03T03:00:00.000Z' } as Activity,
        market,
        hike,
        onsen,
      ],
    });
    const moved = await within(screen.getByTestId(`board-column-${DAY3}`)).findByRole('button', { name: /Museum/ });
    expect(moved).toHaveAttribute('aria-current', 'true');
    expect(within(screen.getByTestId(`board-column-${DAY1}`)).queryByRole('button', { name: /Museum/ })).toBeNull();
    expect(screen.getByRole('dialog', { name: /Museum/ })).toBeInTheDocument();
  });
});

describe('Trip Board: opening an item from elsewhere', () => {
  /** The Board is the last mode; then the Places view. */
  const boardThenPlaces = async (props: MountProps = {}) => {
    const board = await openBoard(props);
    await board.user.click(screen.getAllByRole('radio', { name: 'Places' }).at(-1)!);
    await screen.findByText('Places list');
    return board;
  };
  const expectDayViewShowing = async (name: string) => {
    expect((await screen.findAllByRole('heading', { name })).length).toBeGreaterThan(0);
    expect(dayRadio()).toBeChecked();
    expect(screen.queryByTestId('chronicle-board-view')).not.toBeInTheDocument();
  };

  it('shows an item opened from Places in the Day view', async () => {
    const { user } = await boardThenPlaces();
    await user.click(screen.getByRole('button', { name: 'open Museum from Places' }));
    await expectDayViewShowing('Museum');
  });

  it('shows an undated item opened from Places in the Day view', async () => {
    const { user } = await boardThenPlaces();
    await user.click(screen.getByRole('button', { name: 'open Hike from Places' }));
    await expectDayViewShowing('Hike');
  });

  it('shows an attention link target in the Day view', async () => {
    mocks.validateTrip.mockResolvedValue({
      tripId: 10,
      status: 'potential_issues',
      issuesByCategory: {
        SCHEDULE: [
          {
            id: 'invalid_date:2',
            category: 'SCHEDULE',
            type: 'invalid_date',
            message: 'Market has an odd date',
            affectedItems: [2],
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
    const { user } = await boardThenPlaces();
    await user.click((await screen.findAllByRole('button', { name: '1 thing needs attention' }))[0]);
    await user.click(screen.getAllByRole('button', { name: /^Show in plan/ })[0]);
    await expectDayViewShowing('Market');
  });

  it('shows a next booking in the Day view', async () => {
    const { user } = await boardThenPlaces();
    const list = (await screen.findAllByTestId('upcoming-bookings'))[0];
    await user.click(within(list).getByRole('button', { name: /^Open .*Kyoto/ }));
    await expectDayViewShowing('Tokyo to Kyoto');
  });

  it('shows an arriving ?item= link in the Day view', async () => {
    const { user } = await openBoard({ goTo: '/trips/10?item=activity-2' });
    await user.click(screen.getByRole('button', { name: 'go to /trips/10?item=activity-2' }));
    await expectDayViewShowing('Market');
    await waitFor(() => expect(search()).toContain(`day=${DAY2}`));
  });

  it('stays on the Board when it is switched to with an item already open', async () => {
    const user = userEvent.setup();
    mount({ url: `/trips/10?day=${DAY2}&item=activity-2` });
    expect((await screen.findAllByRole('heading', { name: 'Market' })).length).toBeGreaterThan(0);

    await user.click(screen.getAllByRole('radio', { name: 'Board' })[0]);
    await screen.findByTestId('chronicle-board-view');
    // Give the link-opening effect every chance to run before checking it left the Board alone.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByTestId('chronicle-board-view')).toBeInTheDocument();
    expect(screen.getAllByRole('radio', { name: 'Board' })[0]).toBeChecked();
  });
});

describe('Trip Board: keys and Go to day scroll the right column', () => {
  const settledOnBoard = async (props: MountProps = {}) => {
    const board = await openBoard(props);
    // Entering the Board scrolls to the selected day; wait for that, then watch only what follows.
    await waitFor(() => expect(scrolledDays.length).toBeGreaterThan(0));
    scrolledDays.length = 0;
    return board;
  };
  const scrolledTo = async (day: string) => {
    await waitFor(() => expect(scrolledDays).toContain(day));
    expect(new Set(scrolledDays)).toEqual(new Set([day]));
  };

  it('scrolls to the next and previous day with ] and [', async () => {
    const { user } = await settledOnBoard({ url: `/trips/10?day=${DAY1}` });
    await user.keyboard(']');
    await scrolledTo(DAY2);
    expect(search()).toBe(`?day=${DAY2}`);

    scrolledDays.length = 0;
    await user.keyboard('[[');
    await scrolledTo(DAY1);
  });

  it('scrolls to today with t', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-03T03:00:00.000Z'));
    const { user } = await settledOnBoard({ url: `/trips/10?day=${DAY1}` });
    await user.keyboard('t');
    await scrolledTo(DAY3);
  });

  it('scrolls to today with t when today is already the selected day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-03T03:00:00.000Z'));
    const { user } = await settledOnBoard();
    expect(screen.getByTestId(`board-column-${DAY3}`)).toBeInTheDocument();
    await user.keyboard('t');
    await scrolledTo(DAY3);
  });

  it('scrolls to the day a Go to day command names, also when it is the day already selected', async () => {
    await settledOnBoard({ url: `/trips/10?day=${DAY1}` });
    act(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 10, day: 3 }));
    await scrolledTo(DAY3);

    scrolledDays.length = 0;
    act(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 10, day: 3 }));
    await scrolledTo(DAY3);
  });
});

describe('Trip Board: printing and adding', () => {
  it('prints every day and the items with no day yet', async () => {
    await openBoard();
    const paper = document.body.querySelector('.print-itinerary-wrapper') as HTMLElement;
    expect(paper).not.toBeNull();
    expect(document.body.querySelectorAll('.print-itinerary-wrapper')).toHaveLength(1);
    // Day 1, Day 2 and Day 3 each have an item.
    for (const name of ['Museum', 'Market', 'Onsen']) expect(within(paper).getAllByText(name).length).toBeGreaterThan(0);
    for (const label of ['Day 1', 'Day 2', 'Day 3']) expect(within(paper).getAllByText(label).length).toBeGreaterThan(0);
    expect(within(paper).getByText('No day yet')).toBeInTheDocument();
    expect(within(paper).getByText(/Activity: Hike/)).toBeInTheDocument();
    expect(within(paper).getByText(/Custom: Spa day/)).toBeInTheDocument();
  });

  it('prints only the day in the Day view, as a control', async () => {
    mount();
    await waitFor(() => expect(document.querySelector(`[data-block-id="${DAY1}|activity-1"]`)).not.toBeNull());
    const paper = document.body.querySelector('.print-itinerary-wrapper') as HTMLElement;
    expect(within(paper).getAllByText('Museum').length).toBeGreaterThan(0);
    expect(within(paper).queryByText('Onsen')).not.toBeInTheDocument();
  });

  it('agrees with the form it opens in Places, with Board as the last mode', async () => {
    const { user } = await openBoard();
    await user.click(screen.getAllByRole('radio', { name: 'Places' }).at(-1)!);
    await screen.findByText('Places list');

    const add = screen.getByRole('button', { name: /^Add to / });
    const named = add.textContent!.replace(/^Add to /, '').trim();
    await user.click(add);
    const target = (await screen.findByTestId('composer')).getAttribute('data-target')!;
    // "Add to trip" opens a form for the trip, "Add to Day 1" one for Day 1: never one of each.
    expect(target.startsWith(`${named} `)).toBe(true);
  });

  it('agrees with the form it opens in Places, with Day as the last mode', async () => {
    const user = userEvent.setup();
    mount({ url: `/trips/10?day=${DAY2}` });
    await screen.findByRole('button', { name: 'Add to Day 2' });
    await user.click(screen.getAllByRole('radio', { name: 'Places' }).at(-1)!);
    await screen.findByText('Places list');

    const add = screen.getByRole('button', { name: /^Add to / });
    await user.click(add);
    const target = (await screen.findByTestId('composer')).getAttribute('data-target')!;
    expect(add).toHaveTextContent('Add to Day 2');
    expect(target).toBe(`Day 2 ${DAY2}`);
  });
});

// ---------------------------------------------------------------------------------------------
// Review round: a day change with an item open, links followed from the dialog, a stale Undo and
// a drop while a save is in flight.
// ---------------------------------------------------------------------------------------------

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const boardRadio = () => screen.getAllByRole('radio', { name: 'Board' })[0];
const museumCard = () => within(screen.getByTestId(`board-column-${DAY1}`)).getByRole('button', { name: /Museum/ });

describe('Trip Board: moving to another day with an item open', () => {
  const urls: Array<[string, string]> = [
    ['with ?day=', `/trips/10?day=${DAY2}&item=activity-2`],
    ['without ?day=', '/trips/10?item=activity-2'],
  ];
  const openBoardWithMarket = async (url: string) => {
    const user = userEvent.setup();
    mount({ url });
    expect((await screen.findAllByRole('heading', { name: 'Market' })).length).toBeGreaterThan(0);
    await waitFor(() => expect(search()).toContain(`day=${DAY2}`));
    await user.click(boardRadio());
    await screen.findByTestId('chronicle-board-view');
    await within(screen.getByTestId(`board-column-${DAY1}`)).findByRole('button', { name: /Tea ceremony/ });
    return user;
  };

  it.each(urls)('stays on the Board and moves the day on ] (%s)', async (_label, url) => {
    const user = await openBoardWithMarket(url);
    await user.keyboard(']');
    await waitFor(() => expect(search()).toBe(`?day=${DAY3}`));
    await settle();
    expect(screen.getByTestId('chronicle-board-view')).toBeInTheDocument();
    expect(boardRadio()).toBeChecked();
    expect(search()).toBe(`?day=${DAY3}`);
  });

  it.each(urls)('stays on the Board and adds to the day of "Add to Day 3" (%s)', async (_label, url) => {
    const user = await openBoardWithMarket(url);
    await user.click(screen.getByRole('button', { name: 'Add to Day 3' }));
    expect(await screen.findByTestId('composer')).toHaveAttribute('data-target', `Day 3 ${DAY3}`);
    await settle();
    expect(screen.getByTestId('chronicle-board-view')).toBeInTheDocument();
    expect(boardRadio()).toBeChecked();
    expect(search()).toBe(`?day=${DAY3}`);
  });

  it.each(urls)('moves the day on ] in the Day view too (%s)', async (_label, url) => {
    const user = userEvent.setup();
    mount({ url });
    expect((await screen.findAllByRole('heading', { name: 'Market' })).length).toBeGreaterThan(0);
    await waitFor(() => expect(search()).toContain(`day=${DAY2}`));
    await user.keyboard(']');
    await waitFor(() => expect(search()).toBe(`?day=${DAY3}`));
    await settle();
    expect(search()).toBe(`?day=${DAY3}`);
    expect(dayRadio()).toBeChecked();
  });
});

describe('Trip Board: a link followed from the details dialog', () => {
  const openMuseumDialog = async (goTo: string) => {
    const board = await openBoard({ goTo });
    await board.user.click(museumCard());
    const dialog = await screen.findByRole('dialog', { name: /Museum/ });
    return { ...board, dialog };
  };
  const follow = (goTo: string) => fireEvent.click(screen.getByRole('button', { name: `go to ${goTo}` }));
  const typeNotes = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, text: string) => {
    await user.click(within(dialog).getByRole('button', { name: 'Edit' }));
    await user.type(within(dialog).getByLabelText('Notes'), text);
  };
  const ITEM = '/trips/10?item=activity-2';
  const PLACES = '/trips/10?view=places&place=7';

  it('leaves the item it links to in view, not under the dialog', async () => {
    await openMuseumDialog(ITEM);
    follow(ITEM);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Museum/ })).not.toBeInTheDocument());
    expect((await screen.findAllByRole('heading', { name: 'Market' })).length).toBeGreaterThan(0);
  });

  it('leaves the Places view in view, not under the dialog', async () => {
    await openMuseumDialog(PLACES);
    follow(PLACES);
    expect(await screen.findByText('Places list')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Museum/ })).not.toBeInTheDocument();
  });

  it('closes a clean dialog for a Go to day command', async () => {
    await openMuseumDialog(ITEM);
    act(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 10, day: 3 }));
    await waitFor(() => expect(search()).toContain(`day=${DAY3}`));
    expect(screen.queryByRole('dialog', { name: /Museum/ })).not.toBeInTheDocument();
  });

  it('asks first over unsaved edits: "Keep editing" keeps the dialog, the text and the page', async () => {
    const { user, dialog } = await openMuseumDialog(ITEM);
    await typeNotes(user, dialog, 'Cash');
    follow(ITEM);
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    // Nothing is lost while the question is open.
    expect(screen.getByRole('dialog', { name: /Museum/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('Cash');

    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    await settle();
    expect(screen.getByRole('dialog', { name: /Museum/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('Cash');
    expect(search()).not.toContain('item=');
    expect(screen.getByTestId('chronicle-board-view')).toBeInTheDocument();
  });

  it('asks first over unsaved edits, and "Discard changes" goes to the item', async () => {
    const { user, dialog } = await openMuseumDialog(ITEM);
    await typeNotes(user, dialog, 'Cash');
    follow(ITEM);
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Museum/ })).not.toBeInTheDocument());
    expect((await screen.findAllByRole('heading', { name: 'Market' })).length).toBeGreaterThan(0);
  });

  it('asks first over unsaved edits before leaving for the Places view', async () => {
    const { user, dialog } = await openMuseumDialog(PLACES);
    await typeNotes(user, dialog, 'Cash');
    follow(PLACES);
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('Cash');

    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(search()).not.toContain('view=places'));
    expect(screen.getByLabelText('Notes')).toHaveValue('Cash');

    follow(PLACES);
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByText('Places list')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Museum/ })).not.toBeInTheDocument();
  });
});

describe('Trip Board: the Undo of a move to "No day yet"', () => {
  it('goes away once the item has been moved again, and stays while it is only refreshed', async () => {
    const { rerenderWith } = await openBoard();
    await dropOn(fromDay(DAY1, 'activity-1'), BOARD_TRIAGE_TARGET);
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument();

    // The refetch brought the move in: still undoable.
    rerenderWith({ activities: [{ ...museum, startTime: null, endTime: null } as Activity, market, hike, onsen] });
    await settle();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();

    // Then the item was put on a day by something else: Undo would overwrite that.
    rerenderWith({
      activities: [
        { ...museum, startTime: '2027-03-03T01:00:00.000Z', endTime: '2027-03-03T03:00:00.000Z' } as Activity,
        market,
        hike,
        onsen,
      ],
    });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument(), SLOW);
  });
});

describe('Trip Board: a drop while a save is still in flight', () => {
  const startDrop = (data: ChronicleDragData, targetDay: string | null) => {
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = dnd.props!.onDragEnd!(dragEvent(data, targetDay)) as unknown as Promise<void>;
    });
    return done;
  };
  const cardIsDraggable = (title: RegExp) =>
    within(screen.getByTestId(`board-column-${DAY1}`)).getByRole('button', { name: title }).closest('.cursor-grab') !==
    null;

  it('ignores the second drop and locks the cards until the first save is done', async () => {
    await openBoard();
    let release: () => void = () => {};
    mocks.updateActivity.mockImplementationOnce(() => new Promise<void>((resolve) => (release = () => resolve())));
    const first = startDrop(fromDay(DAY1, 'activity-1'), DAY2);
    await waitFor(() => expect(mocks.updateActivity).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(cardIsDraggable(/Tea ceremony/)).toBe(false));

    await dropOn(fromDay(DAY2, 'activity-2'), DAY3);
    expect(mocks.updateActivity).toHaveBeenCalledTimes(1);
    expect(toastText()).toContain('Still saving the last move');

    await act(async () => {
      release();
      await first;
    });
    await waitFor(() => expect(cardIsDraggable(/Tea ceremony/)).toBe(true));
    await dropOn(fromDay(DAY2, 'activity-2'), DAY3);
    expect(mocks.updateActivity).toHaveBeenCalledTimes(2);
  });

  it('is unlocked again when the save fails', async () => {
    await openBoard();
    mocks.updateActivity.mockRejectedValueOnce(new Error('offline'));
    await dropOn(fromDay(DAY1, 'activity-1'), DAY2);
    await waitFor(() => expect(toastText()).toContain("Couldn't move that item. Try again."));
    await waitFor(() => expect(cardIsDraggable(/Tea ceremony/)).toBe(true));
    await dropOn(fromDay(DAY2, 'activity-2'), DAY3);
    expect(mocks.updateActivity).toHaveBeenCalledTimes(2);
  });

  it('refuses "Shift all" while a save is running, and keeps the offer clickable', async () => {
    await openBoard();
    await dropOn(fromDay(DAY2, 'transportation-5'), DAY3);
    await waitFor(() => expect(toastText()).toContain('Shift the next 1 item too?'));

    let release: () => void = () => {};
    mocks.updateActivity.mockImplementationOnce(() => new Promise<void>((resolve) => (release = () => resolve())));
    const other = startDrop(fromDay(DAY1, 'activity-1'), DAY2);
    await waitFor(() => expect(mocks.updateActivity).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Shift all' }));
    await settle();
    expect(mocks.updateActivity).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Shift all' })).toBeInTheDocument();

    await act(async () => {
      release();
      await other;
    });
    await waitFor(() => expect(cardIsDraggable(/Tea ceremony/)).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Shift all' }));
    await waitFor(() => expect(mocks.updateActivity).toHaveBeenCalledTimes(2));
    expect(mocks.updateActivity).toHaveBeenLastCalledWith(4, expect.objectContaining({ startTime: '2027-03-04T05:00:00.000Z' }));
  });

  it('refuses Undo while a save is running, and keeps it clickable', async () => {
    await openBoard();
    await dropOn(fromDay(DAY1, 'activity-1'), BOARD_TRIAGE_TARGET);
    const undo = await screen.findByRole('button', { name: 'Undo' });

    let release: () => void = () => {};
    mocks.updateActivity.mockImplementationOnce(() => new Promise<void>((resolve) => (release = () => resolve())));
    const other = startDrop(fromDay(DAY2, 'activity-2'), DAY3);
    await waitFor(() => expect(mocks.updateActivity).toHaveBeenCalledTimes(2));

    fireEvent.click(undo);
    await settle();
    expect(mocks.updateActivity).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();

    await act(async () => {
      release();
      await other;
    });
    await waitFor(() => expect(cardIsDraggable(/Tea ceremony/)).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(mocks.updateActivity).toHaveBeenCalledTimes(3));
  });

  it('holds for a schedule from a drop as well', async () => {
    await openBoard();
    let release: () => void = () => {};
    mocks.updateActivity.mockImplementationOnce(() => new Promise<void>((resolve) => (release = () => resolve())));
    const first = startDrop(fromTriage('activity-3'), DAY2);
    await waitFor(() => expect(mocks.updateActivity).toHaveBeenCalledTimes(1));
    await dropOn(fromDay(DAY1, 'activity-1'), DAY3);
    expect(mocks.updateActivity).toHaveBeenCalledTimes(1);
    await act(async () => {
      release();
      await first;
    });
  });
});
