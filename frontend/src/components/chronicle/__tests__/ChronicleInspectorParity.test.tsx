import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChronicleInspector from '../ChronicleInspector';
import type { ChronicleBlock } from '../../../utils/dayChronicle';

const updateActivity = vi.fn().mockResolvedValue({});
const updateCustomItem = vi.fn().mockResolvedValue({});
const updateLodging = vi.fn().mockResolvedValue({});
const createDeadline = vi.fn().mockResolvedValue({});
const getDeadlinesByTrip = vi.fn().mockResolvedValue([]);

vi.mock('../../../services/activity.service', () => ({
  default: {
    updateActivity: (...args: unknown[]) => updateActivity(...args),
    deleteActivity: vi.fn(),
    getActivitiesByTrip: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock('../../../services/transportation.service', () => ({
  default: { updateTransportation: vi.fn().mockResolvedValue({}), deleteTransportation: vi.fn() },
}));
vi.mock('../../../services/lodging.service', () => ({
  default: { updateLodging: (...args: unknown[]) => updateLodging(...args), deleteLodging: vi.fn() },
}));
vi.mock('../../../services/customItem.service', () => ({
  default: {
    updateCustomItem: (...args: unknown[]) => updateCustomItem(...args),
    deleteCustomItem: vi.fn(),
    getTypes: vi.fn().mockResolvedValue([{ id: 2, name: 'Experience' }]),
  },
}));
vi.mock('../../../services/foodLog.service', () => ({ foodLogService: { updateEntry: vi.fn(), deleteEntry: vi.fn() } }));
vi.mock('../../../services/expense.service', () => ({ expenseService: { updateExpense: vi.fn(), deleteExpense: vi.fn() } }));
vi.mock('../../../services/journalEntry.service', () => ({
  default: { updateJournalEntry: vi.fn().mockResolvedValue({}), deleteJournalEntry: vi.fn() },
}));
vi.mock('../../../services/location.service', () => ({
  default: { getLocationsByTrip: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../../services/user.service', () => ({
  default: {
    getMe: vi.fn().mockResolvedValue({ activityCategories: [], dietaryPreferences: ['vegan'] }),
  },
}));
vi.mock('../../../services/loyaltyProgram.service', () => ({
  LOYALTY_PROGRAMS_QUERY_KEY: ['loyalty-programs'],
  default: { getAll: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../../services/bookingDeadline.service', () => ({
  default: {
    getDeadlinesByTrip: (...args: unknown[]) => getDeadlinesByTrip(...args),
    createDeadline: (...args: unknown[]) => createDeadline(...args),
    updateDeadline: vi.fn(),
    deleteDeadline: vi.fn(),
  },
}));
vi.mock('../../LinkPanel', () => ({ default: () => null }));
vi.mock('../../LinkedEntitiesDisplay', () => ({
  default: (props: { entityType: string; entityId: number }) => (
    <div data-testid="linked-entities" data-entity-type={props.entityType} data-entity-id={props.entityId} />
  ),
}));

function block(key: string, extra: Partial<ChronicleBlock> = {}): ChronicleBlock {
  const [entity, id] = key.split('-');
  return {
    key,
    number: 1,
    entityType: entity as ChronicleBlock['entityType'],
    entityId: Number(id),
    lens: 'activity',
    title: key,
    subtitle: null,
    notes: null,
    time: '2026-10-14T05:00:00.000Z',
    timezone: 'Asia/Tokyo',
    allDay: false,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    legacyTab: 'activities',
    raw: {
      name: key,
      notes: null,
      cost: null,
      currency: null,
      start: '2026-10-14T05:00:00.000Z',
      timezone: 'Asia/Tokyo',
    },
    ...extra,
  };
}

function renderInspector(current: ChronicleBlock, onOpenLegacyTab = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ChronicleInspector
        tripId={10}
        block={current}
        dayKey="2026-10-14"
        defaultCurrency="USD"
        onOpenLegacyTab={onOpenLegacyTab}
      />
    </QueryClientProvider>
  );
  return { onOpenLegacyTab };
}

const edit = async (current: ChronicleBlock) => {
  const user = userEvent.setup();
  renderInspector(current);
  await user.click(screen.getByRole('button', { name: 'Edit' }));
  return user;
};
const save = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Save' }));

beforeEach(() => {
  updateActivity.mockClear();
  updateCustomItem.mockClear();
  updateLodging.mockClear();
  createDeadline.mockClear();
});

describe('Details panel: Markdown notes', () => {
  it('offers the Markdown editor for notes, an activity description and a journal entry', async () => {
    await edit(block('activity-1'));
    // One Preview toggle each: description and notes.
    expect(screen.getAllByRole('button', { name: 'Preview' })).toHaveLength(2);
    expect(screen.getByLabelText('Notes')).toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toBeInTheDocument();
  });

  it('labels a journal entry as the entry and keeps it editable', async () => {
    await edit(block('journal-4', { entityType: 'journal', legacyTab: 'journal' }));
    expect(screen.getByRole('button', { name: 'Preview' })).toBeInTheDocument();
    expect(screen.getByLabelText('Entry')).toBeInTheDocument();
  });
});

describe('Details panel: All day', () => {
  it('ticks All day on a timed activity and saves it at midnight with allDay true', async () => {
    const user = await edit(block('activity-1'));
    const timeInput = screen.getByLabelText('Time');
    expect(timeInput).not.toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'All day' }));
    expect(timeInput).toBeDisabled();
    await save(user);
    await waitFor(() => expect(updateActivity).toHaveBeenCalledTimes(1));
    // Midnight in Tokyo on the 14th.
    expect(updateActivity).toHaveBeenCalledWith(1, { startTime: '2026-10-13T15:00:00.000Z', allDay: true });
  });

  it('unticking All day offers a time and saves the activity as timed', async () => {
    const user = await edit(block('activity-1', { allDay: true, time: null }));
    const box = screen.getByRole('checkbox', { name: 'All day' });
    expect(box).toBeChecked();
    await user.click(box);
    expect(screen.getByLabelText('Time')).toHaveValue('12:00');
    await save(user);
    await waitFor(() => expect(updateActivity).toHaveBeenCalledTimes(1));
    expect(updateActivity).toHaveBeenCalledWith(1, { startTime: '2026-10-14T03:00:00.000Z', allDay: false });
  });

  it('saves an all-day custom item end as the last minute of that day', async () => {
    const user = await edit(
      block('custom-5', {
        entityType: 'custom',
        legacyTab: 'custom',
        allDay: true,
        time: null,
        raw: {
          name: 'Festival',
          notes: null,
          cost: null,
          currency: null,
          start: '2026-10-13T15:00:00.000Z',
          timezone: 'Asia/Tokyo',
          endTime: '2026-10-14T14:59:00.000Z',
        },
      })
    );
    expect(screen.getByLabelText('End day')).toHaveValue('2026-10-14');
    fireEvent.change(screen.getByLabelText('End day'), { target: { value: '2026-10-16' } });
    await save(user);
    await waitFor(() => expect(updateCustomItem).toHaveBeenCalledTimes(1));
    expect(updateCustomItem).toHaveBeenCalledWith(5, { endTime: '2026-10-16T14:59:00.000Z' });
  });

  it('is not offered on a stay', async () => {
    await edit(block('lodging-3', { entityType: 'lodging', legacyTab: 'lodging', stayRole: 'check-in' }));
    expect(screen.queryByRole('checkbox', { name: 'All day' })).toBeNull();
  });
});

describe('Details panel: booking deadlines', () => {
  it('adds a deadline with the activity and sends it to the booking', async () => {
    const user = await edit(block('activity-1'));
    await user.click(screen.getByRole('button', { name: '+ Add deadline' }));
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '2026-10-12T10:00' } });
    await user.click(screen.getByRole('button', { name: 'Add deadline' }));
    expect(screen.getByText('Free cancellation ends')).toBeInTheDocument();
    await save(user);
    await waitFor(() => expect(createDeadline).toHaveBeenCalledTimes(1));
    expect(createDeadline).toHaveBeenCalledWith(10, {
      entityType: 'activity',
      entityId: 1,
      kind: 'cancellation',
      // 10:00 on the 12th in Tokyo, the activity's own zone.
      dueAt: '2026-10-12T01:00:00.000Z',
      note: null,
    });
  });

  it('commits a deadline that was typed but not added when Save is pressed', async () => {
    const user = await edit(block('transportation-2', { entityType: 'transportation', legacyTab: 'transportation' }));
    await user.click(screen.getByRole('button', { name: '+ Add deadline' }));
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '2026-10-12T10:00' } });
    await save(user);
    await waitFor(() => expect(createDeadline).toHaveBeenCalledTimes(1));
    expect(createDeadline.mock.calls[0][1]).toMatchObject({ entityType: 'transportation', entityId: 2 });
  });

  it('is on stays but not on custom items or journal entries', async () => {
    const { unmount } = renderAndEdit(block('lodging-3', { entityType: 'lodging', legacyTab: 'lodging', stayRole: 'check-in' }));
    expect(await screen.findByRole('button', { name: '+ Add deadline' })).toBeInTheDocument();
    unmount();
    const custom = renderAndEdit(block('custom-5', { entityType: 'custom', legacyTab: 'custom' }));
    expect(screen.queryByRole('button', { name: '+ Add deadline' })).toBeNull();
    custom.unmount();
    renderAndEdit(block('journal-4', { entityType: 'journal', legacyTab: 'journal' }));
    expect(screen.queryByRole('button', { name: '+ Add deadline' })).toBeNull();
  });

  function renderAndEdit(current: ChronicleBlock) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
      <QueryClientProvider client={client}>
        <ChronicleInspector
          tripId={10}
          block={current}
          dayKey="2026-10-14"
          defaultCurrency="USD"
          onOpenLegacyTab={vi.fn()}
        />
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    return view;
  }
});

describe('Details panel: stay address', () => {
  const stay = (address: string | null) =>
    block('lodging-3', {
      entityType: 'lodging',
      legacyTab: 'lodging',
      stayRole: 'check-in',
      subtitle: address ? `Hotel · ${address}` : 'Hotel',
      raw: {
        name: 'Hotel Alfama',
        notes: null,
        cost: null,
        currency: null,
        start: '2026-10-14T05:00:00.000Z',
        timezone: 'Asia/Tokyo',
        stayType: 'hotel',
        address,
        checkIn: '2026-10-14T05:00:00.000Z',
        checkOut: '2026-10-16T02:00:00.000Z',
      },
    });

  it('shows an older stay address when viewing', () => {
    renderInspector(stay('Rua de São Pedro 12'));
    expect(screen.getByText(/Rua de São Pedro 12/)).toBeInTheDocument();
  });

  it('edits and clears an address the stay already has', async () => {
    const user = await edit(stay('Rua de São Pedro 12'));
    expect(screen.getByLabelText('Address')).toHaveValue('Rua de São Pedro 12');
    await user.clear(screen.getByLabelText('Address'));
    await save(user);
    await waitFor(() => expect(updateLodging).toHaveBeenCalledTimes(1));
    expect(updateLodging).toHaveBeenCalledWith(3, { address: null });
  });

  it('does not offer an address on a stay that has none', async () => {
    await edit(stay(null));
    expect(screen.queryByLabelText('Address')).toBeNull();
  });
});

describe('Details panel: linked items, dietary badges and the full form', () => {
  it('shows linked item chips in view mode for the linkable types', () => {
    const cases: Array<[ChronicleBlock, string]> = [
      [block('activity-1'), 'ACTIVITY'],
      [block('transportation-2', { entityType: 'transportation' }), 'TRANSPORTATION'],
      [block('lodging-3', { entityType: 'lodging', stayRole: 'check-in' }), 'LODGING'],
      [block('journal-4', { entityType: 'journal' }), 'JOURNAL_ENTRY'],
      [block('custom-5', { entityType: 'custom' }), 'CUSTOM_ITEM'],
    ];
    for (const [current, type] of cases) {
      const { unmount } = render(
        <QueryClientProvider client={new QueryClient()}>
          <ChronicleInspector
            tripId={10}
            block={current}
            dayKey="2026-10-14"
            defaultCurrency="USD"
            onOpenLegacyTab={vi.fn()}
          />
        </QueryClientProvider>
      );
      expect(screen.getByTestId('linked-entities')).toHaveAttribute('data-entity-type', type);
      unmount();
    }
  });

  it('has no linked item chips on a meal or an expense', () => {
    renderInspector(block('food-6', { entityType: 'food' }));
    expect(screen.queryByTestId('linked-entities')).toBeNull();
  });

  it('shows the dietary options of an activity in view mode', async () => {
    renderInspector(
      block('activity-1', {
        raw: {
          name: 'Cooking class',
          notes: null,
          cost: null,
          currency: null,
          start: '2026-10-14T05:00:00.000Z',
          dietaryTags: ['vegan'],
        },
      })
    );
    expect(await screen.findByTitle('Vegan')).toBeInTheDocument();
  });

  it.each([
    ['activity-1', 'activity'],
    ['transportation-2', 'transportation'],
    ['lodging-3', 'lodging'],
    ['journal-4', 'journal'],
    ['custom-5', 'custom'],
  ] as const)('hides "Open full form" for %s', (key, entityType) => {
    renderInspector(block(key, { entityType }));
    expect(screen.queryByRole('button', { name: /Open full form/ })).toBeNull();
  });

  it.each([
    ['food-6', 'food'],
    ['expense-7', 'expense'],
  ] as const)('keeps "Open full form" for %s until a later step', (key, entityType) => {
    const { onOpenLegacyTab } = renderInspector(block(key, { entityType, legacyTab: 'food-log' }));
    fireEvent.click(screen.getByRole('button', { name: /Open full form/ }));
    expect(onOpenLegacyTab).toHaveBeenCalledWith('food-log', Number(key.split('-')[1]));
  });
});

describe('Details panel: item types', () => {
  it('opens the item type manager from a custom item, in a dialog of its own', async () => {
    const user = await edit(block('custom-5', { entityType: 'custom', legacyTab: 'custom' }));
    await user.click(screen.getByRole('button', { name: 'Manage item types' }));
    expect(await screen.findByRole('heading', { name: 'Manage item types' })).toBeInTheDocument();
    // The edit form is still there underneath.
    expect(screen.getByLabelText('Item type')).toBeInTheDocument();
  });
});
