import type { ValidationIssue, ValidationIssueCategory } from '../types/trip';

/** Where an issue's link goes: a block on its day, a whole day, a lens or view of the trip, or Settings. */
export type AttentionTarget =
  | { kind: 'block'; key: string }
  | { kind: 'day'; day: string }
  /** The whole-trip stream narrowed to activities (`activity`) or to transport and stays (`logistics`). */
  | { kind: 'lens'; lens: 'activity' | 'logistics'; label: string }
  | { kind: 'view'; view: 'places' | 'essentials'; section?: 'deadlines'; label: string }
  /** The Travel Documents section of Settings. */
  | { kind: 'documents'; label: string }
  /** Nothing in the trip to open: show no link. */
  | { kind: 'none' };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Travel documents live in Settings, not on the trip page. */
export const TRAVEL_DOCUMENTS_PATH = '/settings?tab=documents';

/**
 * Where an issue goes when its own item or day does not resolve: the lens that lists that kind of
 * item. Documents open Settings. Completeness issues are about the trip as a whole, so they open its
 * first day, or nothing when the trip has no days.
 */
export function categoryTarget(category: ValidationIssueCategory, days: string[]): AttentionTarget {
  switch (category) {
    case 'SCHEDULE':
      return { kind: 'lens', lens: 'activity', label: 'Open activities' };
    case 'ACCOMMODATIONS':
      return { kind: 'lens', lens: 'logistics', label: 'Open stays' };
    case 'TRANSPORTATION':
      return { kind: 'lens', lens: 'logistics', label: 'Open transport' };
    case 'DOCUMENTS':
      return { kind: 'documents', label: 'Open travel documents' };
    case 'COMPLETENESS':
      return days.length > 0 ? { kind: 'day', day: days[0] } : { kind: 'none' };
  }
}

/**
 * The issue's first affected item as a Chronicle target. `days` is the trip's day list; a date the
 * trip has no day for falls back to the issue's category (see `categoryTarget`).
 */
export function attentionTarget(issue: ValidationIssue, days: string[]): AttentionTarget {
  const first = issue.affectedItems?.[0];
  const asDay = typeof first === 'string' && DAY_RE.test(first) && days.includes(first) ? first : null;

  switch (issue.type) {
    case 'timeline_conflict':
    case 'invalid_date':
    case 'travel_time':
    case 'missing_location':
    case 'missing_time':
      if (typeof first === 'number') return { kind: 'block', key: `activity-${first}` };
      break;
    case 'missing_currency':
      if (typeof first === 'number') return { kind: 'block', key: `custom-${first}` };
      break;
    case 'missing_lodging':
    case 'empty_days':
      if (asDay) return { kind: 'day', day: asDay };
      break;
    case 'booking_deadline':
      return { kind: 'view', view: 'essentials', section: 'deadlines', label: 'Open deadlines' };
    case 'location_closed':
      return { kind: 'view', view: 'places', label: 'Open places' };
    default:
      break;
  }
  return categoryTarget(issue.category, days);
}

/** An issue id is `type:key`; the dismiss API wants the two halves apart. */
export function splitIssueId(id: string): { issueType: string; issueKey: string } {
  const [issueType, ...rest] = id.split(':');
  return { issueType, issueKey: rest.join(':') };
}

/** Active (not dismissed) issues across every category. */
export function activeIssues(
  issuesByCategory: Partial<Record<ValidationIssueCategory, ValidationIssue[]>> | undefined
): ValidationIssue[] {
  if (!issuesByCategory) return [];
  return Object.values(issuesByCategory)
    .flat()
    .filter((issue): issue is ValidationIssue => issue != null && !issue.isDismissed);
}
