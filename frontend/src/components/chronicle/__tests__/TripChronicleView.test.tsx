import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, waitFor, act, act as reactAct } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import KeyboardShortcutsHelp from '../../KeyboardShortcutsHelp';
import TripChronicleView from '../TripChronicleView';
import { useTripCommandStore } from '../../../store/tripCommandStore';
import { useAuthStore } from '../../../store/authStore';
import weatherService from '../../../services/weather.service';
import photoService from '../../../services/photo.service';
import type { Location } from '../../../types/location';
import { installMemoryLocalStorage } from '../../../test/memoryStorage';
import type { Trip } from '../../../types/trip';
import type { Activity } from '../../../types/activity';
import type { Lodging } from '../../../types/lodging';
import type { Transportation } from '../../../types/transportation';
import type { CustomItem } from '../../../types/customItem';
import type { TripExpense } from '../../../types/expense';

const mocks = vi.hoisted(() => ({
  updateActivity: vi.fn(),
  updateTransportation: vi.fn(),
  updateLodging: vi.fn(),
  updateCustomItem: vi.fn(),
  getCustomItems: vi.fn(),
  getExpenses: vi.fn(),
  getDeadlines: vi.fn(),
  validateTrip: vi.fn(),
}));

vi.mock('../../../hooks/useTripEditAccess', () => ({
  useTripEditAccess: () => ({ canEdit: true, isOwner: true, isLoading: false }),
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
      <button type="button" onClick={() => onOpenItem({ type: 'activity', id: 3, dayKey: null })}>
        open Hike from Places
      </button>
      <button type="button" onClick={() => onOpenItem({ type: 'custom', id: 9, dayKey: null })}>
        open Spa day from Places
      </button>
    </div>
  ),
}));
// The heavy views are stood in for: these tests are about which one the Chronicle shows.
vi.mock('../views/ChroniclePhotosView', () => ({ default: () => <div>Photos workspace</div> }));
vi.mock('../views/ChronicleBudgetView', () => ({ default: () => <div>Budget workspace</div> }));
vi.mock('../views/ChronicleEssentialsView', () => ({
  default: ({ section, onSectionChange }: { section: string | null; onSectionChange: (s: 'emergency') => void }) => (
    <div>
      Essentials workspace ({section ?? 'top'})
      <button type="button" onClick={() => onSectionChange('emergency')}>
        jump to emergency
      </button>
    </div>
  ),
}));
vi.mock('../../map/RouteReplayPlayer', () => ({
  default: ({ keyframes }: { keyframes: unknown[] }) => <div data-testid="replay-player">{keyframes.length} stops</div>,
}));
vi.mock('../../agenda/AgendaMap', () => ({ default: () => <div>map</div> }));
// Stands in for the composer: shows when it is open and can report unsaved edits.
vi.mock('../TripItemComposerModal', () => ({
  default: ({
    isOpen,
    initialNoDay,
    onDirtyChange,
    dayKey,
    dayLabel,
  }: {
    isOpen: boolean;
    initialNoDay?: boolean;
    dayKey?: string | null;
    dayLabel?: string;
    onDirtyChange?: (dirty: boolean) => void;
  }) =>
    isOpen ? (
      <button type="button" data-no-day={String(Boolean(initialNoDay))} data-target={`${dayLabel} ${dayKey}`} onClick={() => onDirtyChange?.(true)}>
        composer open
      </button>
    ) : null,
}));
vi.mock('../DayPhotoStrip', () => ({ default: () => null }));
vi.mock('../../../services/activity.service', () => ({
  default: { updateActivity: mocks.updateActivity, deleteActivity: vi.fn() },
}));
vi.mock('../../../services/transportation.service', () => ({
  default: { updateTransportation: (...args: unknown[]) => mocks.updateTransportation(...args), deleteTransportation: vi.fn() },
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
  props: {
    activities?: Activity[];
    transportation?: Transportation[];
    lodging?: Lodging[];
    url?: string;
    photosCount?: number;
    trip?: Trip;
    locations?: Location[];
  } = {}
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container, unmount } = render(
    <MemoryRouter initialEntries={[props.url ?? '/trips/10']}>
    <QueryClientProvider client={client}>
      <LocationProbe />
      <KeyboardShortcutsHelp />
      <TripChronicleView
        trip={props.trip ?? trip}
        activities={props.activities ?? []}
        transportation={props.transportation ?? []}
        lodging={props.lodging ?? []}
        locations={props.locations ?? []}
        journalEntries={[]}
        checklists={[]}
        companions={[]}
        totalPhotosCount={props.photosCount ?? 0}
        budgetData={{ budget: null, spent: 0, currency: 'JPY' }}
        onToggleChecklistItem={vi.fn()}
        onShare={vi.fn()}
      />
    </QueryClientProvider>
    </MemoryRouter>
  );
  // `screen` also sees the print copy portalled to document.body; `view` is the page itself.
  return { view: within(container), unmount };
}

describe('TripChronicleView day workspace', () => {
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
    mocks.updateTransportation.mockResolvedValue({});
    mocks.updateLodging.mockResolvedValue({});
    mocks.updateCustomItem.mockResolvedValue({});
  });

  it('shows a custom item as a block on its day, and counts its cost once in the day spend', async () => {
    renderChronicle();
    const block = await screen.findByRole('button', { name: /Tea ceremony/ });
    expect(within(block).getByText('Custom:')).toBeInTheDocument();
    expect(within(block).getByText(/¥4,000|JP¥4,000/)).toBeInTheDocument();
    // Spend tab (desktop side panel): the day spend is the item cost, not doubled by its linked expense.
    // The phone switch is a separate radio group.
    await userEvent.click(screen.getByRole('tab', { name: 'Spend' }));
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

  it('keeps the stream heading hidden when it takes focus, so the page does not jump', async () => {
    const user = userEvent.setup();
    renderChronicle({
      activities: [{ id: 3, tripId: 10, name: 'Hike', startTime: null, endTime: null, allDay: false, timezone: null } as Activity],
    });
    // Scheduling removes the button that had focus, so focus moves to the stream's heading.
    await user.click(await screen.findByRole('button', { name: 'Schedule Hike on Day 1' }));
    const heading = document.getElementById('chronicle-stream-heading')!;
    // The refetch before it retries for about a second here.
    await waitFor(() => expect(heading).toHaveFocus(), { timeout: 4000 });
    expect(heading).toHaveClass('sr-only');
    expect(heading.className).not.toMatch(/focus(-visible|-within)?:/);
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
    expect(within(section).getByRole('button', { name: 'Import booking' })).toBeInTheDocument();
    // There is no Overview to open from here.
    expect(within(section).queryByRole('button', { name: 'Overview' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Overview' })).not.toBeInTheDocument();
  });

  it('opens the Links section of the Essentials view from the Quick access grid', async () => {
    const user = userEvent.setup();
    renderChronicle();
    await user.click(screen.getByRole('tab', { name: 'Checklists' }));
    await user.click(await screen.findByRole('button', { name: /^Links \(1\)$/ }));
    expect(await screen.findByText('Essentials workspace (links)')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toBe('?view=essentials&section=links');
  });

  it('has no Timeline entry in the Quick access grid', async () => {
    const user = userEvent.setup();
    renderChronicle();
    await user.click(screen.getByRole('tab', { name: 'Checklists' }));
    await screen.findByRole('button', { name: /^Links \(1\)$/ });
    expect(screen.queryByRole('button', { name: 'Timeline' })).not.toBeInTheDocument();
  });

  it.each([
    ['Journal', /^Journal/],
    ['Food log', /^Meals/],
    ['Custom', /^Custom/],
  ])('shows the whole trip through its lens from the %s Quick access entry', async (label, lensName) => {
    const user = userEvent.setup();
    renderChronicle();
    // Starts in the day view.
    expect(screen.getAllByRole('radio', { name: 'Day' })[0]).toBeChecked();
    await user.click(screen.getByRole('tab', { name: 'Checklists' }));
    await user.click(await screen.findByRole('button', { name: label }));
    expect(screen.getAllByRole('radio', { name: 'Whole trip' })[0]).toBeChecked();
    expect(screen.getByTestId('chronicle-trip-stream')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: lensName, pressed: true }).length).toBeGreaterThan(0);
  });

  it('shows the whole trip through the lens a ?lens= link names, and keeps it in the URL', async () => {
    renderChronicle({ url: '/trips/10?lens=journal' });
    expect(await screen.findByTestId('chronicle-trip-stream')).toBeInTheDocument();
    expect(screen.getAllByRole('radio', { name: 'Whole trip' })[0]).toBeChecked();
    expect(screen.getAllByRole('button', { name: /^Journal/, pressed: true }).length).toBeGreaterThan(0);
    expect(screen.getByTestId('location').textContent).toBe('?lens=journal');
  });

  it('updates ?lens= when another lens is picked and clears it for All or the Day view', async () => {
    const user = userEvent.setup();
    renderChronicle({ url: '/trips/10?lens=journal' });
    await screen.findByTestId('chronicle-trip-stream');
    const pick = (name: RegExp) => {
      const [group] = screen.getAllByRole('group', { name: 'Filter by kind' });
      return user.click(within(group).getByRole('button', { name }));
    };

    await pick(/^Meals/);
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('?lens=food'));

    await pick(/^All/);
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe(''));

    await pick(/^Custom/);
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('?lens=custom'));
    await user.click(screen.getAllByRole('radio', { name: 'Day' })[0]);
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe(''));
  });

  it('writes the lens to the URL from a Quick access entry', async () => {
    const user = userEvent.setup();
    renderChronicle();
    await user.click(screen.getByRole('tab', { name: 'Checklists' }));
    await user.click(await screen.findByRole('button', { name: 'Journal' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('?lens=journal'));
  });

  it('drops a ?lens= that sits beside another view', async () => {
    renderChronicle({ url: '/trips/10?view=places&lens=food' });
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('?view=places'));
  });

  it('drops a ?lens= that names no lens', async () => {
    renderChronicle({ url: '/trips/10?lens=meals' });
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe(''));
    expect(screen.getAllByRole('radio', { name: 'Day' })[0]).toBeChecked();
  });

  it('narrows the whole trip to custom items from the Custom Quick access entry', async () => {
    const user = userEvent.setup();
    const { view } = renderChronicle({
      activities: [
        { id: 1, tripId: 10, name: 'Museum', startTime: '2027-03-01T01:00:00.000Z', endTime: null, allDay: false, timezone: null, category: null } as unknown as Activity,
      ],
    });
    await screen.findAllByText('Museum');
    await user.click(screen.getByRole('tab', { name: 'Checklists' }));
    await user.click(await screen.findByRole('button', { name: 'Custom' }));
    const stream = screen.getByTestId('chronicle-trip-stream');
    expect(await within(stream).findByText('Tea ceremony')).toBeInTheDocument();
    expect(view.queryByText('Museum')).not.toBeInTheDocument();
  });

  it('opens the Photos view from the Photo timeline Quick access entry', async () => {
    const user = userEvent.setup();
    renderChronicle();
    await user.click(screen.getByRole('tab', { name: 'Checklists' }));
    await user.click(await screen.findByRole('button', { name: 'Photo timeline' }));
    expect(await screen.findByText('Photos workspace')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toBe('?view=photos');
  });

  it('no longer lists "No day yet" in Quick access: the tray is on screen in every phase', async () => {
    const user = userEvent.setup();
    renderChronicle();
    await user.click(screen.getByRole('tab', { name: 'Checklists' }));
    await screen.findByRole('button', { name: /^Links \(1\)$/ });
    expect(screen.queryByRole('button', { name: 'No day yet' })).toBeNull();
  });
});

describe('TripChronicleView: items with no day yet', () => {
  const hike = { id: 3, tripId: 10, name: 'Hike', startTime: null, endTime: null, allDay: false, timezone: null } as Activity;
  const leg = {
    id: 5,
    tripId: 10,
    type: 'train',
    departureTime: null,
    startTimezone: null,
    fromLocationName: 'Tokyo',
    toLocationName: 'Kyoto',
  } as unknown as Transportation;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCustomItems.mockResolvedValue([
      custom({ id: 9, name: 'Spa day', startTime: null, cost: null, currency: null }),
    ]);
    mocks.getExpenses.mockResolvedValue([]);
    mocks.getDeadlines.mockResolvedValue([]);
    mocks.updateActivity.mockResolvedValue({});
    mocks.updateTransportation.mockResolvedValue({});
    mocks.updateCustomItem.mockResolvedValue({});
  });

  it.each([
    ['go', 'Pocket reference'],
    ['relive', 'Trip memories'],
  ])('shows them behind a count in the %s phase', async (phase, heading) => {
    const user = userEvent.setup();
    renderChronicle({ activities: [hike], url: `/trips/10?phase=${phase}` });
    expect(await screen.findByText(heading)).toBeInTheDocument();
    const toggle = await screen.findByRole('button', { name: 'No day yet (2)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('triage-items')).toBeNull();
    await user.click(toggle);
    const tray = await screen.findByTestId('triage-items');
    expect(within(tray).getByRole('button', { name: 'Open Hike' })).toBeInTheDocument();
    expect(within(tray).getByRole('button', { name: 'Open Spa day' })).toBeInTheDocument();
  });

  it('shows nothing about them in the Go phase when every item has a day', async () => {
    mocks.getCustomItems.mockResolvedValue([custom({})]);
    renderChronicle({ url: '/trips/10?phase=go' });
    expect(await screen.findByText('Pocket reference')).toBeInTheDocument();
    expect(screen.queryByTestId('no-day-disclosure')).toBeNull();
  });

  it('schedules an activity on a day picked from the trip days, as all-day', async () => {
    const user = userEvent.setup();
    renderChronicle({ activities: [hike] });
    const tray = await screen.findByTestId('triage-items');
    await user.click(within(tray).getByRole('button', { name: 'Choose another day for Hike' }));
    await user.selectOptions(within(tray).getByLabelText('Day for Hike'), '2027-03-03');
    await user.click(within(tray).getByRole('button', { name: 'Put Hike on the chosen day' }));
    // Midnight in Tokyo on 2027-03-03.
    await waitFor(() =>
      expect(mocks.updateActivity).toHaveBeenCalledWith(3, {
        startTime: '2027-03-02T15:00:00.000Z',
        allDay: true,
        timezone: 'Asia/Tokyo',
      })
    );
  });

  it('schedules a custom item on a picked day, as all-day', async () => {
    const user = userEvent.setup();
    renderChronicle();
    const tray = await screen.findByTestId('triage-items');
    await user.click(await within(tray).findByRole('button', { name: 'Choose another day for Spa day' }));
    await user.selectOptions(within(tray).getByLabelText('Day for Spa day'), '2027-03-02');
    await user.click(within(tray).getByRole('button', { name: 'Put Spa day on the chosen day' }));
    await waitFor(() =>
      expect(mocks.updateCustomItem).toHaveBeenCalledWith(9, {
        startTime: '2027-03-01T15:00:00.000Z',
        allDay: true,
      })
    );
  });

  it('schedules transport on a picked day at the start of the day, then opens it to set the time', async () => {
    const user = userEvent.setup();
    renderChronicle({ transportation: [leg] });
    const tray = await screen.findByTestId('triage-items');
    await user.click(await within(tray).findByRole('button', { name: /Choose another day for/ }));
    const select = within(tray).getByLabelText(/^Day for /);
    await user.selectOptions(select, '2027-03-02');
    await user.click(within(tray).getByRole('button', { name: /^Put .* on the chosen day$/ }));
    await waitFor(() =>
      expect(mocks.updateTransportation).toHaveBeenCalledWith(5, {
        departureTime: '2027-03-01T15:00:00.000Z',
        startTimezone: 'Asia/Tokyo',
      })
    );
    await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('day=2027-03-02'));
    expect(screen.getByTestId('location').textContent).toContain('item=transportation-5');
  });

  it('opens the composer with "No day yet" chosen from the tray', async () => {
    const user = userEvent.setup();
    renderChronicle();
    await user.click(await screen.findByRole('button', { name: 'Add item with no day' }));
    expect(await screen.findByRole('button', { name: 'composer open' })).toHaveAttribute('data-no-day', 'true');
  });

  it('opens an item with no day from the Places view in the tray, not the old tab', async () => {
    const user = userEvent.setup();
    renderChronicle({ activities: [hike], url: '/trips/10?phase=go&view=places' });
    expect(await screen.findByText('Places list')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'open Hike from Places' }));
    // Back on Days, with the "No day yet" disclosure open and the item in Details. The phone's phase
    // surface and the desktop aside both hold the tray (CSS shows one), so the first is checked.
    const [tray] = await screen.findAllByTestId('triage-items');
    expect(within(tray).getByRole('button', { name: 'Open Hike' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getAllByRole('button', { name: /^No day yet \(/ })[0]).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('heading', { name: 'Hike' }).length).toBeGreaterThan(0);
    expect(screen.getByTestId('location').textContent).toBe('?phase=go&item=activity-3');
  });

  it('does the same for a custom item, in the Plan phase', async () => {
    const user = userEvent.setup();
    renderChronicle({ url: '/trips/10?phase=plan&view=places' });
    await user.click(await screen.findByRole('button', { name: 'open Spa day from Places' }));
    const [tray] = await screen.findAllByTestId('triage-items');
    expect(within(tray).getByRole('button', { name: 'Open Spa day' })).toHaveAttribute('aria-current', 'true');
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
    await user.click(screen.getByRole('button', { name: /^This day \(/ }));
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
    await user.click(screen.getAllByRole('button', { name: /^Show in plan/ })[0]);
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

  it('a search command for day 2 opens Day 2, not the second listed day', async () => {
    renderChronicle({ activities });
    expect(await screen.findByRole('button', { name: 'Add to Feb 28' })).toBeInTheDocument();
    reactAct(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 10, day: 2 }));
    await waitFor(() => expect(search()).toBe('?day=2027-03-02'));
    expect(screen.getByRole('button', { name: 'Add to Day 2' })).toBeInTheDocument();
  });

  it('numbers days from the trip start and labels a day before it', async () => {
    const user = userEvent.setup();
    renderChronicle({ activities });
    // With nothing chosen the first listed day opens: the day before the trip.
    expect(await screen.findByRole('button', { name: 'Add to Feb 28' })).toBeInTheDocument();
    const outline = screen.getByRole('heading', { name: 'Days' }).closest('div')!.parentElement!;
    expect(within(outline).getByText(/^Before the trip · /)).toBeInTheDocument();
    expect(within(outline).getByText(/^Day 1 · Mon, Mar 1$/)).toBeInTheDocument();
    expect(within(outline).getByText(/^Day 3 · Wed, Mar 3$/)).toBeInTheDocument();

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
    await user.click(screen.getByRole('button', { name: 'Trip view: Plan' }));
    await user.click(screen.getByRole('button', { name: /^Relive/ }));
    expect(search()).toBe('?phase=relive');
    await user.click(screen.getByRole('button', { name: 'Trip view: Relive' }));
    await user.click(screen.getByRole('button', { name: /^Plan/ }));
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

    const openWholeTrip = async () => {
      const user = userEvent.setup();
      renderChronicle({ activities, url: '/trips/10?day=2027-03-02' });
      await screen.findByRole('button', { name: 'Add to Day 2' });
      await user.click(screen.getAllByRole('radio', { name: 'Whole trip' })[0]);
      return user;
    };

    it('does not tie Add to the last day viewed in the whole-trip view', async () => {
      const user = await openWholeTrip();
      expect(screen.queryByRole('button', { name: /^Add to Day/ })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Add to trip' }));
      // The trip has not started: its first day, not 28 February (before the trip) or Day 2 (last viewed).
      expect(await screen.findByText('composer open')).toHaveAttribute('data-target', 'trip 2027-03-01');
    });

    it('names the day again on going back to the day view', async () => {
      const user = await openWholeTrip();
      await user.click(screen.getAllByRole('radio', { name: 'Day' })[0]);
      await user.click(screen.getByRole('button', { name: 'Add to Day 2' }));
      expect(await screen.findByText('composer open')).toHaveAttribute('data-target', 'Day 2 2027-03-02');
    });

    it('starts on today from the whole-trip view during the trip', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-03-03T03:00:00.000Z'));
      try {
        const user = await openWholeTrip();
        await user.click(screen.getByRole('button', { name: 'Add to trip' }));
        expect(await screen.findByText('composer open')).toHaveAttribute('data-target', 'trip 2027-03-03');
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps the day a search command names, even in the whole-trip view', async () => {
      await openWholeTrip();
      reactAct(() =>
        useTripCommandStore.getState().post({
          kind: 'compose',
          tripId: 10,
          day: 'today',
          prefill: { type: 'activity', title: 'Ramen', dayKey: '2027-03-03' },
        })
      );
      expect(await screen.findByText('composer open')).toHaveAttribute('data-target', 'Day 3 2027-03-03');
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
      // Esc closes it, so the next test does not start with the help open.
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).not.toBeInTheDocument());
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

describe('TripChronicleView unsaved edits in the inline Details panel (narrow layout)', () => {
  const makeActivity = (id: number, name: string, startTime: string): Activity =>
    ({ id, tripId: 10, name, startTime, endTime: null, allDay: false, timezone: null, category: null } as unknown as Activity);
  // Tokyo is UTC+9: Temple and Garden are on 2 March; Museum is on 1 March.
  const activities = [
    makeActivity(1, 'Museum', '2027-03-01T01:00:00.000Z'),
    makeActivity(3, 'Temple', '2027-03-02T01:00:00.000Z'),
    makeActivity(4, 'Garden', '2027-03-02T05:00:00.000Z'),
  ];
  const originalMatchMedia = window.matchMedia;
  type User = ReturnType<typeof userEvent.setup>;
  type View = ReturnType<typeof renderChronicle>['view'];

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCustomItems.mockResolvedValue([]);
    mocks.getExpenses.mockResolvedValue([]);
    mocks.getDeadlines.mockResolvedValue([]);
    mocks.validateTrip.mockResolvedValue(null);
    // Below the desktop breakpoint: no side panel, Details opens under the tapped row.
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    window.history.replaceState(null, '', '/');
  });

  const inlinePanel = () => document.querySelector<HTMLElement>('[id^="inline-details-"]') as HTMLElement;
  const rowButton = (view: View, title: string) =>
    view.getAllByRole('button', { name: new RegExp(title) }).find((b) => b.hasAttribute('aria-expanded')) as HTMLElement;

  /** Open Temple's inline Details and type into its Notes. */
  const editInline = async (user: User) => {
    const rendered = renderChronicle({ activities, url: '/trips/10?day=2027-03-02' });
    await rendered.view.findAllByText('Temple');
    await user.click(rowButton(rendered.view, 'Temple'));
    await waitFor(() => expect(inlinePanel()).toBeTruthy());
    await user.click(within(inlinePanel()).getByRole('button', { name: 'Edit' }));
    await user.type(within(inlinePanel()).getByLabelText('Notes'), 'Bring cash');
    (document.activeElement as HTMLElement).blur();
    return rendered;
  };
  const dayPickerTrigger = () =>
    screen.getAllByRole('button', { name: /Day 2/ }).find((b) => b.getAttribute('aria-haspopup') === 'dialog') as HTMLElement;
  const surface = (name: string) =>
    within(screen.getByRole('radiogroup', { name: 'Show on this screen' })).getByRole('radio', { name });
  const keepEditing = async (user: User) => {
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByText('Discard unsaved changes?')).not.toBeInTheDocument());
    // The panel is still open with the edits intact.
    expect(within(inlinePanel()).getByLabelText('Notes')).toHaveValue('Bring cash');
  };

  const triggers: Array<[string, (user: User, view: View) => Promise<void>]> = [
    ['tapping another row', async (user, view) => user.click(rowButton(view, 'Garden'))],
    ['tapping the same row to collapse it', async (user, view) => user.click(rowButton(view, 'Temple'))],
    ['the Close details button', async (user) => user.click(screen.getByRole('button', { name: 'Close details' }))],
    ['the next day stepper', async (user) => user.click(screen.getByRole('button', { name: 'Next day' }))],
    ['the previous day stepper', async (user) => user.click(screen.getByRole('button', { name: 'Previous day' }))],
    ['the ] key', async (user) => user.keyboard(']')],
    ['the [ key', async (user) => user.keyboard('[[')],
    [
      'the day picker',
      async (user) => {
        await user.click(dayPickerTrigger());
        const picker = await screen.findByRole('dialog', { name: 'Days' });
        await user.click(within(picker).getByRole('button', { name: /Day 3/ }));
      },
    ],
    ['switching to Whole trip', async (user) => user.click(screen.getAllByRole('radio', { name: 'Whole trip' })[0])],
    ['switching the phone surface', async (user) => user.click(surface('Map'))],
    ['switching to Places', async (user) => user.click(surface('Places'))],
    ['a lens that hides the row', async (user) => user.click(screen.getAllByRole('button', { name: /^Meals/ })[0])],
    [
      'switching phase',
      async (user) => {
        await user.click(screen.getByRole('button', { name: 'Trip view: Plan' }));
        await user.click(screen.getByRole('button', { name: /^Relive/ }));
      },
    ],
    ['turning on Select', async (user) => user.click(screen.getByRole('button', { name: 'Select' }))],
    ['Escape', async (user) => user.keyboard('{Escape}')],
  ];

  it.each(triggers)('asks before %s, and Keep editing leaves the edits intact', async (_name, act) => {
    const user = userEvent.setup();
    const { view } = await editInline(user);
    await act(user, view);
    await keepEditing(user);
  });

  it('closes the panel when the edits are discarded', async () => {
    const user = userEvent.setup();
    const { view } = await editInline(user);
    await user.click(rowButton(view, 'Garden'));
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(within(inlinePanel()).queryByLabelText('Notes')).not.toBeInTheDocument());
    await waitFor(() => expect(inlinePanel().textContent).toContain('Garden'));
  });

  it('discarding on a day change moves the day and drops the panel', async () => {
    const user = userEvent.setup();
    await editInline(user);
    await user.click(screen.getByRole('button', { name: 'Next day' }));
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('day=2027-03-03'));
    expect(inlinePanel()).toBeFalsy();
  });

  it('does not ask when the inline panel has no edits', async () => {
    const user = userEvent.setup();
    const { view } = renderChronicle({ activities, url: '/trips/10?day=2027-03-02' });
    await view.findAllByText('Temple');
    await user.click(rowButton(view, 'Temple'));
    await waitFor(() => expect(inlinePanel()).toBeTruthy());
    await user.click(screen.getByRole('button', { name: 'Next day' }));
    await user.click(surface('Map'));
    await user.click(surface('Days'));
    expect(screen.queryByText('Discard unsaved changes?')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('day=2027-03-03');
  });

  it('does not ask for a lens that keeps the open row visible', async () => {
    const user = userEvent.setup();
    await editInline(user);
    await user.click(screen.getAllByRole('button', { name: /^Activities/ })[0]);
    expect(screen.queryByText('Discard unsaved changes?')).not.toBeInTheDocument();
    expect(within(inlinePanel()).getByLabelText('Notes')).toHaveValue('Bring cash');
  });
});

describe('TripChronicleView side panel guards and accessibility (desktop)', () => {
  const makeActivity = (id: number, name: string, startTime: string): Activity =>
    ({ id, tripId: 10, name, startTime, endTime: null, allDay: false, timezone: null, category: null } as unknown as Activity);
  const activities = [
    makeActivity(1, 'Museum', '2027-03-01T01:00:00.000Z'),
    makeActivity(3, 'Temple', '2027-03-02T01:00:00.000Z'),
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCustomItems.mockResolvedValue([]);
    mocks.getExpenses.mockResolvedValue([]);
    mocks.getDeadlines.mockResolvedValue([]);
    mocks.validateTrip.mockResolvedValue(null);
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  const editSide = async (user: ReturnType<typeof userEvent.setup>) => {
    renderChronicle({ activities, url: '/trips/10?day=2027-03-02&item=activity-3' });
    await screen.findAllByRole('heading', { name: 'Temple' });
    const panel = screen.getByRole('tabpanel', { name: 'Details' });
    await user.click(within(panel).getByRole('button', { name: 'Edit' }));
    await user.type(within(panel).getByLabelText('Notes'), 'Bring cash');
    (document.activeElement as HTMLElement).blur();
  };

  it('asks before another side tab replaces Details with unsaved edits', async () => {
    const user = userEvent.setup();
    await editSide(user);
    await user.click(screen.getByRole('tab', { name: 'Spend' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    const panel = screen.getByRole('tabpanel', { name: 'Details' });
    expect(within(panel).getByLabelText('Notes')).toHaveValue('Bring cash');
  });

  it('moves to the other tab once the edits are discarded', async () => {
    const user = userEvent.setup();
    await editSide(user);
    await user.click(screen.getByRole('tab', { name: 'Spend' }));
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByRole('tabpanel', { name: 'Spend' })).toBeInTheDocument();
  });

  it('asks before the Places view replaces the stream and Details', async () => {
    const user = userEvent.setup();
    await editSide(user);
    const browse = screen.getByRole('radiogroup', { name: 'Browse the trip by' });
    await user.click(within(browse).getByRole('radio', { name: 'Places' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByText('Places list')).not.toBeInTheDocument();
    expect(within(screen.getByRole('tabpanel', { name: 'Details' })).getByLabelText('Notes')).toHaveValue('Bring cash');
  });

  it('does not ask for the same switches when nothing is edited, and does not double-ask on selection', async () => {
    const user = userEvent.setup();
    renderChronicle({ activities, url: '/trips/10?day=2027-03-02&item=activity-3' });
    await screen.findAllByRole('heading', { name: 'Temple' });
    await user.click(screen.getByRole('tab', { name: 'Spend' }));
    await user.click(screen.getByRole('tab', { name: 'Details' }));
    const browse = screen.getByRole('radiogroup', { name: 'Browse the trip by' });
    await user.click(within(browse).getByRole('radio', { name: 'Places' }));
    expect(await screen.findByText('Places list')).toBeInTheDocument();
    expect(screen.queryByText('Discard unsaved changes?')).not.toBeInTheDocument();
  });

  it('labels the regions and gives the stream its own heading', async () => {
    renderChronicle({ activities, url: '/trips/10?day=2027-03-02' });
    await screen.findAllByText('Temple');
    expect(screen.getByRole('complementary', { name: 'Days and trip essentials' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Details, map, spend and checklists' })).toBeInTheDocument();
    const stream = screen.getByRole('region', { name: /^Day 2/ });
    expect(within(stream).getByRole('heading', { level: 2 })).toBeInTheDocument();
    expect(within(stream).getAllByRole('list').length).toBeGreaterThan(0);
    expect(screen.getByRole('list', { name: 'Days' })).toBeInTheDocument();
    // Every SegmentedControl is named.
    screen.getAllByRole('radiogroup').forEach((group) => expect(group).toHaveAccessibleName());
    screen.getAllByRole('tablist').forEach((tabs) => expect(tabs).toHaveAccessibleName());
  });

  it('marks the open row as current and gives focus back to it when Details closes', async () => {
    const user = userEvent.setup();
    const { view } = renderChronicle({ activities, url: '/trips/10?day=2027-03-02' });
    await view.findAllByText('Temple');
    const row = view.getAllByRole('button', { name: /Temple/ })[0];
    await user.click(row);
    expect(row).toHaveAttribute('aria-current', 'true');
    // Details takes focus when opened on purpose; closing it returns focus to the row.
    await waitFor(() => expect(document.activeElement?.tagName).toBe('H2'));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(row).toHaveFocus());
    expect(screen.getByTestId('location')).not.toHaveTextContent('item=');
  });

  it('keeps Details closed after Esc even though the URL catches up a render later', async () => {
    const user = userEvent.setup();
    renderChronicle({ activities, url: '/trips/10?day=2027-03-02&item=activity-3' });
    await screen.findAllByRole('heading', { name: 'Temple' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByTestId('location')).not.toHaveTextContent('item='));
    expect(screen.queryByRole('button', { name: 'Close details' })).not.toBeInTheDocument();
  });
});

describe('TripChronicleView browse views', () => {
  const search = () => screen.getByTestId('location').textContent;
  const browse = () => screen.getByRole('radiogroup', { name: 'Browse the trip by' });
  const phone = () => screen.getByRole('radiogroup', { name: 'Show on this screen' });

  it('CHV-001: offers Days, Places, Photos, Budget and Essentials on desktop and phone', async () => {
    renderChronicle();
    const labels = (group: HTMLElement) => within(group).getAllByRole('radio').map((r) => r.textContent);
    expect(labels(browse())).toEqual(['Days', 'Places', 'Photos', 'Budget', 'Essentials']);
    expect(labels(phone())).toEqual(expect.arrayContaining(['Days', 'Places', 'Photos', 'Budget', 'Essentials', 'Map']));
  });

  it('CHV-001c: shows no expenses or amounts when the user hides costs', async () => {
    mocks.getCustomItems.mockResolvedValue([custom({})]);
    mocks.getExpenses.mockResolvedValue([
      { id: 71, description: 'Souvenir', amount: 1234, currency: 'JPY', category: 'other', date: '2027-03-01' } as TripExpense,
    ]);
    const { unmount } = renderChronicle({ url: '/trips/10?day=2027-03-01' });
    expect((await screen.findAllByText('Souvenir')).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('4,000');
    unmount();

    mocks.getExpenses.mockClear();
    useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null, showBudget: false } });
    try {
      renderChronicle({ url: '/trips/10?day=2027-03-01' });
      expect((await screen.findAllByText('Tea ceremony')).length).toBeGreaterThan(0);
      expect(screen.queryByText('Souvenir')).not.toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/4,000|1,234/);
      expect(screen.queryByRole('button', { name: /^Expenses/ })).not.toBeInTheDocument();
      expect(mocks.getExpenses).not.toHaveBeenCalled();
    } finally {
      useAuthStore.setState({ user: null });
    }
  });

  it('CHV-001d: a failed expenses request does not break the trip once costs are hidden', async () => {
    mocks.getExpenses.mockRejectedValue(new Error('429'));
    renderChronicle({ url: '/trips/10?day=2027-03-01' });
    const failed = () => screen.queryAllByRole('button', { name: /try again|retry/i });
    await waitFor(() => expect(failed().length).toBeGreaterThan(0));
    try {
      act(() => useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null, showBudget: false } }));
      await waitFor(() => expect(failed()).toHaveLength(0));
    } finally {
      act(() => useAuthStore.setState({ user: null }));
      mocks.getExpenses.mockResolvedValue([]);
    }
  });

  it('CHV-001b: leaves out Budget and the Spend panel when the user hides the budget', async () => {
    useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null, showBudget: false } });
    try {
      renderChronicle({ url: '/trips/10?view=budget' });
      expect(within(browse()).queryByRole('radio', { name: 'Budget' })).not.toBeInTheDocument();
      expect(within(phone()).queryByRole('radio', { name: 'Budget' })).not.toBeInTheDocument();
      // An old Budget link lands on the days, and the URL follows.
      await waitFor(() => expect(search()).toBe(''));
      expect(within(browse()).getByRole('radio', { name: 'Days' })).toBeChecked();
      expect(screen.queryByText('Budget workspace')).not.toBeInTheDocument();
      expect(await screen.findByRole('tab', { name: 'Checklists' })).toBeInTheDocument();
      expect(screen.queryByRole('tab', { name: 'Spend' })).not.toBeInTheDocument();
    } finally {
      useAuthStore.setState({ user: null });
    }
  });

  it('CHV-001e: falls back from Spend tab and Expenses lens when showBudget turns off while mounted', async () => {
    mocks.getCustomItems.mockResolvedValue([custom({})]);
    mocks.getExpenses.mockResolvedValue([
      { id: 71, description: 'Souvenir', amount: 1234, currency: 'JPY', category: 'other', date: '2027-03-01' } as TripExpense,
    ]);
    const user = userEvent.setup();
    renderChronicle({ url: '/trips/10?day=2027-03-01' });

    await user.click(await screen.findByRole('tab', { name: 'Spend' }));
    expect(screen.getByText('Day spend')).toBeInTheDocument();

    const expensesLens = screen.getAllByRole('button', { name: /^Expenses/ })[0];
    await user.click(expensesLens);
    expect(expensesLens).toHaveAttribute('aria-pressed', 'true');

    try {
      act(() => useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null, showBudget: false } }));
      await waitFor(() => expect(screen.queryByText('Day spend')).not.toBeInTheDocument());
      expect(screen.queryByRole('tab', { name: 'Spend' })).not.toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Map' })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getAllByText('Tea ceremony').length).toBeGreaterThan(0);
    } finally {
      act(() => useAuthStore.setState({ user: null }));
    }
  });

  it.each([
    ['Photos', 'photos', 'Photos workspace'],
    ['Budget', 'budget', 'Budget workspace'],
    ['Essentials', 'essentials', 'Essentials workspace (top)'],
  ])('CHV-002: the %s view replaces the day stream and the side panel', async (label, view, text) => {
    const user = userEvent.setup();
    renderChronicle();
    await user.click(within(browse()).getByRole('radio', { name: label }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(search()).toBe(`?view=${view}`);
    expect(screen.queryByRole('complementary', { name: 'Details, map, spend and checklists' })).not.toBeInTheDocument();
    // The view uses the full width: no day list beside it, and no Add to Day.
    expect(screen.queryByRole('complementary', { name: 'Days and trip essentials' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add to / })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Whole trip' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument();
    await user.click(within(browse()).getByRole('radio', { name: 'Days' }));
    expect(search()).toBe('');
    expect(screen.queryByText(text)).not.toBeInTheDocument();
  });

  it('CHV-003: the phone switch opens the same views', async () => {
    const user = userEvent.setup();
    renderChronicle();
    await user.click(within(phone()).getByRole('radio', { name: 'Photos' }));
    expect(await screen.findByText('Photos workspace')).toBeInTheDocument();
    await user.click(within(phone()).getByRole('radio', { name: 'Budget' }));
    expect(await screen.findByText('Budget workspace')).toBeInTheDocument();
    expect(search()).toBe('?view=budget');
  });

  it('CHV-004: opens straight onto a view and a section from the URL', async () => {
    renderChronicle({ url: '/trips/10?view=essentials&section=deadlines' });
    expect(await screen.findByText('Essentials workspace (deadlines)')).toBeInTheDocument();
  });

  it('CHV-005: a jump link in Essentials writes the section to the URL', async () => {
    const user = userEvent.setup();
    renderChronicle({ url: '/trips/10?view=essentials' });
    await user.click(await screen.findByRole('button', { name: 'jump to emergency' }));
    expect(search()).toBe('?view=essentials&section=emergency');
  });

  it('CHV-006: drops section outside Essentials and an unknown view', async () => {
    renderChronicle({ url: '/trips/10?view=budget&section=links' });
    expect(await screen.findByText('Budget workspace')).toBeInTheDocument();
    await waitFor(() => expect(search()).toBe('?view=budget'));
  });

  it('CHV-007: the view switch carries the photo count, and there is no separate Photos button', async () => {
    const user = userEvent.setup();
    renderChronicle({ photosCount: 12 });
    expect(screen.queryByRole('button', { name: /^Photos/ })).not.toBeInTheDocument();
    await user.click(within(browse()).getByRole('radio', { name: 'Photos (12)' }));
    expect(await screen.findByText('Photos workspace')).toBeInTheDocument();
  });

  it('CHV-010: the view switch sits in the toolbar, before the phase menu, not in the day list aside', () => {
    renderChronicle();
    const aside = screen.getByRole('complementary', { name: 'Days and trip essentials' });
    expect(within(aside).queryByRole('radiogroup', { name: 'Browse the trip by' })).not.toBeInTheDocument();
    const toolbar = browse().parentElement!.parentElement!;
    const phaseMenu = within(toolbar).getByRole('button', { name: 'Trip view: Plan' });
    expect(browse().compareDocumentPosition(phaseMenu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('CHV-012: views that look the same in every phase have no phase menu', async () => {
    renderChronicle({ url: '/trips/10?view=budget' });
    expect(await screen.findByText('Budget workspace')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Trip view:/ })).not.toBeInTheDocument();
  });

  it('CHV-011: Days and Places keep the day list; Add to Day shows on both', async () => {
    const user = userEvent.setup();
    renderChronicle();
    expect(screen.getByRole('complementary', { name: 'Days and trip essentials' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Add to / })).toBeInTheDocument();
    await user.click(within(browse()).getByRole('radio', { name: 'Places' }));
    expect(await screen.findByText('Places list')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Days and trip essentials' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Add to / })).toBeInTheDocument();
  });

  it('CHV-012: the side panel tabs are named apart from the page views', () => {
    renderChronicle();
    const tabs = within(screen.getByRole('tablist', { name: 'Side panel' }))
      .getAllByRole('tab')
      .map((tab) => tab.textContent);
    expect(tabs).toEqual(['Map', 'Details', 'Spend', 'Checklists']);
  });

  it('CHV-008: the Budget panel link opens the Budget view', async () => {
    const user = userEvent.setup();
    renderChronicle();
    await user.click(screen.getByRole('tab', { name: 'Spend' }));
    await user.click(await screen.findByRole('button', { name: /Full budget and settle-up/ }));
    expect(await screen.findByText('Budget workspace')).toBeInTheDocument();
  });

  it('CHV-009: a palette "Go to day" command from another view returns to Days on that day', async () => {
    renderChronicle({ url: '/trips/10?view=budget' });
    expect(await screen.findByText('Budget workspace')).toBeInTheDocument();
    act(() => useTripCommandStore.getState().post({ kind: 'goto-day', tripId: 10, day: 2 }));
    await waitFor(() => expect(search()).toBe('?day=2027-03-02'));
    expect(screen.queryByText('Budget workspace')).not.toBeInTheDocument();
  });
});

describe('TripChronicleView home time and trip summary', () => {
  const museum = {
    id: 1,
    tripId: 10,
    name: 'Museum',
    startTime: '2027-03-01T01:00:00.000Z',
    endTime: null,
    allDay: false,
    timezone: null,
    category: null,
  } as unknown as Activity;
  const hotel = {
    id: 7,
    tripId: 10,
    type: 'hotel',
    name: 'Hotel Alfama',
    checkInDate: '2027-03-02T06:00:00.000Z',
    checkOutDate: '2027-03-03T01:00:00.000Z',
    timezone: 'Asia/Tokyo',
  } as unknown as Lodging;

  const setUser = (timezone: string) =>
    useAuthStore.setState({
      user: { id: 1, timezone } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
    });

  beforeEach(() => {
    vi.clearAllMocks();
    installMemoryLocalStorage();
    mocks.getCustomItems.mockResolvedValue([]);
    mocks.getExpenses.mockResolvedValue([]);
    mocks.getDeadlines.mockResolvedValue([]);
    mocks.validateTrip.mockResolvedValue(null);
  });

  afterEach(() => {
    useAuthStore.setState({ user: null });
  });

  it('shows home time under each time once the toggle is on, and remembers it', async () => {
    setUser('America/Los_Angeles');
    const user = userEvent.setup();
    const first = renderChronicle({ activities: [museum] });
    await screen.findAllByText('Museum');
    expect(screen.queryByTestId('home-time')).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Show home time' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    // 10:00 AM in Tokyo is 5:00 PM the day before in Los Angeles.
    expect(first.view.getByTestId('home-time')).toHaveTextContent('5:00 PM PST');
    expect(localStorage.getItem('chronicle-show-home-time:1')).toBe('1');
  });

  it('starts with home time on when it was left on, and shows it in the whole-trip stream', async () => {
    setUser('America/Los_Angeles');
    localStorage.setItem('chronicle-show-home-time:1', '1');
    const user = userEvent.setup();
    const { view } = renderChronicle({ activities: [museum] });
    await screen.findAllByText('Museum');
    expect(screen.getByRole('button', { name: 'Show home time' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getAllByRole('radio', { name: 'Whole trip' })[0]);
    expect(within(screen.getByTestId('chronicle-trip-stream')).getByTestId('home-time')).toHaveTextContent('PST');
    expect(view.getAllByTestId('home-time').length).toBeGreaterThan(0);
  });

  it('hides the toggle when the trip and every item are in the home zone', async () => {
    setUser('Asia/Tokyo');
    renderChronicle({ activities: [museum] });
    await screen.findAllByText('Museum');
    expect(screen.queryByRole('button', { name: 'Show home time' })).not.toBeInTheDocument();
  });

  it('shows the toggle when the trip is at home but one item is in another zone', async () => {
    setUser('Asia/Tokyo');
    renderChronicle({ activities: [{ ...museum, timezone: 'Europe/Paris' } as Activity] });
    await screen.findAllByText('Museum');
    expect(screen.getByRole('button', { name: 'Show home time' })).toBeInTheDocument();
  });

  it('opens a Next bookings row on its day in Details', async () => {
    setUser('America/Los_Angeles');
    const user = userEvent.setup();
    renderChronicle({ lodging: [hotel] });
    const row = (await screen.findAllByRole('button', { name: 'Open Hotel Alfama' }))[0];
    await user.click(row);
    await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('day=2027-03-02'));
    expect(screen.getByTestId('location').textContent).toContain('item=');
    expect((await screen.findAllByText('Hotel Alfama')).length).toBeGreaterThan(0);
  });

  it('prints this day with maps from the Print menu', async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderChronicle({ activities: [museum] });
    await screen.findAllByText('Museum');
    await user.click(screen.getByRole('button', { name: 'Print' }));
    await user.click(screen.getByRole('button', { name: /^This day with maps \(/ }));
    // No mapped items in this trip, so there is no map to wait for: the dialog opens.
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    print.mockRestore();
  });
});

describe('daylight on a Tokyo day of a New York trip', () => {
  const nyTrip = { ...trip, timezone: 'America/New_York' } as unknown as Trip;
  // Tokyo, 1 March 2027: sunrise 6:30 AM JST, sunset 6:00 PM JST.
  const tokyoWeather = {
    id: 1,
    tripId: 10,
    locationId: null,
    date: '2027-03-01',
    temperatureHigh: 60,
    temperatureLow: 45,
    conditions: 'Clear',
    precipitation: 0,
    humidity: 40,
    windSpeed: 5,
    sunrise: '2027-02-28T21:30:00.000Z',
    sunset: '2027-03-01T09:00:00.000Z',
    fetchedAt: '2027-02-01T00:00:00.000Z',
    createdAt: '2027-02-01T00:00:00.000Z',
  };
  const tokyoActivity = (id: number, name: string, startTime: string) =>
    ({
      id,
      tripId: 10,
      name,
      startTime,
      endTime: null,
      allDay: false,
      timezone: 'Asia/Tokyo',
      locationId: null,
    }) as unknown as Activity;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCustomItems.mockResolvedValue([]);
    mocks.getExpenses.mockResolvedValue([]);
    mocks.getDeadlines.mockResolvedValue([]);
    vi.mocked(weatherService.getWeatherForTrip).mockResolvedValue([tokyoWeather] as never);
  });

  it('names the marker zone, flags only the evening hike, and gives the Inspector the same note', async () => {
    const user = userEvent.setup();
    renderChronicle({
      trip: nyTrip,
      activities: [
        tokyoActivity(1, 'Morning Ridge Hike', '2027-03-01T01:00:00.000Z'), // 10:00 AM JST
        tokyoActivity(2, 'Dusk Beach Walk', '2027-03-01T08:55:00.000Z'), // 5:55 PM JST
      ],
    });
    // The marker reads in JST, labelled, not 4:00 AM in New York.
    expect(await screen.findByRole('separator', { name: 'Sunset at 6:00 PM GMT+9' })).toBeInTheDocument();
    const morning = await screen.findByRole('button', { name: /Morning Ridge Hike/ });
    const evening = await screen.findByRole('button', { name: /Dusk Beach Walk/ });
    expect(within(morning).queryByText('After sunset')).not.toBeInTheDocument();
    expect(within(evening).getByText('After sunset')).toBeInTheDocument();

    await user.click(evening);
    expect(
      (await screen.findAllByText('Sunset is at 6:00 PM GMT+9. This outdoor stop starts at 5:55 PM GMT+9, just before dark.'))
        .length
    ).toBeGreaterThan(0);
  });
});

describe('route replay wiring', () => {
  const place = (id: number, excludeFromMap = false) =>
    ({
      id,
      tripId: 10,
      name: `Place ${id}`,
      latitude: 35 + id,
      longitude: 139 + id,
      excludeFromMap,
    }) as unknown as Location;
  const stop = (id: number, locationId: number) =>
    ({
      id,
      tripId: 10,
      name: `Stop ${id}`,
      startTime: `2027-03-01T0${id}:00:00.000Z`,
      endTime: null,
      allDay: false,
      timezone: 'Asia/Tokyo',
      locationId,
    }) as unknown as Activity;
  const photo = (id: number) => ({ id, takenAt: '2027-03-02T03:00:00.000Z', isFavorite: false, thumbnailPath: `/t${id}.jpg` });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCustomItems.mockResolvedValue([]);
    mocks.getExpenses.mockResolvedValue([]);
    mocks.getDeadlines.mockResolvedValue([]);
    vi.mocked(weatherService.getWeatherForTrip).mockResolvedValue([] as never);
  });

  const openTripMap = async (user: ReturnType<typeof userEvent.setup>) => {
    const scope = await screen.findByRole('radiogroup', { name: 'Map shows' });
    await user.click(within(scope).getByRole('radio', { name: 'Trip' }));
  };

  it('leaves a place hidden from maps out of the replay, and the Replay button agrees', async () => {
    const user = userEvent.setup();
    renderChronicle({
      locations: [place(1), place(2, true), place(3)],
      activities: [stop(1, 1), stop(2, 2), stop(3, 3)],
    });
    await openTripMap(user);
    await user.click(await screen.findByRole('button', { name: /Replay/ }));
    expect(await screen.findByTestId('replay-player')).toHaveTextContent('2 stops');
  });

  it('offers no Replay when only one visible stop remains', async () => {
    const user = userEvent.setup();
    renderChronicle({
      locations: [place(1), place(2, true)],
      activities: [stop(1, 1), stop(2, 2)],
    });
    await openTripMap(user);
    expect(screen.queryByRole('button', { name: /Replay/ })).not.toBeInTheDocument();
  });

  it('fetches every page of photos, only once the replay is open', async () => {
    const user = userEvent.setup();
    const spy = vi
      .spyOn(photoService, 'getPhotosByTrip')
      .mockResolvedValueOnce({ photos: [photo(1)], total: 1001, hasMore: true } as never)
      .mockResolvedValueOnce({ photos: [photo(2)], total: 1001, hasMore: false } as never);
    renderChronicle({
      locations: [place(1), place(3)],
      activities: [stop(1, 1), stop(3, 3)],
      photosCount: 1001,
    });
    await openTripMap(user);
    await screen.findByRole('button', { name: /Replay/ });
    expect(spy).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Replay/ }));
    await screen.findByTestId('replay-player');
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[0][1]).toMatchObject({ skip: 0, take: 1000 });
    expect(spy.mock.calls[1][1]).toMatchObject({ skip: 1000, take: 1000 });
  });

  it('mounts one player only when the map is expanded', async () => {
    const user = userEvent.setup();
    renderChronicle({
      locations: [place(1), place(3)],
      activities: [stop(1, 1), stop(3, 3)],
    });
    await openTripMap(user);
    await user.click(await screen.findByRole('button', { name: /Replay/ }));
    expect(await screen.findAllByTestId('replay-player')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /Expand/ }));
    expect(screen.getAllByTestId('replay-player')).toHaveLength(1);
  });
});
