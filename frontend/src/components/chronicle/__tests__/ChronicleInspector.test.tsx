import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '../../../store/authStore';
import ChronicleInspector from '../ChronicleInspector';
import type { ChronicleBlock } from '../../../utils/dayChronicle';

const updateLodging = vi.fn().mockResolvedValue({});
const updateFoodEntry = vi.fn().mockResolvedValue({});
const updateActivity = vi.fn().mockResolvedValue({});
const updateTransportation = vi.fn().mockResolvedValue({});
const updateCustomItem = vi.fn().mockResolvedValue({});
const deleteCustomItem = vi.fn().mockResolvedValue(undefined);
const updateExpense = vi.fn().mockResolvedValue({});

vi.mock('../../../services/lodging.service', () => ({
  default: { updateLodging: (...args: unknown[]) => updateLodging(...args), deleteLodging: vi.fn() },
}));
vi.mock('../../../services/foodLog.service', () => ({
  foodLogService: {
    updateEntry: (...args: unknown[]) => updateFoodEntry(...args),
    deleteEntry: vi.fn(),
  },
}));
vi.mock('../../../services/location.service', () => ({
  default: {
    getLocationsByTrip: vi.fn().mockResolvedValue([
      { id: 2, name: 'Gion Corner', city: 'Kyoto', address: null },
      { id: 7, name: 'Nishiki Market', city: 'Kyoto', address: null },
    ]),
  },
}));
vi.mock('../../../services/activity.service', () => ({
  default: {
    updateActivity: (...args: unknown[]) => updateActivity(...args),
    deleteActivity: vi.fn(),
    getActivitiesByTrip: vi.fn().mockResolvedValue([
      { id: 1, name: 'Tea ceremony', parentId: null },
      { id: 2, name: 'Day trip', parentId: null },
      { id: 3, name: 'Fushimi Inari', parentId: 2 },
      { id: 4, name: 'Kyoto walk', parentId: null },
    ]),
  },
}));
vi.mock('../../../services/loyaltyProgram.service', () => ({
  LOYALTY_PROGRAMS_QUERY_KEY: ['loyalty-programs'],
  default: {
    getAll: vi.fn().mockResolvedValue([
      {
        id: 9,
        type: 'airline',
        providerName: 'ANA',
        name: 'Mileage Club',
        membershipNumber: '123',
      },
    ]),
  },
}));
vi.mock('../../../services/transportation.service', () => ({
  default: {
    updateTransportation: (...args: unknown[]) => updateTransportation(...args),
    deleteTransportation: vi.fn(),
  },
}));
vi.mock('../../../services/expense.service', () => ({
  expenseService: { updateExpense: (...args: unknown[]) => updateExpense(...args), deleteExpense: vi.fn() },
}));
vi.mock('../../../services/customItem.service', () => ({
  default: {
    updateCustomItem: (...args: unknown[]) => updateCustomItem(...args),
    deleteCustomItem: (...args: unknown[]) => deleteCustomItem(...args),
    getTypes: vi.fn().mockResolvedValue([
      { id: 2, name: 'Experience' },
      { id: 3, name: 'Wellness' },
    ]),
  },
}));
vi.mock('../../../services/user.service', () => ({
  default: {
    getMe: vi.fn().mockResolvedValue({
      activityCategories: [
        { name: 'Culture', emoji: 'C' },
        { name: 'Dining', emoji: 'D' },
      ],
    }),
  },
}));
vi.mock('../../../services/journalEntry.service', () => ({ default: {} }));
vi.mock('../../LinkPanel', () => ({ default: () => null }));
vi.mock('../../LinkedEntitiesDisplay', () => ({
  default: (props: { entityType: string; entityId: number }) => (
    <div data-testid="linked-entities" data-entity-type={props.entityType} data-entity-id={props.entityId} />
  ),
}));

const checkOutBlock: ChronicleBlock = {
  key: 'lodging-3-check-out',
  number: 1,
  entityType: 'lodging',
  entityId: 3,
  lens: 'logistics',
  title: 'Check-out: Hotel Alfama',
  subtitle: null,
  notes: null,
  time: '2026-10-17T11:00:00.000Z',
  timezone: 'UTC',
  allDay: false,
  cost: null,
  currency: null,
  rating: null,
  photoCount: 0,
  confirmationNumber: null,
  point: null,
  endPoint: null,
  stayRole: 'check-out',
  raw: {
    name: 'Hotel Alfama',
    notes: null,
    cost: 450,
    currency: 'EUR',
    start: '2026-10-17T11:00:00.000Z',
  },
};

function renderInspector(block: ChronicleBlock) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ChronicleInspector
        tripId={10}
        block={block}
        dayKey="2026-10-17"
        defaultCurrency="USD"
      />
    </QueryClientProvider>
  );
}

describe('ChronicleInspector', () => {
  beforeEach(() => {
    updateLodging.mockClear();
    updateFoodEntry.mockClear();
  });

  it('sends nothing when a check-out block is saved without changes', async () => {
    const user = userEvent.setup();
    renderInspector(checkOutBlock);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull());
    expect(updateLodging).not.toHaveBeenCalled();
  });

  it('edits only checkOutDate for a check-out time change, with no cost or check-in', async () => {
    const user = userEvent.setup();
    renderInspector(checkOutBlock);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const time = screen.getByLabelText('Check-out time');
    await user.clear(time);
    await user.type(time, '12:30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateLodging).toHaveBeenCalledTimes(1));
    expect(updateLodging).toHaveBeenCalledWith(3, { checkOutDate: '2026-10-17T12:30:00.000Z' });
  });

  it('hides the cost, and saves other edits without touching it, when the user hides costs', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null, showBudget: false } });
    try {
      renderInspector(checkOutBlock);
      expect(screen.queryByText('Cost')).not.toBeInTheDocument();
      expect(document.body.textContent).not.toContain('450');

      await user.click(screen.getByRole('button', { name: /edit/i }));
      expect(screen.queryByLabelText('Cost')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Currency')).not.toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/^Notes/), { target: { value: 'Late checkout' } });
      await user.click(screen.getByRole('button', { name: /save/i }));

      await waitFor(() => expect(updateLodging).toHaveBeenCalledTimes(1));
      const payload = updateLodging.mock.calls[0][1];
      expect(payload).not.toHaveProperty('cost');
      expect(payload).not.toHaveProperty('currency');
    } finally {
      useAuthStore.setState({ user: null });
    }
  });

  it('shows the real cost and currency of the stay', async () => {
    const user = userEvent.setup();
    renderInspector(checkOutBlock);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Cost')).toHaveValue(450);
    expect(screen.getByLabelText('Currency')).toHaveValue('EUR');
  });

  it('writes only the notes of a food entry and leaves the restaurant alone', async () => {
    const user = userEvent.setup();
    renderInspector({
      ...checkOutBlock,
      key: 'food-5',
      entityType: 'food',
      entityId: 5,
      lens: 'food',
      title: 'Kaiseki at Gion Karyo',
      stayRole: undefined,
      rating: 4,
      raw: { name: 'Gion Karyo', dish: 'Kaiseki', notes: null, cost: null, currency: null, start: null },
    });
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Restaurant')).toHaveValue('Gion Karyo');
    expect(screen.getByLabelText('Day')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Notes'), 'Lovely');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateFoodEntry).toHaveBeenCalledTimes(1));
    expect(updateFoodEntry).toHaveBeenCalledWith(10, 5, { notes: 'Lovely' });
  });

  it('sends the new day of a meal as a calendar date, and nothing else', async () => {
    const user = userEvent.setup();
    renderInspector({
      ...checkOutBlock,
      key: 'food-5',
      entityType: 'food',
      entityId: 5,
      lens: 'food',
      title: 'Kaiseki at Gion Karyo',
      stayRole: undefined,
      rating: 4,
      raw: { name: 'Gion Karyo', dish: 'Kaiseki', notes: null, cost: null, currency: null, start: null },
    });
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-10-16' } });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateFoodEntry).toHaveBeenCalledTimes(1));
    expect(updateFoodEntry).toHaveBeenCalledWith(10, 5, { date: '2026-10-16' });
  });

  describe('place', () => {
    const mealBlock: ChronicleBlock = {
      ...checkOutBlock,
      key: 'food-5',
      entityType: 'food',
      entityId: 5,
      lens: 'food',
      title: 'Kaiseki at Gion Karyo',
      stayRole: undefined,
      rating: 4,
      place: { id: 2, name: 'Gion Corner', city: 'Kyoto' },
      raw: { name: 'Gion Karyo', dish: 'Kaiseki', notes: null, cost: null, currency: null, start: null, locationId: 2 },
    };

    it('shows the place of the block as "name · city"', () => {
      renderInspector(mealBlock);
      expect(screen.getByText('Gion Corner · Kyoto')).toBeInTheDocument();
    });

    it('sends only the new place id when the place is changed', async () => {
      const user = userEvent.setup();
      renderInspector(mealBlock);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      await waitFor(() => expect(screen.getByLabelText('Place')).toHaveValue('Gion Corner · Kyoto'));
      await user.click(screen.getByLabelText('Place'));
      await user.click(await screen.findByRole('option', { name: /Nishiki Market/ }));
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(updateFoodEntry).toHaveBeenCalledTimes(1));
      expect(updateFoodEntry).toHaveBeenCalledWith(10, 5, { locationId: 7 });
    });

    it('sends null to clear the place', async () => {
      const user = userEvent.setup();
      renderInspector(mealBlock);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      await user.click(await screen.findByRole('button', { name: 'Clear place' }));
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(updateFoodEntry).toHaveBeenCalledTimes(1));
      expect(updateFoodEntry).toHaveBeenCalledWith(10, 5, { locationId: null });
    });

    it('sends nothing when the place is left alone', async () => {
      const user = userEvent.setup();
      renderInspector(mealBlock);
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull());
      expect(updateFoodEntry).not.toHaveBeenCalled();
    });
  });
});

describe('ChronicleInspector core fields', () => {
  const base: ChronicleBlock = {
    key: 'x',
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: 'Tea ceremony',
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
  };
  const rawBase = { name: 'Tea ceremony', notes: null, cost: null, currency: null };

  beforeEach(() => {
    updateActivity.mockClear();
    updateTransportation.mockClear();
    updateCustomItem.mockClear();
    deleteCustomItem.mockClear();
    updateExpense.mockClear();
    updateFoodEntry.mockClear();
    updateLodging.mockClear();
  });

  const edit = async (block: ChronicleBlock) => {
    const user = userEvent.setup();
    renderInspector(block);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    return user;
  };
  const save = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole('button', { name: 'Save' }));

  const activityBlock: ChronicleBlock = {
    ...base,
    key: 'activity-1',
    raw: {
      ...rawBase,
      start: '2026-10-14T05:00:00.000Z',
      timezone: 'Asia/Tokyo',
      endTime: '2026-10-14T06:00:00.000Z',
      category: 'Culture',
      description: 'Matcha and sweets',
      bookingUrl: 'https://example.com/tea',
      bookingReference: 'REF-1',
    },
  };

  it('shows an activity with its end time, category, description, link and reference', async () => {
    await edit(activityBlock);
    expect(screen.getByLabelText('End time')).toHaveValue('2026-10-14T15:00');
    expect(screen.getByLabelText('Description')).toHaveValue('Matcha and sweets');
    expect(screen.getByLabelText('Booking link')).toHaveValue('https://example.com/tea');
    expect(screen.getByLabelText('Confirmation number')).toHaveValue('REF-1');
    // The stored category stays selectable before the user list has loaded.
    expect(await screen.findByLabelText('Category')).toHaveValue('Culture');
  });

  it('sends only the end time when it is the only change', async () => {
    const user = await edit(activityBlock);
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '2026-10-14T16:30' } });
    await save(user);
    await waitFor(() => expect(updateActivity).toHaveBeenCalledTimes(1));
    expect(updateActivity).toHaveBeenCalledWith(1, { endTime: '2026-10-14T07:30:00.000Z' });
  });

  it('sends the description, booking link and reference when they change', async () => {
    const user = await edit(activityBlock);
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Seasonal sweets' } });
    fireEvent.change(screen.getByLabelText('Booking link'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Confirmation number'), { target: { value: 'REF-2' } });
    await save(user);
    await waitFor(() => expect(updateActivity).toHaveBeenCalledTimes(1));
    expect(updateActivity).toHaveBeenCalledWith(1, {
      description: 'Seasonal sweets',
      bookingUrl: null,
      bookingReference: 'REF-2',
    });
  });

  it('refuses an end time that is not after the start', async () => {
    const user = await edit(activityBlock);
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '2026-10-14T13:00' } });
    await save(user);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(updateActivity).not.toHaveBeenCalled();
  });

  it('keeps the wall clock and moves the instants when the time zone changes', async () => {
    const user = await edit(activityBlock);
    fireEvent.change(screen.getByLabelText('Time zone'), { target: { value: 'Europe/London' } });
    await save(user);
    await waitFor(() => expect(updateActivity).toHaveBeenCalledTimes(1));
    // 14:00 and 15:00 as written, now read in London (UTC+1 in October before the 25th).
    expect(updateActivity).toHaveBeenCalledWith(1, {
      startTime: '2026-10-14T13:00:00.000Z',
      allDay: false,
      endTime: '2026-10-14T14:00:00.000Z',
      timezone: 'Europe/London',
    });
  });

  const transportBlock: ChronicleBlock = {
    ...base,
    key: 'transportation-4',
    entityType: 'transportation',
    entityId: 4,
    lens: 'logistics',
    title: 'Tokyo → Kyoto',
    raw: {
      ...rawBase,
      name: '',
      start: '2026-10-14T05:00:00.000Z',
      timezone: 'Asia/Tokyo',
      endTimezone: null,
      transportType: 'train',
      fromName: 'Tokyo',
      toName: 'Kyoto',
      arrivalTime: '2026-10-14T07:15:00.000Z',
      carrier: 'JR',
      vehicleNumber: 'Nozomi 24',
      confirmationNumber: 'JR-123',
    },
  };

  it('edits transport type, names, carrier, number, confirmation and arrival, changed fields only', async () => {
    const user = await edit(transportBlock);
    expect(screen.getByLabelText('Type')).toHaveValue('train');
    expect(screen.getByLabelText('Arrival time')).toHaveValue('2026-10-14T16:15');
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'bus' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: 'Shinagawa' } });
    fireEvent.change(screen.getByLabelText('Carrier'), { target: { value: 'JR East' } });
    fireEvent.change(screen.getByLabelText('Flight or vehicle number'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Confirmation number'), { target: { value: 'JR-999' } });
    fireEvent.change(screen.getByLabelText('Arrival time'), { target: { value: '2026-10-14T17:00' } });
    await save(user);
    await waitFor(() => expect(updateTransportation).toHaveBeenCalledTimes(1));
    expect(updateTransportation).toHaveBeenCalledWith(4, {
      type: 'bus',
      fromLocationName: 'Shinagawa',
      carrier: 'JR East',
      vehicleNumber: null,
      confirmationNumber: 'JR-999',
      arrivalTime: '2026-10-14T08:00:00.000Z',
    });
  });

  it('refuses an arrival before the departure, next to the field', async () => {
    const user = await edit(transportBlock);
    // Departure is 14:00 in Tokyo on the 14th.
    fireEvent.change(screen.getByLabelText('Arrival time'), { target: { value: '2026-10-14T13:00' } });
    await save(user);
    const message = await screen.findByText("The arrival can't be before the departure.");
    expect(screen.getByLabelText('Arrival time')).toHaveAttribute('aria-describedby', message.id);
    expect(updateTransportation).not.toHaveBeenCalled();
  });

  it('saves an arrival time zone of its own and rereads the arrival in it', async () => {
    const user = await edit(transportBlock);
    expect(screen.getByLabelText('Arrival time zone')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Arrival time zone'), { target: { value: 'Europe/London' } });
    await save(user);
    await waitFor(() => expect(updateTransportation).toHaveBeenCalledTimes(1));
    // 16:15 on the 14th, now read in London (UTC+1 in October).
    expect(updateTransportation).toHaveBeenCalledWith(4, {
      endTimezone: 'Europe/London',
      arrivalTime: '2026-10-14T15:15:00.000Z',
    });
  });

  it('edits a stay type, confirmation number and booking link', async () => {
    const user = await edit({
      ...checkOutBlock,
      raw: {
        ...checkOutBlock.raw!,
        timezone: 'UTC',
        stayType: 'hotel',
        confirmationNumber: null,
        bookingUrl: null,
        checkIn: '2026-10-14T15:00:00.000Z',
        checkOut: '2026-10-17T11:00:00.000Z',
      },
    });
    fireEvent.change(screen.getByLabelText('Stay type'), { target: { value: 'resort' } });
    fireEvent.change(screen.getByLabelText('Confirmation number'), { target: { value: 'ALF-9' } });
    fireEvent.change(screen.getByLabelText('Booking link'), { target: { value: 'https://example.com/alfama' } });
    await save(user);
    await waitFor(() => expect(updateLodging).toHaveBeenCalledTimes(1));
    expect(updateLodging).toHaveBeenCalledWith(3, {
      type: 'resort',
      confirmationNumber: 'ALF-9',
      bookingUrl: 'https://example.com/alfama',
    });
  });

  it('moves both stay instants together when the time zone changes', async () => {
    const user = await edit({
      ...checkOutBlock,
      raw: {
        ...checkOutBlock.raw!,
        timezone: 'UTC',
        checkIn: '2026-10-14T15:00:00.000Z',
        checkOut: '2026-10-17T11:00:00.000Z',
      },
    });
    fireEvent.change(screen.getByLabelText('Time zone'), { target: { value: 'Asia/Tokyo' } });
    await save(user);
    await waitFor(() => expect(updateLodging).toHaveBeenCalledTimes(1));
    expect(updateLodging).toHaveBeenCalledWith(3, {
      checkInDate: '2026-10-14T06:00:00.000Z',
      checkOutDate: '2026-10-17T02:00:00.000Z',
      timezone: 'Asia/Tokyo',
    });
  });

  it('toggles order again on a meal and sends only that', async () => {
    const user = await edit({
      ...checkOutBlock,
      key: 'food-5',
      entityType: 'food',
      entityId: 5,
      lens: 'food',
      stayRole: undefined,
      rating: 4,
      raw: { name: 'Gion Karyo', dish: 'Kaiseki', notes: null, cost: null, currency: null, start: null, orderAgain: false },
    });
    await user.click(screen.getByLabelText('Would order again'));
    await save(user);
    await waitFor(() => expect(updateFoodEntry).toHaveBeenCalledTimes(1));
    expect(updateFoodEntry).toHaveBeenCalledWith(10, 5, { orderAgain: true });
  });

  it('changes an expense category and sends only the category', async () => {
    const user = await edit({
      ...base,
      key: 'expense-9',
      entityType: 'expense',
      entityId: 9,
      time: null,
      allDay: true,
      cost: 12,
      currency: 'USD',
      raw: { name: 'Tea', notes: null, cost: 12, currency: 'USD', start: null, dateOnly: '2026-10-14', category: 'food' },
    });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'shopping' } });
    await save(user);
    await waitFor(() => expect(updateExpense).toHaveBeenCalledTimes(1));
    expect(updateExpense).toHaveBeenCalledWith(10, 9, { category: 'shopping' });
  });

  const customBlock: ChronicleBlock = {
    ...base,
    key: 'custom-8',
    entityType: 'custom',
    entityId: 8,
    cost: 40,
    currency: 'JPY',
    raw: {
      ...rawBase,
      cost: 40,
      currency: 'JPY',
      start: '2026-10-14T05:00:00.000Z',
      timezone: 'Asia/Tokyo',
      endTime: null,
      bookingUrl: null,
      confirmationNumber: null,
      customTypeId: 2,
    },
  };

  it('edits a custom item: type, link, confirmation and end time', async () => {
    const user = await edit(customBlock);
    expect(await screen.findByLabelText('Item type')).toHaveValue('2');
    fireEvent.change(screen.getByLabelText('Item type'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Link'), { target: { value: 'https://example.com/spa' } });
    fireEvent.change(screen.getByLabelText('Confirmation number'), { target: { value: 'SPA-1' } });
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '2026-10-14T16:00' } });
    await save(user);
    await waitFor(() => expect(updateCustomItem).toHaveBeenCalledTimes(1));
    expect(updateCustomItem).toHaveBeenCalledWith(8, {
      endTime: '2026-10-14T07:00:00.000Z',
      typeId: 3,
      url: 'https://example.com/spa',
      confirmationNumber: 'SPA-1',
    });
  });

  it('deletes a custom item through its own service', async () => {
    const user = await edit(customBlock);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Delete custom item?')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Delete custom item' }));
    await waitFor(() => expect(deleteCustomItem).toHaveBeenCalledWith(8));
  });

  it('opens an unscheduled item with no day, and schedules it as all-day when only a day is picked', async () => {
    const user = await edit({
      ...activityBlock,
      key: 'activity-1',
      unscheduled: true,
      time: null,
      allDay: true,
      raw: { ...rawBase, start: null, timezone: null, endTime: null },
    });
    expect(screen.getByLabelText('Day')).toHaveValue('');
    expect(screen.getByText(/No day yet/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-10-15' } });
    await save(user);
    await waitFor(() => expect(updateActivity).toHaveBeenCalledTimes(1));
    // Midnight in Tokyo on the 15th.
    expect(updateActivity).toHaveBeenCalledWith(1, {
      startTime: '2026-10-14T15:00:00.000Z',
      allDay: true,
    });
  });

  it('saves an unscheduled item untouched without sending anything', async () => {
    const user = await edit({
      ...activityBlock,
      unscheduled: true,
      time: null,
      allDay: true,
      raw: { ...rawBase, start: null, timezone: null, endTime: null },
    });
    await save(user);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull());
    expect(updateActivity).not.toHaveBeenCalled();
  });

  describe('move to no day', () => {
    const clear = async (user: ReturnType<typeof userEvent.setup>) =>
      user.click(screen.getByRole('button', { name: 'Move to no day' }));

    it('clears an activity start and end, and leaves everything else alone', async () => {
      const user = await edit(activityBlock);
      await clear(user);
      expect(screen.queryByLabelText('Day')).toBeNull();
      await save(user);
      await waitFor(() => expect(updateActivity).toHaveBeenCalledTimes(1));
      expect(updateActivity).toHaveBeenCalledWith(1, { startTime: null, allDay: false, endTime: null });
    });

    it('sends no end time when the activity had none', async () => {
      const user = await edit({ ...activityBlock, raw: { ...activityBlock.raw!, endTime: null } });
      await clear(user);
      await save(user);
      await waitFor(() => expect(updateActivity).toHaveBeenCalledTimes(1));
      expect(updateActivity).toHaveBeenCalledWith(1, { startTime: null, allDay: false });
    });

    it('clears a custom item the same way', async () => {
      const user = await edit({
        ...base,
        key: 'custom-8',
        entityType: 'custom',
        entityId: 8,
        raw: { ...rawBase, start: '2026-10-14T05:00:00.000Z', endTime: '2026-10-14T06:00:00.000Z' },
      });
      await clear(user);
      await save(user);
      await waitFor(() => expect(updateCustomItem).toHaveBeenCalledTimes(1));
      expect(updateCustomItem).toHaveBeenCalledWith(8, { startTime: null, allDay: false, endTime: null });
    });

    it('clears a transport departure and arrival', async () => {
      const user = await edit({
        ...base,
        key: 'transportation-5',
        entityType: 'transportation',
        entityId: 5,
        raw: {
          ...rawBase,
          start: '2026-10-14T05:00:00.000Z',
          arrivalTime: '2026-10-14T07:00:00.000Z',
          transportType: 'train',
        },
      });
      await clear(user);
      expect(screen.queryByLabelText('Arrival time')).toBeNull();
      await save(user);
      await waitFor(() => expect(updateTransportation).toHaveBeenCalledTimes(1));
      expect(updateTransportation).toHaveBeenCalledWith(5, { departureTime: null, arrivalTime: null });
    });

    it('can be taken back before saving', async () => {
      const user = await edit(activityBlock);
      await clear(user);
      await user.click(screen.getByRole('button', { name: 'Keep on its day' }));
      expect(screen.getByLabelText('Day')).toBeInTheDocument();
      await save(user);
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).toBeNull());
      expect(updateActivity).not.toHaveBeenCalled();
    });

    it('is not offered for a stay', async () => {
      await edit(checkOutBlock);
      expect(screen.queryByRole('button', { name: 'Move to no day' })).toBeNull();
    });

    it('is not offered on an item with no day yet', async () => {
      await edit({
        ...activityBlock,
        unscheduled: true,
        time: null,
        raw: { ...rawBase, start: null, timezone: null, endTime: null },
      });
      expect(screen.queryByRole('button', { name: 'Move to no day' })).toBeNull();
    });
  });

  describe('booking extras', () => {
    it('picks a loyalty program on a transport and sends only that', async () => {
      const user = await edit({
        ...base,
        key: 'transportation-5',
        entityType: 'transportation',
        entityId: 5,
        raw: { ...rawBase, start: '2026-10-14T05:00:00.000Z', transportType: 'flight' },
      });
      await user.selectOptions(await screen.findByLabelText('Loyalty program'), '9');
      await save(user);
      await waitFor(() => expect(updateTransportation).toHaveBeenCalledTimes(1));
      expect(updateTransportation).toHaveBeenCalledWith(5, { loyaltyProgramId: 9 });
    });

    it('clears the loyalty program of a stay with null', async () => {
      const user = await edit({
        ...checkOutBlock,
        raw: { ...checkOutBlock.raw!, loyaltyProgramId: 9 },
      });
      const select = await screen.findByLabelText('Loyalty program');
      await waitFor(() => expect(select).toHaveValue('9'));
      await user.selectOptions(select, '');
      await save(user);
      await waitFor(() => expect(updateLodging).toHaveBeenCalledTimes(1));
      expect(updateLodging).toHaveBeenCalledWith(3, { loyaltyProgramId: null });
    });

    it('sets dietary tags on an activity and sends only the tags', async () => {
      const user = await edit(activityBlock);
      await user.click(screen.getByRole('checkbox', { name: /vegetarian/i }));
      await save(user);
      await waitFor(() => expect(updateActivity).toHaveBeenCalledTimes(1));
      expect(updateActivity).toHaveBeenCalledWith(1, { dietaryTags: ['vegetarian'] });
    });

    it('moves an activity under another, never offering itself or a sub-activity', async () => {
      const user = await edit(activityBlock);
      const select = await screen.findByLabelText('Parent activity');
      await waitFor(() => expect(screen.getByRole('option', { name: 'Day trip' })).toBeInTheDocument());
      const names = Array.from((select as HTMLSelectElement).options).map((o) => o.text);
      expect(names).toEqual(['No parent (top level)', 'Day trip', 'Kyoto walk']);
      await user.selectOptions(select, '2');
      await save(user);
      await waitFor(() => expect(updateActivity).toHaveBeenCalledTimes(1));
      expect(updateActivity).toHaveBeenCalledWith(1, { parentId: 2 });
    });

    it('locks the parent of an activity that has sub-activities', async () => {
      await edit({ ...activityBlock, entityId: 2, key: 'activity-2' });
      const select = await screen.findByLabelText('Parent activity');
      await waitFor(() => expect(select).toBeDisabled());
    });
  });
});

describe('ChronicleInspector unsaved edits and details', () => {
  const activity = (key: string, name: string): ChronicleBlock => ({
    key,
    number: 1,
    entityType: 'activity',
    entityId: Number(key.split('-')[1]),
    lens: 'activity',
    title: name,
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
    raw: { name, notes: null, cost: null, currency: null, start: '2026-10-14T05:00:00.000Z' },
  });
  const first = activity('activity-1', 'Tea ceremony');
  const second = activity('activity-2', 'Kyoto walk');

  const mount = (
    block: ChronicleBlock | null,
    extra: Partial<React.ComponentProps<typeof ChronicleInspector>> = {}
  ) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tree = (current: ChronicleBlock | null) => (
      <QueryClientProvider client={client}>
        <ChronicleInspector
          tripId={10}
          block={current}
          dayKey="2026-10-14"
          defaultCurrency="USD"
          {...extra}
        />
      </QueryClientProvider>
    );
    const view = render(tree(block));
    return { ...view, show: (next: ChronicleBlock | null) => view.rerender(tree(next)) };
  };

  const startEditing = async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const title = screen.getByLabelText(/Title/);
    await user.clear(title);
    await user.type(title, 'Tea ceremony at dawn');
    return user;
  };

  it('switches straight away when nothing was edited', async () => {
    const { show } = mount(first);
    show(second);
    expect(await screen.findByText('Kyoto walk')).toBeInTheDocument();
    expect(screen.queryByText('Discard unsaved changes?')).toBeNull();
  });

  it('keeps the edited item and asks before switching to another block', async () => {
    const onDirtyChange = vi.fn();
    const { show } = mount(first, { onDirtyChange });
    await startEditing();
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));

    show(second);
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    expect(screen.getByLabelText(/Title/)).toHaveValue('Tea ceremony at dawn');
  });

  it('stays on the edited item when the user chooses Keep editing', async () => {
    const onRevertSelection = vi.fn();
    const { show } = mount(first, { onRevertSelection });
    const user = await startEditing();
    show(second);
    await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(onRevertSelection).toHaveBeenCalledWith('activity-1'));
    expect(screen.getByLabelText(/Title/)).toHaveValue('Tea ceremony at dawn');
    expect(screen.queryByText('Discard unsaved changes?')).toBeNull();
  });

  it('shows the new block with a clean form after Discard changes', async () => {
    const onDirtyChange = vi.fn();
    const { show } = mount(first, { onDirtyChange });
    const user = await startEditing();
    show(second);
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByText('Kyoto walk')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Title/)).toBeNull();
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
  });

  it('also asks when the selection is cleared', async () => {
    const { show } = mount(first);
    await startEditing();
    show(null);
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    expect(screen.getByLabelText(/Title/)).toHaveValue('Tea ceremony at dawn');
  });

  it('saves with Enter and shows a missing title next to the field', async () => {
    const user = userEvent.setup();
    mount(first);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const title = screen.getByLabelText(/Title/);
    await user.clear(title);
    await user.type(title, '{Enter}');
    const message = await screen.findByText('Add a title before saving.');
    expect(title).toHaveAttribute('aria-invalid', 'true');
    expect(title).toHaveAttribute('aria-describedby', message.id);
    expect(updateActivity).not.toHaveBeenCalled();
  });

  it('names the thing in the delete dialog', async () => {
    const user = userEvent.setup();
    mount({ ...first, entityType: 'journal' });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Delete journal entry?')).toBeInTheDocument();
    expect(screen.getByText(/"Tea ceremony" is removed from this trip/)).toBeInTheDocument();
  });

  it('formats the cost as money and renders notes as Markdown', () => {
    mount({
      ...first,
      notes: 'Bring **cash**',
      raw: { ...first.raw!, cost: 1234.5, currency: 'USD' },
    });
    expect(screen.getByText('$1,234.50')).toBeInTheDocument();
    expect(screen.getByText('cash').tagName).toBe('STRONG');
  });

  it('rates a meal with stars', async () => {
    const user = userEvent.setup();
    mount({
      ...first,
      key: 'food-5',
      entityType: 'food',
      rating: 4,
      raw: { name: 'Ramen shop', notes: null, cost: null, currency: null, dish: 'Tonkotsu', start: null },
    });
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('radio', { name: '4 stars' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: '2 stars' }));
    expect(screen.getByRole('radio', { name: '2 stars' })).toBeChecked();
  });
});

describe('ChronicleInspector accessibility', () => {
  const block: ChronicleBlock = {
    key: 'activity-1',
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: 'Tea ceremony',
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
    raw: { name: 'Tea ceremony', notes: null, cost: null, currency: null, start: '2026-10-14T05:00:00.000Z' },
  };

  const mount = (headingLevel?: 2 | 3 | 4) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <ChronicleInspector
          tripId={10}
          block={block}
          dayKey="2026-10-14"
          defaultCurrency="USD"
          headingLevel={headingLevel}
        />
      </QueryClientProvider>
    );
  };

  it('puts the Details heading at level 2 by default, with the title one level down', () => {
    mount();
    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Tea ceremony' })).toBeInTheDocument();
  });

  it('follows the level the page gives it when it sits under a row', () => {
    mount(4);
    expect(screen.getByRole('heading', { level: 4 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 5, name: 'Tea ceremony' })).toBeInTheDocument();
  });

  it('moves focus into the form on Edit, and back to Edit on Cancel', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Title')).toHaveFocus();
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-required', 'true');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Edit' })).toHaveFocus();
  });

  it('marks an empty title invalid and describes it by its message', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.clear(screen.getByLabelText('Title'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const title = screen.getByLabelText('Title');
    await waitFor(() => expect(title).toHaveAttribute('aria-invalid', 'true'));
    const message = document.getElementById(title.getAttribute('aria-describedby') as string);
    expect(message).toHaveAttribute('role', 'alert');
    await waitFor(() => expect(title).toHaveFocus());
  });
});
