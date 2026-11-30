import formatCurrency from './formatCurrency';

/** Sum amounts per currency; amounts in different currencies are never added together. */
export function sumByCurrency(
  items: Array<{ cost: number | null; currency: string | null }>,
  fallbackCurrency: string
): Array<{ currency: string; total: number }> {
  const totals = new Map<string, number>();
  for (const { cost, currency } of items) {
    if (cost == null || !Number.isFinite(cost) || cost === 0) continue;
    const code = currency || fallbackCurrency;
    totals.set(code, (totals.get(code) ?? 0) + cost);
  }
  return Array.from(totals, ([currency, total]) => ({ currency, total }));
}

/** "¥12,000 + €40", or "" when there is nothing to show. */
export function formatCurrencyTotals(totals: Array<{ currency: string; total: number }>): string {
  return totals.map((t) => formatCurrency(t.total, t.currency)).join(' + ');
}
