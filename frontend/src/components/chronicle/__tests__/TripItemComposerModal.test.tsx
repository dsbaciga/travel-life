import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '../../../store/authStore';
import TripItemComposerModal from '../TripItemComposerModal';

const mocks = vi.hoisted(() => ({
  createActivity: vi.fn(),
  createLodging: vi.fn(),
  createEntry: vi.fn(),
  createExpense: vi.fn(),
  createCustomItem: vi.fn(),
  createTransportation: vi.fn(),
  createJournal: vi.fn(),
}));

vi.mock('../../../services/location.service', () => ({
  default: {
    getLocationsByTrip: vi.fn().mockResolvedValue([
      { id: 2, name: 'Colosseum', city: 'Rome', address: null },
      { id: 3, name: 'Trattoria Da Enzo', city: 'Rome', address: null },
    ]),
  },
}));
vi.mock('../../../services/activity.service', () => ({
  default: { createActivity: mocks.createActivity },
}));
vi.mock('../../../services/lodging.service', () => ({
  default: { createLodging: mocks.createLodging },
}));
vi.mock('../../../services/transportation.service', () => ({
  default: { createTransportation: mocks.createTransportation },
}));
vi.mock('../../../services/customItem.service', () => ({
  default: {
    createCustomItem: mocks.createCustomItem,
    getTypes: vi.fn().mockResolvedValue([
      { id: 2, name: 'Experience' },
      { id: 3, name: 'Wellness' },
    ]),
  },
}));
vi.mock('../../../services/foodLog.service', () => ({
  foodLogService: { createEntry: mocks.createEntry },
}));
vi.mock('../../../services/expense.service', () => ({
  expenseService: { createExpense: mocks.createExpense },
}));
vi.mock('../../../services/journalEntry.service', () => ({
  default: { createJournalEntry: mocks.createJournal },
}));
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

import toast from 'react-hot-toast';

function renderComposer(props: Partial<React.ComponentProps<typeof TripItemComposerModal>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TripItemComposerModal
        isOpen
        onClose={vi.fn()}
        tripId={7}
        tripTimezone="Europe/Rome"
        dayKey="2026-12-20"
        defaultCurrency="EUR"
        {...props}
      />
    </QueryClientProvider>
  );
}

describe('TripItemComposerModal with costs hidden', () => {
  it('offers no expense type or cost, even when opened as an expense', () => {
    useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null, showBudget: false } });
    try {
      renderComposer({ initialType: 'expense', initialCost: 24 });
      expect(screen.queryByRole('button', { name: 'Expense' })).not.toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'Item type' })).toHaveClass('sm:grid-cols-6');
      expect(screen.getByRole('button', { name: 'Activity' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.queryByLabelText('Cost')).not.toBeInTheDocument();
    } finally {
      useAuthStore.setState({ user: null });
    }
  });
});

describe('TripItemComposerModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createActivity.mockResolvedValue({});
    mocks.createLodging.mockResolvedValue({});
    mocks.createEntry.mockResolvedValue({});
    mocks.createExpense.mockResolvedValue({});
    mocks.createCustomItem.mockResolvedValue({});
    mocks.createTransportation.mockResolvedValue({});
    mocks.createJournal.mockResolvedValue({});
  });

  it('sends a check-out after check-in when adding a stay', async () => {
    renderComposer({ initialType: 'lodging' });
    await userEvent.type(screen.getByLabelText(/Property name/), 'Hotel Roma');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mocks.createLodging).toHaveBeenCalledTimes(1));
    const input = mocks.createLodging.mock.calls[0][0];
    expect(input.checkOutDate).toBeTruthy();
    expect(new Date(input.checkOutDate).getTime()).toBeGreaterThan(
      new Date(input.checkInDate).getTime()
    );
  });

  it('creates one item when Save is clicked twice quickly', async () => {
    let resolve: (v: unknown) => void = () => {};
    mocks.createActivity.mockReturnValue(new Promise((r) => (resolve = r)));
    renderComposer();
    await userEvent.type(screen.getByLabelText(/Title/), 'Colosseum');
    const save = screen.getByRole('button', { name: 'Save' });
    await userEvent.dblClick(save);
    resolve({});
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalled());
    expect(mocks.createActivity).toHaveBeenCalledTimes(1);
  });

  it('saves a meal on the selected day and says so', async () => {
    renderComposer({ initialType: 'food' });
    expect(screen.getByLabelText('Day')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Restaurant or cafe/), 'Trattoria');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mocks.createEntry).toHaveBeenCalledTimes(1));
    expect(mocks.createEntry.mock.calls[0][1]).toMatchObject({ date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/^Meal logged on /));
  });

  it('files the cost under the chosen currency', async () => {
    renderComposer({ initialType: 'expense' });
    await userEvent.type(screen.getByLabelText(/Expense description/), 'Gelato');
    await userEvent.type(screen.getByLabelText('Cost'), '4.5');
    await userEvent.selectOptions(screen.getByLabelText('Currency'), 'JPY');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mocks.createExpense).toHaveBeenCalledTimes(1));
    expect(mocks.createExpense.mock.calls[0][1]).toMatchObject({ amount: 4.5, currency: 'JPY' });
  });

  it('sends the picked place with a new activity', async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Evening walk');
    await user.click(screen.getByLabelText('Place (optional)'));
    await user.click(await screen.findByRole('option', { name: /Colosseum/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0]).toMatchObject({ name: 'Evening walk', locationId: 2 });
  });

  it('names a blank title after the picked place and sends it with a meal', async () => {
    const user = userEvent.setup();
    renderComposer({ initialType: 'food' });
    await user.click(screen.getByLabelText('Place (optional)'));
    await user.click(await screen.findByRole('option', { name: /Trattoria Da Enzo/ }));
    expect(screen.getByLabelText(/Restaurant or cafe/)).toHaveValue('Trattoria Da Enzo');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mocks.createEntry).toHaveBeenCalledTimes(1));
    expect(mocks.createEntry.mock.calls[0][1]).toMatchObject({ locationId: 3 });
  });

  it('sends no place when none is picked, and offers none for an expense', async () => {
    const user = userEvent.setup();
    const { unmount } = renderComposer();
    await user.type(screen.getByLabelText(/Title/), 'Walk');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
    expect(mocks.createActivity.mock.calls[0][0].locationId).toBeNull();
    unmount();

    renderComposer({ initialType: 'expense' });
    expect(screen.queryByLabelText(/^Place/)).toBeNull();
  });

  it('defaults the currency to the caller-supplied one', () => {
    renderComposer({ initialType: 'expense' });
    expect((screen.getByLabelText('Currency') as HTMLSelectElement).value).toBe('EUR');
  });
  describe('custom items', () => {
    it('adds a timed custom item with its type, end time, link, confirmation and cost', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'custom' });
      await user.type(screen.getByLabelText(/Title/), 'Tea ceremony');
      await user.selectOptions(await screen.findByLabelText('Custom item type'), '2');
      fireEvent.change(screen.getByLabelText('Time'), { target: { value: '15:00' } });
      fireEvent.change(screen.getByLabelText('End time'), { target: { value: '16:30' } });
      await user.type(screen.getByLabelText('Confirmation number'), 'TEA-1');
      await user.type(screen.getByLabelText('Link'), 'https://example.com/tea');
      await user.type(screen.getByLabelText('Cost'), '40');
      await user.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(mocks.createCustomItem).toHaveBeenCalledTimes(1));
      expect(mocks.createCustomItem.mock.calls[0][0]).toMatchObject({
        tripId: 7,
        typeId: 2,
        name: 'Tea ceremony',
        allDay: false,
        timezone: 'Europe/Rome',
        // 15:00 and 16:30 in Rome on 2026-12-20 (UTC+1).
        startTime: '2026-12-20T14:00:00.000Z',
        endTime: '2026-12-20T15:30:00.000Z',
        confirmationNumber: 'TEA-1',
        url: 'https://example.com/tea',
        cost: 40,
        currency: 'EUR',
      });
    });

    it('adds an all-day custom item at the start of the day with no end', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'custom' });
      await user.type(screen.getByLabelText(/Title/), 'Rest day');
      await user.click(screen.getByLabelText('All day'));
      await user.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(mocks.createCustomItem).toHaveBeenCalledTimes(1));
      const input = mocks.createCustomItem.mock.calls[0][0];
      expect(input).toMatchObject({ allDay: true, startTime: '2026-12-19T23:00:00.000Z' });
      expect(input.endTime).toBeUndefined();
    });

    it('refuses an end time that is not after the start', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'custom' });
      await user.type(screen.getByLabelText(/Title/), 'Tea ceremony');
      fireEvent.change(screen.getByLabelText('End time'), { target: { value: '09:00' } });
      await user.click(screen.getByRole('button', { name: 'Save' }));
      // Shown next to the field, not as a toast.
      const message = await screen.findByText('The end time has to be after the start.');
      expect(screen.getByLabelText('End time')).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByLabelText('End time')).toHaveAttribute('aria-describedby', message.id);
      expect(toast.error).not.toHaveBeenCalled();
      expect(mocks.createCustomItem).not.toHaveBeenCalled();
    });
  });

  describe('no day yet', () => {
    it.each([
      ['activity', /Title/, 'createActivity', ['startTime', 'timezone']],
      ['transportation', /From \(origin/, 'createTransportation', ['departureTime', 'startTimezone']],
      ['custom', /Title/, 'createCustomItem', ['startTime', 'endTime', 'timezone']],
    ] as const)('saves %s with no day or time', async (type, label, mockName, absent) => {
      const user = userEvent.setup();
      renderComposer({ initialType: type });
      await user.type(screen.getByLabelText(label), 'Something');
      await user.click(screen.getByLabelText(/No day yet/));
      expect(screen.queryByLabelText(/^Day$|Check-in day/)).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(mocks[mockName]).toHaveBeenCalledTimes(1));
      const input = mocks[mockName].mock.calls[0][0];
      for (const key of absent) expect(input).not.toHaveProperty(key);
      expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/no day yet/i));
    });

    it.each([
      ['activity', /Title/, 'createActivity'],
      ['transportation', /From \(origin/, 'createTransportation'],
      ['custom', /Title/, 'createCustomItem'],
    ] as const)('starts with it chosen when opened from the tray (%s)', async (type, label, mockName) => {
      const user = userEvent.setup();
      renderComposer({ initialType: type, initialNoDay: true });
      expect(screen.getByLabelText(/No day yet/)).toBeChecked();
      expect(screen.queryByLabelText(/^Day$|Departure day/)).toBeNull();
      await user.type(screen.getByLabelText(label), 'Something');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks[mockName]).toHaveBeenCalledTimes(1));
      const input = mocks[mockName].mock.calls[0][0];
      expect(input).not.toHaveProperty('startTime');
      expect(input).not.toHaveProperty('departureTime');
    });

    it('keeps the choice when switching to another type that can have no day, and drops it for a stay', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'activity', initialNoDay: true });
      await user.click(screen.getByRole('button', { name: 'Meal' }));
      expect(screen.getByLabelText(/No day yet/)).toBeChecked();
      await user.click(screen.getByRole('button', { name: 'Stay' }));
      expect(screen.queryByLabelText(/No day yet/)).toBeNull();
      expect(screen.getByLabelText('Check-in day')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Activity' }));
      expect(screen.getByLabelText(/No day yet/)).not.toBeChecked();
    });

    it('does not offer it for a stay, which always has a day', () => {
      renderComposer({ initialType: 'lodging' });
      expect(screen.queryByLabelText(/No day yet/)).toBeNull();
    });

    it('saves a meal with no date, keeping its rating', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'food' });
      await user.type(screen.getByLabelText(/Restaurant/), 'Ramen shop');
      await user.click(screen.getByLabelText(/No day yet/));
      expect(screen.queryByLabelText(/^Day$/)).toBeNull();
      expect(screen.getByRole('radio', { name: '5 stars' })).toBeChecked();
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks.createEntry).toHaveBeenCalledTimes(1));
      expect(mocks.createEntry.mock.calls[0][1]).not.toHaveProperty('date');
    });

    it('saves an expense with no date, keeping its category', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'expense' });
      await user.type(screen.getByLabelText(/Expense description/), 'Souvenirs');
      await user.click(screen.getByLabelText(/No day yet/));
      expect(screen.getByLabelText('Category')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks.createExpense).toHaveBeenCalledTimes(1));
      expect(mocks.createExpense.mock.calls[0][1]).not.toHaveProperty('date');
    });

    it('saves a journal entry for the whole trip with a null date', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'journal' });
      await user.type(screen.getByLabelText(/Title/), 'The whole trip');
      await user.click(screen.getByLabelText(/Whole trip, no specific day/));
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks.createJournal).toHaveBeenCalledTimes(1));
      expect(mocks.createJournal.mock.calls[0][0]).toMatchObject({ entryDate: null });
      expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/whole trip/i));
    });
  });

  describe('notes placeholder', () => {
    it.each([
      ['activity', 'Tips, what to bring, or who is coming'],
      ['transportation', 'Seat, platform, baggage, or how to get to the station'],
      ['lodging', 'Check-in instructions, door codes, or the host contact'],
      ['food', 'What stood out, who you were with, or what to order next time'],
      ['expense', 'What it was for, or who paid'],
      ['custom', 'Details, reminders, or what to bring'],
    ] as const)('fits a %s', (type, placeholder) => {
      renderComposer({ initialType: type });
      expect(screen.getByLabelText(/Notes/)).toHaveAttribute('placeholder', placeholder);
    });

    it('never calls a meal note a booking note', () => {
      renderComposer({ initialType: 'food' });
      expect(screen.getByLabelText(/Notes/)).not.toHaveAttribute('placeholder', expect.stringMatching(/booking/i));
    });
  });
  describe('clean defaults', () => {
    it('starts every open from empty values: nothing from a saved custom item carries over to a stay', async () => {
      const user = userEvent.setup();
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const ui = (isOpen: boolean) => (
        <QueryClientProvider client={client}>
          <TripItemComposerModal
            isOpen={isOpen}
            onClose={vi.fn()}
            tripId={7}
            tripTimezone="Europe/Rome"
            dayKey="2026-12-20"
            defaultCurrency="EUR"
            initialType="custom"
          />
        </QueryClientProvider>
      );
      const { rerender } = render(ui(true));
      await user.type(screen.getByLabelText(/Title/), 'Tea ceremony');
      await user.type(screen.getByLabelText('Cost'), '25');
      await user.type(screen.getByLabelText('Link'), 'https://example.com');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks.createCustomItem).toHaveBeenCalledTimes(1));

      rerender(ui(false));
      rerender(ui(true));
      expect(screen.getByLabelText('Cost')).toHaveValue(null);
      expect(screen.getByLabelText('Link')).toHaveValue('');
      await user.click(screen.getByRole('button', { name: /Stay/ }));
      expect(screen.getByLabelText('Cost')).toHaveValue(null);
      expect(screen.getByLabelText(/Property name/)).toHaveValue('');
    });

    it('clears the fields that belong to the previous type when the type changes, and keeps the shared ones', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'custom' });
      await user.type(screen.getByLabelText(/Title/), 'Spa');
      await user.type(screen.getByLabelText('Cost'), '25');
      await user.type(screen.getByLabelText('Link'), 'https://example.com');
      await user.click(screen.getByRole('button', { name: /Stay/ }));
      expect(screen.getByLabelText('Cost')).toHaveValue(null);
      expect(screen.getByLabelText(/Property name/)).toHaveValue('Spa');
      await user.click(screen.getByRole('button', { name: /^Custom/ }));
      expect(screen.getByLabelText('Link')).toHaveValue('');
    });

    it('keeps the shared fields after Save and add another, and empties the rest', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'custom' });
      await user.type(screen.getByLabelText(/Title/), 'Spa');
      await user.type(screen.getByLabelText('Cost'), '25');
      await user.click(screen.getByRole('button', { name: /Save & Add Another/ }));
      await waitFor(() => expect(mocks.createCustomItem).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.getByLabelText(/Title/)).toHaveValue(''));
      expect(screen.getByLabelText('Cost')).toHaveValue(null);
      expect(screen.getByLabelText('Day')).toHaveValue('2026-12-20');
    });
  });

  describe('option lists', () => {
    const optionTexts = (label: string) =>
      Array.from((screen.getByLabelText(label) as HTMLSelectElement).options).map((o) => o.text);

    it('offers every transport type under the label "Type"', () => {
      renderComposer({ initialType: 'transportation' });
      expect(optionTexts('Type')).toEqual([
        'Flight',
        'Train',
        'Bus',
        'Car',
        'Ferry',
        'Bicycle',
        'Walk',
        'Other',
      ]);
    });

    it('offers every stay type', () => {
      renderComposer({ initialType: 'lodging' });
      expect(optionTexts('Stay type')).toEqual(
        expect.arrayContaining(['Vacation rental', 'Motel', 'Bed and breakfast', 'Friends or family'])
      );
    });

    it('labels expense categories the way the budget does', () => {
      renderComposer({ initialType: 'expense' });
      expect(optionTexts('Category')).toContain('Food & Drink');
    });
  });

  describe('more details', () => {
    it('keeps the extra fields collapsed until asked for', () => {
      renderComposer({ initialType: 'activity' });
      expect(screen.queryByLabelText('Confirmation number')).toBeNull();
      expect(screen.queryByLabelText('Time zone')).toBeNull();
    });

    it('saves an activity with end time, time zone and booking reference', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'activity' });
      await user.type(screen.getByLabelText(/Title/), 'Tea ceremony');
      fireEvent.change(screen.getByLabelText('Time'), { target: { value: '15:00' } });
      await user.click(screen.getByRole('button', { name: /More details/ }));
      fireEvent.change(screen.getByLabelText('End time'), { target: { value: '16:30' } });
      await user.selectOptions(screen.getByLabelText('Time zone'), 'Asia/Tokyo');
      await user.type(screen.getByLabelText('Confirmation number'), 'REF-9');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks.createActivity).toHaveBeenCalledTimes(1));
      expect(mocks.createActivity.mock.calls[0][0]).toMatchObject({
        timezone: 'Asia/Tokyo',
        // 15:00 and 16:30 in Tokyo (UTC+9) on 2026-12-20.
        startTime: '2026-12-20T06:00:00.000Z',
        endTime: '2026-12-20T07:30:00.000Z',
        bookingReference: 'REF-9',
      });
    });

    it('sends the confirmation number of a transport', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'transportation' });
      await user.type(screen.getByLabelText(/From \(origin/), 'Tokyo Station');
      await user.click(screen.getByRole('button', { name: /More details/ }));
      await user.type(screen.getByLabelText('Confirmation number'), 'JR-1');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks.createTransportation).toHaveBeenCalledTimes(1));
      expect(mocks.createTransportation.mock.calls[0][0]).toMatchObject({ confirmationNumber: 'JR-1' });
    });
  });

  describe('validation and unsaved changes', () => {
    it('shows a missing title next to the field and does not save', async () => {
      const user = userEvent.setup();
      renderComposer();
      await user.click(screen.getByRole('button', { name: 'Save' }));
      const message = await screen.findByText('Add a title to save this.');
      expect(screen.getByLabelText(/Title/)).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByLabelText(/Title/)).toHaveAttribute('aria-describedby', message.id);
      expect(toast.error).not.toHaveBeenCalled();
      expect(mocks.createActivity).not.toHaveBeenCalled();
    });

    it('closes straight away when nothing was typed', async () => {
      const onClose = vi.fn();
      renderComposer({ onClose });
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('asks before closing with changes, and keeps them on "Keep editing"', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      renderComposer({ onClose });
      await user.type(screen.getByLabelText(/Title/), 'Colosseum');
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Keep editing' }));
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByLabelText(/Title/)).toHaveValue('Colosseum');
    });

    it('closes after "Discard changes"', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      renderComposer({ onClose });
      await user.type(screen.getByLabelText(/Title/), 'Colosseum');
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
  describe('transport arrival', () => {
    it('offers arrival only for transport', () => {
      renderComposer({ initialType: 'transportation' });
      expect(screen.getByLabelText('Arrival day')).toBeInTheDocument();
      expect(screen.getByLabelText(/Arrival time/)).toBeInTheDocument();
    });

    it('does not offer arrival for an activity', () => {
      renderComposer({ initialType: 'activity' });
      expect(screen.queryByLabelText('Arrival day')).toBeNull();
    });

    it('sends no arrival when none is entered', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'transportation' });
      await user.type(screen.getByLabelText(/From \(origin/), 'Roma Termini');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks.createTransportation).toHaveBeenCalledTimes(1));
      const input = mocks.createTransportation.mock.calls[0][0];
      expect(input.arrivalTime).toBeUndefined();
      expect(input.endTimezone).toBeUndefined();
    });

    it('sends the arrival in the trip zone on the departure day by default', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'transportation' });
      await user.type(screen.getByLabelText(/From \(origin/), 'Roma Termini');
      fireEvent.change(screen.getByLabelText('Departure time'), { target: { value: '09:00' } });
      fireEvent.change(screen.getByLabelText(/Arrival time/), { target: { value: '11:30' } });
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks.createTransportation).toHaveBeenCalledTimes(1));
      // Rome is UTC+1 in December.
      expect(mocks.createTransportation.mock.calls[0][0]).toMatchObject({
        departureTime: '2026-12-20T08:00:00.000Z',
        arrivalTime: '2026-12-20T10:30:00.000Z',
        startTimezone: 'Europe/Rome',
        endTimezone: 'Europe/Rome',
      });
    });

    it('reads the arrival in its own time zone and on its own day', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'transportation' });
      await user.type(screen.getByLabelText(/From \(origin/), 'Roma Fiumicino');
      fireEvent.change(screen.getByLabelText('Departure time'), { target: { value: '22:00' } });
      fireEvent.change(screen.getByLabelText('Arrival day'), { target: { value: '2026-12-21' } });
      fireEvent.change(screen.getByLabelText(/Arrival time/), { target: { value: '18:00' } });
      await user.click(screen.getByRole('button', { name: /More details/ }));
      await user.selectOptions(screen.getByLabelText('Arrival time zone'), 'Asia/Tokyo');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks.createTransportation).toHaveBeenCalledTimes(1));
      expect(mocks.createTransportation.mock.calls[0][0]).toMatchObject({
        departureTime: '2026-12-20T21:00:00.000Z',
        // 18:00 on the 21st in Tokyo (UTC+9).
        arrivalTime: '2026-12-21T09:00:00.000Z',
        startTimezone: 'Europe/Rome',
        endTimezone: 'Asia/Tokyo',
      });
    });

    it('refuses an arrival before the departure and says so next to the field', async () => {
      const user = userEvent.setup();
      renderComposer({ initialType: 'transportation' });
      await user.type(screen.getByLabelText(/From \(origin/), 'Roma Termini');
      fireEvent.change(screen.getByLabelText('Departure time'), { target: { value: '15:00' } });
      fireEvent.change(screen.getByLabelText(/Arrival time/), { target: { value: '14:00' } });
      await user.click(screen.getByRole('button', { name: 'Save' }));
      const message = await screen.findByText("The arrival can't be before the departure.");
      expect(screen.getByLabelText(/Arrival time/)).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByLabelText(/Arrival time/)).toHaveAttribute('aria-describedby', message.id);
      expect(mocks.createTransportation).not.toHaveBeenCalled();

      // Fixing it clears the message and saves.
      fireEvent.change(screen.getByLabelText(/Arrival time/), { target: { value: '16:00' } });
      expect(screen.queryByText("The arrival can't be before the departure.")).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(mocks.createTransportation).toHaveBeenCalledTimes(1));
    });

    it('counts an arrival edit as unsaved work', async () => {
      const onDirtyChange = vi.fn();
      renderComposer({ initialType: 'transportation', onDirtyChange });
      await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
      fireEvent.change(screen.getByLabelText(/Arrival time/), { target: { value: '11:00' } });
      await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
    });
  });
});
