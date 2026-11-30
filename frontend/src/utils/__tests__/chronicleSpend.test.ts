import { describe, it, expect } from 'vitest';
import { formatCurrencyTotals, sumByCurrency } from '../chronicleSpend';

describe('sumByCurrency', () => {
  it('keeps currencies apart instead of adding yen to euros', () => {
    const totals = sumByCurrency(
      [
        { cost: 8000, currency: 'JPY' },
        { cost: 4000, currency: 'JPY' },
        { cost: 40, currency: 'EUR' },
        { cost: null, currency: 'USD' },
        { cost: 5, currency: null },
      ],
      'GBP'
    );
    expect(totals).toEqual([
      { currency: 'JPY', total: 12000 },
      { currency: 'EUR', total: 40 },
      { currency: 'GBP', total: 5 },
    ]);
  });

  it('formats as a joined list', () => {
    const text = formatCurrencyTotals([
      { currency: 'JPY', total: 12000 },
      { currency: 'EUR', total: 40 },
    ]);
    expect(text).toContain(' + ');
    expect(text).not.toMatch(/12,?040/);
  });
});
