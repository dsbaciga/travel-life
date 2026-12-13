import { describe, expect, it } from 'vitest';
import { mergeRefined, type ReceiptDraft } from '../receiptDraft';

const onDevice: ReceiptDraft = {
  description: 'CAFE',
  amount: '12',
  currency: 'EUR',
  date: '2027-03-18',
  category: 'food',
  confidence: 0.5,
  source: 'on-device',
};
const server: ReceiptDraft = { ...onDevice, description: 'Cafe Sol', amount: '12.5', currency: 'USD', confidence: 0.9, source: 'server' };

describe('mergeRefined', () => {
  it("takes the server's reading when nothing was changed by hand", () => {
    expect(mergeRefined(onDevice, server, {})).toEqual(server);
  });

  it('keeps every field corrected by hand, even one that was cleared', () => {
    const merged = mergeRefined(onDevice, server, { amount: '21', currency: '', date: '2027-03-17' });
    expect(merged).toMatchObject({ amount: '21', currency: '', date: '2027-03-17', description: 'Cafe Sol', source: 'server' });
  });

  it('keeps the currency on screen when the server names none', () => {
    expect(mergeRefined(onDevice, { ...server, currency: '' }, {}).currency).toBe('EUR');
  });
});
