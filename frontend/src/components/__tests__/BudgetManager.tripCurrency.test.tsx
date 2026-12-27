import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BudgetManager from '../BudgetManager';

vi.mock('../../services/expense.service', () => ({
  default: {
    getExpensesByTrip: vi.fn().mockResolvedValue([]),
    getBudgetSummary: vi.fn().mockRejectedValue(new Error('no summary in this test')),
  },
}));
vi.mock('../../services/trip.service', () => ({ default: { updateTrip: vi.fn() } }));

async function newExpenseCurrency(defaultCurrency?: string | null) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <BudgetManager tripId={7} budget={500} budgetCurrency="USD" defaultCurrency={defaultCurrency} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await userEvent.click(screen.getAllByRole('button', { name: 'Add expense' })[0]);
  return screen.getByLabelText(/Currency/, { selector: '#expense-currency' });
}

describe('BudgetManager trip currency', () => {
  it('starts a new expense in the trip currency and leaves the budget in its own', async () => {
    expect(await newExpenseCurrency('EUR')).toHaveValue('EUR');
    expect(screen.getAllByText(/\$500/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/€500/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change the trip currency' })).toHaveAttribute('href', '/trips/7/edit');
  });

  it('starts in the currency totals are shown in when the trip has none', async () => {
    expect(await newExpenseCurrency(null)).toHaveValue('USD');
  });
});
