import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TripItemComposerModal from '../TripItemComposerModal';

const mocks = vi.hoisted(() => ({
  createActivity: vi.fn(),
  createLodging: vi.fn(),
  createEntry: vi.fn(),
  createExpense: vi.fn(),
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
  default: { createTransportation: vi.fn() },
}));
vi.mock('../../../services/foodLog.service', () => ({
  foodLogService: { createEntry: mocks.createEntry },
}));
vi.mock('../../../services/expense.service', () => ({
  expenseService: { createExpense: mocks.createExpense },
}));
vi.mock('../../../services/journalEntry.service', () => ({
  default: { createJournalEntry: vi.fn() },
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

describe('TripItemComposerModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createActivity.mockResolvedValue({});
    mocks.createLodging.mockResolvedValue({});
    mocks.createEntry.mockResolvedValue({});
    mocks.createExpense.mockResolvedValue({});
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
});
