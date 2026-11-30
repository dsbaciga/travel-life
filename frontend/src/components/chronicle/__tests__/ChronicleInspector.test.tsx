import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChronicleInspector from '../ChronicleInspector';
import type { ChronicleBlock } from '../../../utils/dayChronicle';

const updateLodging = vi.fn().mockResolvedValue({});
const updateFoodEntry = vi.fn().mockResolvedValue({});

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
vi.mock('../../../services/activity.service', () => ({ default: {} }));
vi.mock('../../../services/transportation.service', () => ({ default: {} }));
vi.mock('../../../services/expense.service', () => ({ expenseService: {} }));
vi.mock('../../../services/journalEntry.service', () => ({ default: {} }));
vi.mock('../../LinkPanel', () => ({ default: () => null }));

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
  legacyTab: 'lodging',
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
        onOpenLegacyTab={vi.fn()}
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
