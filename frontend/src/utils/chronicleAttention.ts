import type { ValidationIssue, ValidationIssueCategory } from '../types/trip';
import type { TabId } from '../components/trip-detail/tripDetailTabs';

/** Where an issue's link goes: a block on its day, a whole day, or a tab. */
export type AttentionTarget =
  | { kind: 'block'; key: string }
  | { kind: 'day'; day: string }
  | { kind: 'tab'; tab: TabId; label: string };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// Travel documents live in Settings, which a tab link cannot reach, so those issues open the overview.
const CATEGORY_TABS: Record<ValidationIssueCategory, { tab: TabId; label: string }> = {
  SCHEDULE: { tab: 'activities', label: 'Open activities' },
  ACCOMMODATIONS: { tab: 'lodging', label: 'Open stays' },
  TRANSPORTATION: { tab: 'transportation', label: 'Open transport' },
  COMPLETENESS: { tab: 'dashboard', label: 'Open overview' },
  DOCUMENTS: { tab: 'dashboard', label: 'Open overview' },
};

/**
 * The issue's first affected item as a Chronicle target. `days` is the trip's day list; a date the
 * trip has no day for falls back to the issue's category tab.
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
      return { kind: 'tab', tab: 'deadlines', label: 'Open deadlines' };
    case 'location_closed':
      return { kind: 'tab', tab: 'cities', label: 'Open cities' };
    default:
      break;
  }
  return { kind: 'tab', ...CATEGORY_TABS[issue.category] };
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
