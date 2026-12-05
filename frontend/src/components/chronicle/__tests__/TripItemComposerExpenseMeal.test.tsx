/**
 * Add to day composer: expenses and meals
 *
 * Test cases:
 * - COMP-EXP-001: Paid by and the split are sent after the expense is created
 * - COMP-EXP-002: A bad split is refused before anything is created
 * - COMP-EXP-003: A receipt picked in the form is attached once the expense exists
 * - COMP-EXP-004: A receipt scan pre-fills the form, marks what it read and keeps the photo
 * - COMP-MEAL-001: The dining stop fills in the restaurant and place, and is saved with the meal
 * - COMP-MEAL-002: Would order again and photos are saved with the meal
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TripItemComposerModal from '../TripItemComposerModal';

const mocks = vi.hoisted(() => ({
  createExpense: vi.fn(),
  setExpenseSplit: vi.fn(),
  uploadReceipt: vi.fn(),
  createEntry: vi.fn(),
  attachPhotos: vi.fn(),
  uploadPhoto: vi.fn(),
  scanReceipt: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('../../../services/location.service', () => ({
  default: {
    getLocationsByTrip: vi.fn().mockResolvedValue([{ id: 2, name: 'Trattoria Da Enzo', city: 'Rome', address: null }]),
  },
}));
vi.mock('../../../services/activity.service', () => ({
  default: {
    createActivity: vi.fn(),
    getActivitiesByTrip: vi.fn().mockResolvedValue([{ id: 3, name: 'Trattoria Da Enzo', locationId: 2 }]),
  },
}));
vi.mock('../../../services/lodging.service', () => ({
  default: { createLodging: vi.fn(), getLodgingByTrip: () => Promise.resolve([]) },
}));
vi.mock('../../../services/transportation.service', () => ({
  default: { createTransportation: vi.fn(), getTransportationByTrip: () => Promise.resolve([]) },
}));
vi.mock('../../../services/customItem.service', () => ({
  default: { createCustomItem: vi.fn(), getTypes: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../../services/foodLog.service', () => {
  const service = {
    createEntry: (...args: unknown[]) => mocks.createEntry(...args),
    attachPhotos: (...args: unknown[]) => mocks.attachPhotos(...args),
    attachImmichAssets: vi.fn(),
    removePhoto: vi.fn(),
  };
  return { foodLogService: service, default: service };
});
vi.mock('../../../services/expense.service', () => {
  const service = {
    createExpense: (...args: unknown[]) => mocks.createExpense(...args),
    setExpenseSplit: (...args: unknown[]) => mocks.setExpenseSplit(...args),
    uploadReceipt: (...args: unknown[]) => mocks.uploadReceipt(...args),
    getParticipants: () =>
      Promise.resolve([
        { key: 'owner', label: 'Daniel', kind: 'owner' },
        { key: 'companion:1', label: 'Alex', kind: 'companion' },
      ]),
    getSettleUp: () => Promise.resolve({ balances: [] }),
  };
  return { expenseService: service, default: service };
});
vi.mock('../../../services/receiptScan.service', () => ({
  default: { scanReceipt: (...args: unknown[]) => mocks.scanReceipt(...args) },
}));
vi.mock('../../../services/photo.service', () => ({
  default: { uploadPhoto: (...args: unknown[]) => mocks.uploadPhoto(...args) },
}));
vi.mock('../../../services/immich.service', () => ({
  default: { getSettings: () => Promise.resolve({ immichConfigured: false }) },
}));
vi.mock('../../../services/journalEntry.service', () => ({ default: { createJournalEntry: vi.fn() } }));
vi.mock('../../../services/bookingDeadline.service', () => ({
  default: {
    getDeadlinesByTrip: vi.fn().mockResolvedValue([]),
    createDeadline: vi.fn(),
    updateDeadline: vi.fn(),
    deleteDeadline: vi.fn(),
  },
}));
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: (...args: unknown[]) => mocks.toastError(...args) },
}));

function renderComposer(initialType: 'expense' | 'food') {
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
        initialType={initialType}
      />
    </QueryClientProvider>
  );
}

const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));
const picture = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createExpense.mockResolvedValue({ id: 31 });
  mocks.setExpenseSplit.mockResolvedValue({});
  mocks.uploadReceipt.mockResolvedValue({});
  mocks.createEntry.mockResolvedValue({ id: 41 });
  mocks.attachPhotos.mockResolvedValue({});
  mocks.uploadPhoto.mockResolvedValue({ id: 88 });
});

describe('Composer: expense', () => {
  it('COMP-EXP-001: sends who paid and the shares once the expense is created', async () => {
    const user = userEvent.setup();
    renderComposer('expense');
    await user.type(screen.getByLabelText('Expense description'), 'Taxi');
    await user.type(screen.getByLabelText('Cost'), '30');
    await user.selectOptions(await screen.findByLabelText('Paid by'), 'companion:1');
    await save();
    await waitFor(() => expect(mocks.setExpenseSplit).toHaveBeenCalledTimes(1));
    expect(mocks.createExpense).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ description: 'Taxi', amount: 30, currency: 'EUR', date: '2026-12-20' })
    );
    expect(mocks.setExpenseSplit).toHaveBeenCalledWith(7, 31, {
      paidBy: 'companion:1',
      method: 'equal',
      participants: [{ participant: 'owner' }, { participant: 'companion:1' }],
    });
  });

  it('COMP-EXP-002: refuses a split whose amounts do not add up and creates nothing', async () => {
    const user = userEvent.setup();
    renderComposer('expense');
    await user.type(screen.getByLabelText('Expense description'), 'Taxi');
    await user.type(screen.getByLabelText('Cost'), '30');
    await user.selectOptions(await screen.findByLabelText('Paid by'), 'owner');
    await user.selectOptions(screen.getByLabelText('Split'), 'amount');
    await save();
    expect(mocks.toastError).toHaveBeenCalled();
    expect(mocks.createExpense).not.toHaveBeenCalled();
  });

  it('COMP-EXP-001: sends no split when nobody is marked as the payer', async () => {
    const user = userEvent.setup();
    renderComposer('expense');
    await user.type(screen.getByLabelText('Expense description'), 'Taxi');
    await save();
    await waitFor(() => expect(mocks.createExpense).toHaveBeenCalledTimes(1));
    expect(mocks.setExpenseSplit).not.toHaveBeenCalled();
  });

  it('COMP-EXP-003: attaches a receipt picked in the form after the expense is created', async () => {
    const user = userEvent.setup();
    renderComposer('expense');
    const file = picture('receipt.jpg');
    await user.type(screen.getByLabelText('Expense description'), 'Taxi');
    await user.upload(screen.getByTestId('composer-receipt-input'), file);
    expect(screen.getByText('The photo is attached when you save.')).toBeInTheDocument();
    await save();
    await waitFor(() => expect(mocks.uploadReceipt).toHaveBeenCalledWith(7, 31, file));
  });

  it('COMP-EXP-003: keeps the expense and says so when the receipt upload fails', async () => {
    mocks.uploadReceipt.mockRejectedValue(new Error('nope'));
    const user = userEvent.setup();
    renderComposer('expense');
    await user.type(screen.getByLabelText('Expense description'), 'Taxi');
    await user.upload(screen.getByTestId('composer-receipt-input'), picture('receipt.jpg'));
    await save();
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(String(mocks.toastError.mock.calls[0][0])).toMatch(/expense was saved/);
    expect(mocks.createExpense).toHaveBeenCalledTimes(1);
  });

  it('COMP-EXP-004: fills the form from a scanned receipt, marks it and attaches the photo on save', async () => {
    mocks.scanReceipt.mockResolvedValue({
      merchant: 'Bar Roma',
      amount: '12.50',
      currency: 'USD',
      date: '2026-12-19',
      category: 'food',
    });
    const user = userEvent.setup();
    renderComposer('expense');
    const file = picture('scan.jpg');
    await user.upload(screen.getByTestId('receipt-scan-input'), file);
    await waitFor(() => expect(screen.getByLabelText(/Expense description/)).toHaveValue('Bar Roma'));
    expect(mocks.scanReceipt).toHaveBeenCalledWith(7, file);
    expect(screen.getByLabelText(/Cost/)).toHaveValue(12.5);
    expect(screen.getByLabelText('Day')).toHaveValue('2026-12-19');
    expect(screen.getAllByTestId('scan-badge').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByRole('status')).toHaveTextContent('Filled in from your receipt');
    await save();
    await waitFor(() => expect(mocks.createExpense).toHaveBeenCalledTimes(1));
    expect(mocks.createExpense).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ description: 'Bar Roma', amount: 12.5, currency: 'USD', date: '2026-12-19' })
    );
    await waitFor(() => expect(mocks.uploadReceipt).toHaveBeenCalledWith(7, 31, file));
  });

  it('COMP-EXP-004: leaves the form alone when the scan fails', async () => {
    mocks.scanReceipt.mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();
    renderComposer('expense');
    await user.type(screen.getByLabelText('Expense description'), 'Taxi');
    await user.upload(screen.getByTestId('receipt-scan-input'), picture('scan.jpg'));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(screen.getByLabelText('Expense description')).toHaveValue('Taxi');
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('Composer: meal', () => {
  it('COMP-MEAL-001: fills in the restaurant and place from the dining stop and saves the link', async () => {
    const user = userEvent.setup();
    renderComposer('food');
    await user.selectOptions(await screen.findByLabelText('Dining stop (optional)'), '3');
    expect(screen.getByLabelText('Restaurant or cafe')).toHaveValue('Trattoria Da Enzo');
    await save();
    await waitFor(() => expect(mocks.createEntry).toHaveBeenCalledTimes(1));
    expect(mocks.createEntry).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ restaurantName: 'Trattoria Da Enzo', activityId: 3, locationId: 2, orderAgain: false })
    );
  });

  it('COMP-MEAL-001: keeps a restaurant that was already typed', async () => {
    const user = userEvent.setup();
    renderComposer('food');
    await user.type(screen.getByLabelText('Restaurant or cafe'), 'Pizzeria');
    await user.selectOptions(await screen.findByLabelText('Dining stop (optional)'), '3');
    expect(screen.getByLabelText('Restaurant or cafe')).toHaveValue('Pizzeria');
  });

  it('COMP-MEAL-002: saves would order again and uploads the photos to the new meal', async () => {
    const user = userEvent.setup();
    renderComposer('food');
    const file = picture('plate.jpg');
    await user.type(screen.getByLabelText('Restaurant or cafe'), 'Pizzeria');
    await user.click(screen.getByRole('checkbox', { name: 'Would order again' }));
    await user.upload(screen.getByTestId('composer-photo-input'), file);
    expect(screen.getByText('1/12')).toBeInTheDocument();
    await save();
    await waitFor(() => expect(mocks.attachPhotos).toHaveBeenCalledWith(7, 41, [88]));
    expect(mocks.createEntry).toHaveBeenCalledWith(7, expect.objectContaining({ orderAgain: true }));
    expect(mocks.uploadPhoto).toHaveBeenCalledWith(file, { tripId: 7 });
  });

  it('COMP-MEAL-002: refuses photos past the cap', async () => {
    const user = userEvent.setup();
    renderComposer('food');
    const files = Array.from({ length: 13 }, (_, index) => picture(`p${index}.jpg`));
    await user.upload(screen.getByTestId('composer-photo-input'), files);
    expect(screen.getByText('12/12')).toBeInTheDocument();
    expect(mocks.toastError).toHaveBeenCalledWith('A meal can have up to 12 photos.');
  });
});
