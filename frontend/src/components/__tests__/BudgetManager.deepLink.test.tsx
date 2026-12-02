import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BudgetManager from '../BudgetManager';

const { getExpenses } = vi.hoisted(() => ({ getExpenses: vi.fn() }));

vi.mock('../../services/expense.service', () => ({
  default: {
    getExpensesByTrip: getExpenses,
    getBudgetSummary: vi.fn().mockRejectedValue(new Error('no summary in this test')),
    createExpense: vi.fn(),
    updateExpense: vi.fn(),
    uploadReceipt: vi.fn(),
    deleteReceipt: vi.fn(),
    deleteExpense: vi.fn(),
  },
}));
vi.mock('../../services/trip.service', () => ({ default: { updateTrip: vi.fn() } }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

const expense = (overrides: Record<string, unknown>) => ({
  id: 1,
  tripId: 7,
  description: 'Dinner',
  category: 'food',
  amount: 20,
  currency: 'EUR',
  exchangeRate: null,
  baseAmount: null,
  baseCurrency: null,
  date: '2027-01-11T00:00:00.000Z',
  notes: null,
  paidBy: null,
  splitMethod: null,
  splits: [],
  createdAt: '2027-01-01T00:00:00.000Z',
  updatedAt: '2027-01-01T00:00:00.000Z',
  linkedEntity: null,
  ...overrides,
});

function renderBudget(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <BudgetManager tripId={7} budget={null} budgetCurrency="EUR" />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Budget tab: Chronicle deep link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getExpenses.mockResolvedValue([
      expense({ id: 1, description: 'Dinner' }),
      expense({ id: 2, description: 'Museum tickets', category: 'activities', amount: 45 }),
    ]);
  });

  it('opens the edit form for ?edit=<expense id>', async () => {
    renderBudget('/?edit=2');
    expect(await screen.findByText('Edit expense')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Museum tickets')).toBeInTheDocument();
  });

  it('opens nothing for an id that is not an expense of this trip', async () => {
    renderBudget('/?edit=999');
    await screen.findByText('Museum tickets');
    expect(screen.queryByText('Edit expense')).not.toBeInTheDocument();
  });
});
