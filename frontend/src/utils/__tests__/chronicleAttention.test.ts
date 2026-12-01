import { describe, it, expect } from 'vitest';
import { activeIssues, attentionTarget, splitIssueId } from '../chronicleAttention';
import type { ValidationIssue } from '../../types/trip';

const days = ['2026-10-14', '2026-10-15'];

function issue(extra: Partial<ValidationIssue>): ValidationIssue {
  return {
    id: 'x:1',
    category: 'SCHEDULE',
    type: 'x',
    message: 'm',
    isDismissed: false,
    ...extra,
  };
}

describe('attentionTarget', () => {
  it('links a schedule conflict to its first activity block', () => {
    expect(attentionTarget(issue({ type: 'timeline_conflict', affectedItems: [7, 9] }), days)).toEqual({
      kind: 'block',
      key: 'activity-7',
    });
  });

  it('links a missing-lodging night to its day', () => {
    expect(
      attentionTarget(issue({ type: 'missing_lodging', category: 'ACCOMMODATIONS', affectedItems: ['2026-10-15'] }), days)
    ).toEqual({ kind: 'day', day: '2026-10-15' });
  });

  it('links an empty-days issue to its first day', () => {
    expect(
      attentionTarget(issue({ type: 'empty_days', category: 'COMPLETENESS', affectedItems: ['2026-10-14', '2026-10-15'] }), days)
    ).toEqual({ kind: 'day', day: '2026-10-14' });
  });

  it('falls back to the category tab when the date is not a trip day', () => {
    expect(
      attentionTarget(issue({ type: 'missing_lodging', category: 'ACCOMMODATIONS', affectedItems: ['2027-01-01'] }), days)
    ).toMatchObject({ kind: 'tab', tab: 'lodging' });
  });

  it('opens the deadlines tab for a booking deadline', () => {
    expect(attentionTarget(issue({ type: 'booking_deadline', affectedItems: [3] }), days)).toMatchObject({
      kind: 'tab',
      tab: 'deadlines',
    });
  });

  it('uses the category tab for issues with no items', () => {
    expect(
      attentionTarget(issue({ type: 'missing_transportation', category: 'TRANSPORTATION' }), days)
    ).toMatchObject({ kind: 'tab', tab: 'transportation' });
  });
});

describe('splitIssueId', () => {
  it('splits on the first colon only', () => {
    expect(splitIssueId('booking_deadline:deadline:5')).toEqual({
      issueType: 'booking_deadline',
      issueKey: 'deadline:5',
    });
  });
});

describe('activeIssues', () => {
  it('flattens categories and drops dismissed issues', () => {
    const result = activeIssues({
      SCHEDULE: [issue({ id: 'a:1' }), issue({ id: 'a:2', isDismissed: true })],
      ACCOMMODATIONS: [issue({ id: 'b:1', category: 'ACCOMMODATIONS' })],
    });
    expect(result.map((i) => i.id)).toEqual(['a:1', 'b:1']);
  });

  it('returns an empty list for no data', () => {
    expect(activeIssues(undefined)).toEqual([]);
  });
});
