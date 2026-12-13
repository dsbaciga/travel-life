/**
 * The expense draft read from a receipt, and how a later, better reading is merged into it. Pure.
 */
import type { ExpenseCategory, ParsedReceipt } from '@travel-life/shared';

export interface ReceiptDraft {
  description: string;
  amount: string;
  currency: string;
  date: string;
  category: ExpenseCategory;
  confidence: number;
  source: 'on-device' | 'server';
}

/** The fields the traveller can change by hand. */
export type DraftEdits = Partial<Pick<ReceiptDraft, 'description' | 'amount' | 'currency' | 'date' | 'category'>>;

export const toDraft = (parsed: ParsedReceipt, today: string, source: ReceiptDraft['source']): ReceiptDraft => ({
  description: parsed.merchant ?? '',
  amount: parsed.amount !== null ? String(parsed.amount) : '',
  currency: parsed.currency ?? '',
  date: parsed.date ?? today,
  category: parsed.category,
  confidence: parsed.confidence,
  source,
});

/**
 * The server's reading of the same receipt, which arrives seconds after the phone's. It replaces
 * what the phone read, but never a field the traveller has already corrected. With no currency of
 * its own it keeps the one on screen.
 */
export function mergeRefined(current: ReceiptDraft, refined: ReceiptDraft, edits: DraftEdits): ReceiptDraft {
  return { ...refined, currency: refined.currency || current.currency, ...edits };
}
