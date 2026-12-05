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

  it('falls back to the stays lens when the date is not a trip day', () => {
    expect(
      attentionTarget(issue({ type: 'missing_lodging', category: 'ACCOMMODATIONS', affectedItems: ['2027-01-01'] }), days)
    ).toEqual({ kind: 'lens', lens: 'logistics', label: 'Open stays' });
  });

  it('opens Essentials at the deadlines for a booking deadline', () => {
    expect(attentionTarget(issue({ type: 'booking_deadline', affectedItems: [3] }), days)).toEqual({
      kind: 'view',
      view: 'essentials',
      section: 'deadlines',
      label: 'Open deadlines',
    });
  });

  it('opens the Places view for a closed place', () => {
    expect(attentionTarget(issue({ type: 'location_closed', affectedItems: [3] }), days)).toMatchObject({
      kind: 'view',
      view: 'places',
    });
  });

  it('uses the category lens for issues with no items', () => {
    expect(attentionTarget(issue({ type: 'x' }), days)).toEqual({
      kind: 'lens',
      lens: 'activity',
      label: 'Open activities',
    });
    expect(
      attentionTarget(issue({ type: 'missing_transportation', category: 'TRANSPORTATION' }), days)
    ).toEqual({ kind: 'lens', lens: 'logistics', label: 'Open transport' });
  });

  it('opens travel documents for a document issue', () => {
    expect(attentionTarget(issue({ type: 'passport_expiry', category: 'DOCUMENTS' }), days)).toEqual({
      kind: 'documents',
      label: 'Open travel documents',
    });
  });

  it('sends a completeness issue to the first day, or nowhere when the trip has none', () => {
    const missing = issue({ type: 'missing_location', category: 'COMPLETENESS', affectedItems: [] });
    expect(attentionTarget(missing, days)).toEqual({ kind: 'day', day: '2026-10-14' });
    expect(attentionTarget(missing, [])).toEqual({ kind: 'none' });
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
