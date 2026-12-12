import { describe, expect, it } from 'vitest';
import {
  describeParsedCapture,
  isLlmQuickCaptureCandidate,
  parseQuickCapture,
} from '../quickCaptureParser';

describe('parseQuickCapture', () => {
  const ctx = { todayKey: '2026-10-14', defaultCurrency: 'USD' };

  it('parses URLs into saved-link captures with optional notes', () => {
    const res = parseQuickCapture('https://maps.google.com/place/kyoto Great ramen spot', ctx);
    expect(res).toEqual({
      kind: 'saved-link',
      url: 'https://maps.google.com/place/kyoto',
      notes: 'Great ramen spot',
    });
  });

  it('parses food keyword + JPY symbol + today into a Meal prefill', () => {
    const res = parseQuickCapture('ramen ¥1400 today', ctx);
    expect(res).toEqual({
      kind: 'item',
      prefill: {
        type: 'food',
        title: 'ramen',
        cost: 1400,
        currency: 'JPY',
        dayKey: '2026-10-14',
        dayNumber: undefined,
        time: undefined,
      },
    });
  });

  it('parses non-food expense with ISO currency and tomorrow', () => {
    const res = parseQuickCapture('Suica card 3000 JPY tomorrow', ctx);
    expect(res).toEqual({
      kind: 'item',
      prefill: {
        type: 'expense',
        title: 'Suica card',
        cost: 3000,
        currency: 'JPY',
        dayKey: '2026-10-15',
        dayNumber: undefined,
        time: undefined,
      },
    });
  });

  it('parses flight number and clock time into Transportation', () => {
    const res = parseQuickCapture('flight NH106 day 2 10:30am', ctx);
    expect(res).toEqual({
      kind: 'item',
      prefill: {
        type: 'transportation',
        transportType: 'flight',
        title: 'flight NH106',
        dayKey: undefined,
        dayNumber: 2,
        time: '10:30',
      },
    });
  });

  it('parses timed activity into Activity prefill', () => {
    const res = parseQuickCapture('Fushimi Inari walk 7:30am tomorrow', ctx);
    expect(res).toEqual({
      kind: 'item',
      prefill: {
        type: 'activity',
        title: 'Fushimi Inari walk',
        dayKey: '2026-10-15',
        dayNumber: undefined,
        time: '07:30',
      },
    });
  });

  it('returns null for plain search queries', () => {
    expect(parseQuickCapture('kyoto', ctx)).toBeNull();
    expect(parseQuickCapture('day 3', ctx)).toBeNull();
    expect(parseQuickCapture('hotel', ctx)).toBeNull();
  });

  it('describes parsed captures and identifies LLM fallback candidates', () => {
    const parsed = parseQuickCapture('ramen ¥1400 today', ctx)!;
    expect(describeParsedCapture(parsed)).toContain('Log Meal: "ramen"');
    expect(isLlmQuickCaptureCandidate('kyoto')).toBe(false);
    expect(isLlmQuickCaptureCandidate('book a pottery workshop near gion')).toBe(true);
  });
});

describe('parseQuickCapture time reading (shared with the composer)', () => {
  const ctx = { todayKey: '2026-10-14', defaultCurrency: 'USD' };
  const prefillOf = (text: string) => {
    const res = parseQuickCapture(text, ctx);
    return res?.kind === 'item' ? res.prefill : null;
  };

  it('reads a meal word as evening or morning, like the composer', () => {
    expect(prefillOf('Dinner at 8:30')).toMatchObject({ type: 'food', title: 'Dinner', time: '20:30' });
    expect(prefillOf('dinner 8:30')?.time).toBe('20:30');
    expect(prefillOf('Breakfast 8:30')?.time).toBe('08:30');
    expect(prefillOf('Lunch at 1:15')?.time).toBe('13:15');
  });

  it('leaves clear times unchanged', () => {
    expect(prefillOf('Train to Osaka 14:30')?.time).toBe('14:30');
    expect(prefillOf('Sushi 7pm')?.time).toBe('19:00');
    expect(prefillOf('Gallery 10:15 am')?.time).toBe('10:15');
  });

  it('keeps a bare colon time as written when nothing settles it', () => {
    expect(prefillOf('Walking tour 8:30')?.time).toBe('08:30');
  });

  it('never reads flight codes, prices or numbers as a time', () => {
    expect(prefillOf('flight BA117 tomorrow')).toMatchObject({ type: 'transportation', time: undefined });
    expect(prefillOf('ramen 14.50 EUR')).toMatchObject({ type: 'food', cost: 14.5, time: undefined });
    expect(prefillOf('Souvenirs $12.30 today')).toMatchObject({ cost: 12.3, time: undefined });
    expect(parseQuickCapture('Gate 12', ctx)).toBeNull();
  });

  it('still reads a time next to a price', () => {
    expect(prefillOf('dinner ¥3000 8:30')).toMatchObject({ type: 'food', cost: 3000, time: '20:30', title: 'dinner' });
  });
});
