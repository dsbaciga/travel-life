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
