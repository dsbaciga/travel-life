/**
 * Details panel: expenses and meals
 *
 * Test cases:
 * - INSP-EXP-001: Paid by and the split are sent as the Budget form sends them
 * - INSP-EXP-002: An unchanged split is not re-sent, and a changed amount re-sends it
 * - INSP-EXP-003: A receipt can be attached, replaced and removed from the panel
 * - INSP-EXP-004: View mode shows who paid, the converted amount, the linked booking and the receipt
 * - INSP-MEAL-001: A meal's photos can be removed, uploaded and picked from Immich, up to the cap
 * - INSP-MEAL-002: Picking a dining stop fills in the restaurant and place without overwriting
 * - INSP-MEAL-003: View mode shows the photos, rating and dining stop
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChronicleInspector from '../ChronicleInspector';
import type { ChronicleBlock } from '../../../utils/dayChronicle';
import type { TripExpense } from '../../../types/expense';
import type { FoodLogEntry, FoodLogPhoto } from '../../../types/foodLog';

const mocks = vi.hoisted(() => ({
  updateExpense: vi.fn(),
  setExpenseSplit: vi.fn(),
  uploadReceipt: vi.fn(),
  deleteReceipt: vi.fn(),
  updateEntry: vi.fn(),
  removePhoto: vi.fn(),
  attachPhotos: vi.fn(),
  attachImmichAssets: vi.fn(),
  uploadPhoto: vi.fn(),
  toastError: vi.fn(),
  immichConfigured: false,
}));

const participants = [
  { key: 'owner', label: 'Daniel', kind: 'owner' },
  { key: 'companion:1', label: 'Alex', kind: 'companion' },
];

vi.mock('../../../services/expense.service', () => {
  const service = {
    updateExpense: (...args: unknown[]) => mocks.updateExpense(...args),
    deleteExpense: vi.fn(),
    setExpenseSplit: (...args: unknown[]) => mocks.setExpenseSplit(...args),
    uploadReceipt: (...args: unknown[]) => mocks.uploadReceipt(...args),
    deleteReceipt: (...args: unknown[]) => mocks.deleteReceipt(...args),
    getParticipants: () => Promise.resolve(participants),
    getSettleUp: () => Promise.resolve({ balances: [] }),
  };
  return { expenseService: service, default: service };
});
vi.mock('../../../services/foodLog.service', () => {
  const service = {
    updateEntry: (...args: unknown[]) => mocks.updateEntry(...args),
    deleteEntry: vi.fn(),
    removePhoto: (...args: unknown[]) => mocks.removePhoto(...args),
    attachPhotos: (...args: unknown[]) => mocks.attachPhotos(...args),
    attachImmichAssets: (...args: unknown[]) => mocks.attachImmichAssets(...args),
  };
  return { foodLogService: service, default: service };
});
vi.mock('../../../services/photo.service', () => ({
  default: { uploadPhoto: (...args: unknown[]) => mocks.uploadPhoto(...args) },
}));
vi.mock('../../../services/immich.service', () => ({
  default: { getSettings: () => Promise.resolve({ immichConfigured: mocks.immichConfigured }) },
}));
vi.mock('../../../services/activity.service', () => ({
  default: {
    updateActivity: vi.fn(),
    deleteActivity: vi.fn(),
    getActivitiesByTrip: vi.fn().mockResolvedValue([
      { id: 3, name: 'Trattoria Da Enzo', locationId: 2 },
      { id: 4, name: 'Museum visit', locationId: null },
    ]),
  },
}));
vi.mock('../../../services/trip.service', () => ({
  default: { getTripById: vi.fn().mockResolvedValue({ id: 10, startDate: '2026-10-12', endDate: '2026-10-20' }) },
}));
vi.mock('../../../services/location.service', () => ({
  default: {
    getLocationsByTrip: vi.fn().mockResolvedValue([{ id: 2, name: 'Trattoria Da Enzo', city: 'Rome', address: null }]),
  },
}));
vi.mock('../../../services/user.service', () => ({
  default: { getMe: vi.fn().mockResolvedValue({ activityCategories: [], dietaryPreferences: [] }) },
}));
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: (...args: unknown[]) => mocks.toastError(...args) },
}));
vi.mock('../../ImmichBrowser', () => ({
  default: (props: { onSelect: (assets: unknown[]) => Promise<void>; onClose: () => void }) => (
    <div role="dialog" aria-label="Immich browser">
      <button
        type="button"
        onClick={() =>
          void props.onSelect([{ id: 'asset-1', type: 'IMAGE', originalFileName: 'dish.jpg', fileCreatedAt: '2026-10-14T10:00:00Z' }])
        }
      >
        Pick dish.jpg
      </button>
    </div>
  ),
}));
vi.mock('../../LinkPanel', () => ({ default: () => null }));
vi.mock('../../LinkedEntitiesDisplay', () => ({ default: () => null }));

function expenseRecord(extra: Partial<TripExpense> = {}): TripExpense {
  return {
    id: 7,
    tripId: 10,
    description: 'Dinner',
    category: 'food',
    amount: 80,
    currency: 'EUR',
    exchangeRate: 1.1,
    baseAmount: 88,
    baseCurrency: 'USD',
    date: '2026-10-14',
    notes: null,
    paidBy: null,
    splitMethod: null,
    splits: [],
    receiptPath: null,
    createdAt: '',
    updatedAt: '',
    ...extra,
  };
}

function expenseBlock(extra: Partial<TripExpense> = {}): ChronicleBlock {
  const expense = expenseRecord(extra);
  return {
    key: 'expense-7',
    number: 1,
    entityType: 'expense',
    entityId: 7,
    lens: 'food',
    title: 'Dinner',
    subtitle: 'Food',
    notes: null,
    time: null,
    timezone: 'Europe/Rome',
    allDay: true,
    cost: 80,
    currency: 'EUR',
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    raw: {
      name: 'Dinner',
      notes: null,
      cost: 80,
      currency: 'EUR',
      start: null,
      dateOnly: '2026-10-14',
      category: 'food',
      expense,
    },
  };
}

const photo = (id: number): FoodLogPhoto => ({
  id,
  source: 'local',
  mediaType: 'IMAGE',
  immichAssetId: null,
  localPath: `/uploads/photos/${id}.jpg`,
  thumbnailPath: `/uploads/photos/${id}-thumb.jpg`,
  caption: null,
});

function mealBlock(extra: Partial<FoodLogEntry> = {}, name = 'Trattoria Da Enzo'): ChronicleBlock {
  const meal: FoodLogEntry = {
    id: 6,
    tripId: 10,
    activityId: null,
    locationId: null,
    restaurantName: name,
    dish: 'Carbonara',
    rating: 4,
    notes: null,
    orderAgain: false,
    date: '2026-10-14',
    photos: [],
    createdAt: '',
    updatedAt: '',
    ...extra,
  };
  return {
    key: 'food-6',
    number: 1,
    entityType: 'food',
    entityId: 6,
    lens: 'food',
    title: `Carbonara at ${name}`,
    subtitle: null,
    notes: null,
    time: null,
    timezone: 'Europe/Rome',
    allDay: true,
    cost: null,
    currency: null,
    rating: meal.rating,
    photoCount: meal.photos.length,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    raw: {
      name,
      dish: meal.dish,
      notes: null,
      cost: null,
      currency: null,
      start: null,
      dateOnly: '2026-10-14',
      locationId: meal.locationId,
      orderAgain: false,
      meal,
    },
  };
}

function renderInspector(block: ChronicleBlock) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ChronicleInspector tripId={10} block={block} dayKey="2026-10-14" defaultCurrency="USD" />
      </QueryClientProvider>
    </MemoryRouter>
  );
}

async function edit(block: ChronicleBlock) {
  const user = userEvent.setup();
  renderInspector(block);
  await user.click(screen.getByRole('button', { name: 'Edit' }));
  return user;
}

const save = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Save' }));
const picture = (name = 'receipt.jpg') => new File(['x'], name, { type: 'image/jpeg' });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.immichConfigured = false;
  mocks.updateExpense.mockResolvedValue({});
  mocks.setExpenseSplit.mockResolvedValue({});
  mocks.uploadReceipt.mockResolvedValue({});
  mocks.deleteReceipt.mockResolvedValue({});
  mocks.updateEntry.mockResolvedValue({});
  mocks.removePhoto.mockResolvedValue(undefined);
  mocks.attachPhotos.mockResolvedValue({});
  mocks.attachImmichAssets.mockResolvedValue({});
  mocks.uploadPhoto.mockResolvedValue({ id: 99 });
});

describe('Details panel: expense split and receipt', () => {
  it('INSP-EXP-001: sends who paid and the shares as the Budget form does', async () => {
    const user = await edit(expenseBlock());
    await user.selectOptions(await screen.findByLabelText('Paid by'), 'owner');
    await save(user);
    await waitFor(() => expect(mocks.setExpenseSplit).toHaveBeenCalledTimes(1));
    expect(mocks.setExpenseSplit).toHaveBeenCalledWith(10, 7, {
      paidBy: 'owner',
      method: 'equal',
      participants: [{ participant: 'owner' }, { participant: 'companion:1' }],
    });
    // Only the split changed, so the expense itself is not rewritten.
    expect(mocks.updateExpense).not.toHaveBeenCalled();
  });

  it('INSP-EXP-001: refuses a split whose amounts do not add up and saves nothing', async () => {
    const user = await edit(expenseBlock());
    await user.selectOptions(await screen.findByLabelText('Paid by'), 'owner');
    await user.selectOptions(screen.getByLabelText('Split'), 'amount');
    await save(user);
    expect(mocks.toastError).toHaveBeenCalled();
    expect(mocks.setExpenseSplit).not.toHaveBeenCalled();
    expect(mocks.updateExpense).not.toHaveBeenCalled();
  });

  it('INSP-EXP-002: leaves an untouched split alone but sends it again when the amount moves', async () => {
    const split = {
      paidBy: 'owner',
      splitMethod: 'equal' as const,
      splits: [
        { participant: 'owner', amount: 40, percentage: null },
        { participant: 'companion:1', amount: 40, percentage: null },
      ],
    };
    const user = await edit(expenseBlock(split));
    await screen.findByLabelText('Paid by');
    await user.clear(screen.getByLabelText('Description'));
    await user.type(screen.getByLabelText('Description'), 'Late dinner');
    await save(user);
    await waitFor(() => expect(mocks.updateExpense).toHaveBeenCalledWith(10, 7, { description: 'Late dinner' }));
    expect(mocks.setExpenseSplit).not.toHaveBeenCalled();
  });

  it('INSP-EXP-002: re-sends the split when the amount changes', async () => {
    const user = await edit(
      expenseBlock({
        paidBy: 'owner',
        splitMethod: 'equal',
        splits: [
          { participant: 'owner', amount: 40, percentage: null },
          { participant: 'companion:1', amount: 40, percentage: null },
        ],
      })
    );
    await screen.findByLabelText('Paid by');
    await user.clear(screen.getByLabelText('Cost'));
    await user.type(screen.getByLabelText('Cost'), '100');
    await save(user);
    await waitFor(() => expect(mocks.setExpenseSplit).toHaveBeenCalledTimes(1));
    expect(mocks.updateExpense).toHaveBeenCalledWith(10, 7, { amount: 100, currency: 'EUR' });
    expect(mocks.setExpenseSplit.mock.calls[0][2]).toMatchObject({ paidBy: 'owner', method: 'equal' });
  });

  it('INSP-EXP-003: attaches a receipt picked in the panel', async () => {
    const user = await edit(expenseBlock());
    const file = picture();
    await user.upload(screen.getByTestId(/receipt-input/), file);
    expect(screen.getByText('The photo is attached when you save.')).toBeInTheDocument();
    await save(user);
    await waitFor(() => expect(mocks.uploadReceipt).toHaveBeenCalledWith(10, 7, file));
    expect(mocks.updateExpense).not.toHaveBeenCalled();
  });

  it('INSP-EXP-003: replaces a stored receipt and removes one', async () => {
    const user = await edit(expenseBlock({ receiptPath: '/uploads/receipts/old.jpg' }));
    expect(screen.getByText('Replace receipt')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove receipt' }));
    expect(screen.getByText('Attach receipt')).toBeInTheDocument();
    await save(user);
    await waitFor(() => expect(mocks.deleteReceipt).toHaveBeenCalledWith(10, 7));
    expect(mocks.uploadReceipt).not.toHaveBeenCalled();
  });

  it('INSP-EXP-003: keeps the expense when the receipt upload fails and says so', async () => {
    mocks.uploadReceipt.mockRejectedValue(new Error('nope'));
    const user = await edit(expenseBlock());
    await user.upload(screen.getByTestId(/receipt-input/), picture());
    await save(user);
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(String(mocks.toastError.mock.calls[0][0])).toMatch(/expense was saved/);
  });

  it('INSP-EXP-003: drops a picked receipt on Cancel', async () => {
    const user = await edit(expenseBlock());
    await user.upload(screen.getByTestId(/receipt-input/), picture());
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByText('The photo is attached when you save.')).toBeNull();
  });
});

describe('Details panel: expense view', () => {
  it('INSP-EXP-004: shows who paid, the converted amount, the linked booking and the receipt', async () => {
    renderInspector(
      expenseBlock({
        paidBy: 'companion:1',
        splitMethod: 'equal',
        splits: [
          { participant: 'owner', amount: 40, percentage: null },
          { participant: 'companion:1', amount: 40, percentage: null },
        ],
        receiptPath: '/uploads/receipts/r.jpg',
        linkedEntity: { type: 'activity', id: 5, name: 'Cooking class' },
      })
    );
    expect(await screen.findByText(/Alex · split 2 ways/)).toBeInTheDocument();
    expect(screen.getByTestId('expense-converted')).toHaveTextContent('≈');
    const badge = screen.getByTestId('linked-booking-badge');
    expect(badge).toHaveTextContent('Activity: Cooking class');
    expect(badge).toHaveAttribute('href', '/trips/10?item=activity-5');
    await userEvent.click(screen.getByRole('button', { name: 'View receipt' }));
    expect(screen.getByRole('dialog', { name: 'Receipt for Dinner' })).toBeInTheDocument();
  });

  it('INSP-EXP-004: says so when the amount could not be converted, and shows nothing in the trip currency', () => {
    const { unmount } = render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <ChronicleInspector
            tripId={10}
            block={expenseBlock({ baseAmount: null, baseCurrency: null })}
            dayKey="2026-10-14"
            defaultCurrency="USD"
          />
        </QueryClientProvider>
      </MemoryRouter>
    );
    expect(screen.getByTestId('expense-converted')).toHaveTextContent('Not converted');
    unmount();
    renderInspector(expenseBlock({ currency: 'USD' }));
    expect(screen.queryByTestId('expense-converted')).toBeNull();
  });

  it('INSP-EXP-005: the converted line compares against the trip display currency, so a trip budgeted in the expense currency shows none', () => {
    const view = (defaultCurrency: string) => (
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <ChronicleInspector
            tripId={10}
            block={expenseBlock({ currency: 'JPY', baseAmount: null, baseCurrency: null })}
            dayKey="2026-10-14"
            defaultCurrency={defaultCurrency}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );
    const { unmount } = render(view('JPY'));
    expect(screen.queryByTestId('expense-converted')).toBeNull();
    unmount();
    render(view('USD'));
    expect(screen.getByTestId('expense-converted')).toHaveTextContent('Not converted');
  });
});

describe('Details panel: meal photos', () => {
  it('INSP-MEAL-001: removes a photo on save', async () => {
    const user = await edit(mealBlock({ photos: [photo(1), photo(2)] }));
    await user.click(screen.getAllByRole('button', { name: 'Remove photo' })[0]);
    expect(screen.getByText('1/12')).toBeInTheDocument();
    await save(user);
    await waitFor(() => expect(mocks.removePhoto).toHaveBeenCalledWith(10, 6, 1));
    expect(mocks.updateEntry).not.toHaveBeenCalled();
  });

  it('INSP-MEAL-001: uploads new photos and attaches them to the meal', async () => {
    const user = await edit(mealBlock());
    const file = picture('plate.jpg');
    await user.upload(screen.getByTestId(/photo-input/), file);
    expect(screen.getByAltText('Staged upload plate.jpg')).toBeInTheDocument();
    await save(user);
    await waitFor(() => expect(mocks.attachPhotos).toHaveBeenCalledWith(10, 6, [99]));
    expect(mocks.uploadPhoto).toHaveBeenCalledWith(file, { tripId: 10 });
  });

  it('INSP-MEAL-001: drops staged photos on Cancel', async () => {
    const user = await edit(mealBlock());
    await user.upload(screen.getByTestId(/photo-input/), picture('plate.jpg'));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(mocks.uploadPhoto).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByText('0/12')).toBeInTheDocument();
  });

  it('INSP-MEAL-001: stops at the cap and says so', async () => {
    const twelve = Array.from({ length: 12 }, (_, index) => photo(index + 1));
    const user = await edit(mealBlock({ photos: twelve }));
    expect(screen.getByText('12/12')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add more photos' })).toBeDisabled();
    // Freeing a slot lets one more in, and the next is turned away.
    await user.click(screen.getAllByRole('button', { name: 'Remove photo' })[0]);
    await user.upload(screen.getByTestId(/photo-input/), [picture('a.jpg'), picture('b.jpg')]);
    expect(screen.getByText('12/12')).toBeInTheDocument();
    expect(mocks.toastError).toHaveBeenCalledWith('A meal can have up to 12 photos.');
  });

  it('INSP-MEAL-001: picks photos from Immich and sends them to the meal', async () => {
    mocks.immichConfigured = true;
    const user = await edit(mealBlock());
    await user.click(await screen.findByRole('button', { name: 'Add from Immich' }));
    await user.click(await screen.findByRole('button', { name: 'Pick dish.jpg' }));
    expect(screen.getByRole('button', { name: 'Remove dish.jpg' })).toBeInTheDocument();
    await save(user);
    await waitFor(() => expect(mocks.attachImmichAssets).toHaveBeenCalledTimes(1));
    expect(mocks.attachImmichAssets).toHaveBeenCalledWith(10, 6, [
      { immichAssetId: 'asset-1', takenAt: '2026-10-14T10:00:00Z', latitude: null, longitude: null },
    ]);
  });

  it('INSP-MEAL-001: does not offer Immich when it is not set up', async () => {
    await edit(mealBlock());
    expect(screen.queryByRole('button', { name: 'Add from Immich' })).toBeNull();
  });

  it('INSP-MEAL-001: reports a photo that fails without losing the meal', async () => {
    mocks.uploadPhoto.mockRejectedValue(new Error('too big'));
    const user = await edit(mealBlock());
    await user.upload(screen.getByTestId(/photo-input/), picture('plate.jpg'));
    await save(user);
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(String(mocks.toastError.mock.calls[0][0])).toMatch(/meal was saved/);
  });
});

describe('Details panel: meal dining stop and view', () => {
  it('INSP-MEAL-002: fills in the restaurant and place from the dining stop when they are empty', async () => {
    const user = await edit(mealBlock({}, 'Old name'));
    await user.clear(screen.getByLabelText('Restaurant'));
    await user.selectOptions(await screen.findByLabelText('Dining stop (optional)'), '3');
    expect(screen.getByLabelText('Restaurant')).toHaveValue('Trattoria Da Enzo');
    await save(user);
    await waitFor(() => expect(mocks.updateEntry).toHaveBeenCalledTimes(1));
    expect(mocks.updateEntry).toHaveBeenCalledWith(10, 6, {
      restaurantName: 'Trattoria Da Enzo',
      activityId: 3,
      locationId: 2,
    });
  });

  it('INSP-MEAL-002: keeps a restaurant that was already typed and unlinks cleanly', async () => {
    const user = await edit(mealBlock({ activityId: 3 }));
    const stop = await screen.findByLabelText('Dining stop (optional)');
    await user.selectOptions(stop, '4');
    expect(screen.getByLabelText('Restaurant')).toHaveValue('Trattoria Da Enzo');
    await user.selectOptions(stop, '');
    await save(user);
    await waitFor(() => expect(mocks.updateEntry).toHaveBeenCalledWith(10, 6, { activityId: null }));
  });

  it('INSP-MEAL-003: shows the photos, rating and dining stop in view mode', async () => {
    renderInspector(mealBlock({ activityId: 3, photos: [photo(1)] }));
    expect(await screen.findByText('Trattoria Da Enzo', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByLabelText('Photos of Carbonara')).toBeInTheDocument();
    expect(screen.getByLabelText('4 out of 5')).toBeInTheDocument();
  });
});
