import { describe, it, expect } from 'vitest';
import { formatCurrency } from '../formatCurrency';

describe('formatCurrency', () => {
  it('drops the zeros of a whole amount', () => {
    expect(formatCurrency(24, 'USD')).toBe('$24');
    expect(formatCurrency(4200, 'USD')).toBe('$4,200');
  });

  it('always shows both digits of a fractional amount', () => {
    expect(formatCurrency(45.9, 'USD')).toBe('$45.90');
    expect(formatCurrency(-2084.4, 'USD')).toBe('-$2,084.40');
  });

  it('does not add decimals to a currency that has none', () => {
    expect(formatCurrency(1200.4, 'JPY')).toBe('¥1,200');
  });
});
