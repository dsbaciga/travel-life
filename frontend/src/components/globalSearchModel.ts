/**
 * Pure helpers behind the ⌘K palette (GlobalSearch): how results are grouped
 * and which quick actions appear on a trip page. Kept apart from the component
 * so the ordering that keyboard navigation depends on can be tested directly.
 */

import type { SearchResult, SearchResultType } from '../services/search.service';
import type { IconName } from './ui/iconRegistry';
import type { TripCommand } from '../store/tripCommandStore';
import type { AddAnythingPrefill } from '../store/addAnythingStore';
import { asSingleUrl } from '../utils/addAnything';

interface ResultGroupDef {
  type: SearchResultType;
  label: string;
  icon: IconName;
}

/** Display order of the groups. Icons match the trip page. */
export const RESULT_GROUP_DEFS: readonly ResultGroupDef[] = [
  { type: 'trip', label: 'Trips', icon: 'trip' },
  { type: 'activity', label: 'Activities', icon: 'activity' },
  { type: 'transportation', label: 'Transport', icon: 'transportation' },
  { type: 'lodging', label: 'Stays', icon: 'lodging' },
  { type: 'custom', label: 'Custom items', icon: 'custom' },
  { type: 'food', label: 'Meals', icon: 'foodLog' },
  { type: 'expense', label: 'Expenses', icon: 'wallet' },
  { type: 'location', label: 'Places', icon: 'place' },
  { type: 'journal', label: 'Journal', icon: 'journal' },
  { type: 'photo', label: 'Photos', icon: 'photo' },
  { type: 'trip-series', label: 'Trip series', icon: 'series' },
];

export interface ResultGroup extends ResultGroupDef {
  results: SearchResult[];
}

/** Results bucketed by type in display order; types with no results are left out. */
export function groupResults(results: SearchResult[]): ResultGroup[] {
  return RESULT_GROUP_DEFS.map((def) => ({
    ...def,
    results: results.filter((r) => r.type === def.type),
  })).filter((group) => group.results.length > 0);
}

/** The icon for one result type. */
export function iconForType(type: SearchResultType): IconName {
  return RESULT_GROUP_DEFS.find((def) => def.type === type)?.icon ?? 'search';
}

/** The line under a result's title: its own detail, then the trip it belongs to. */
export function resultSubtitle(result: SearchResult): string {
  return [result.subtitle, result.tripTitle].filter(Boolean).join(' · ');
}

/** "day 3", "Add to day 3" or "day3" in the query gives 3; otherwise null. */
export function parseDayNumber(query: string): number | null {
  const match = query.match(/\bday\s*(\d{1,3})\b/i);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 1 ? n : null;
}

export interface TripActionSpec {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
  command: TripCommand;
}

/**
 * Quick actions for the trip page the user is on. "Add to today" follows the
 * usual text filter; typing a day number ("day 3") offers "Add to day 3" and
 * "Go to day 3" for that day.
 */
export function tripActionSpecs(tripId: number, query: string): TripActionSpec[] {
  const q = query.trim().toLowerCase();
  const day = parseDayNumber(q);
  const specs: TripActionSpec[] = [];

  const addToday: TripActionSpec = {
    id: 'trip-add-today',
    label: 'Add to today',
    hint: 'This trip',
    icon: 'add',
    command: { kind: 'compose', tripId, day: 'today' },
  };
  if (!q || addToday.label.toLowerCase().includes(q) || addToday.hint.toLowerCase().includes(q)) {
    specs.push(addToday);
  }

  if (day !== null) {
    specs.push(
      {
        id: `trip-add-day-${day}`,
        label: `Add to day ${day}`,
        hint: 'This trip',
        icon: 'add',
        command: { kind: 'compose', tripId, day },
      },
      {
        id: `trip-goto-day-${day}`,
        label: `Go to day ${day}`,
        hint: 'This trip',
        icon: 'calendar',
        command: { kind: 'goto-day', tripId, day },
      }
    );
  }
  return specs;
}

export interface AddAnythingActionSpec {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
  prefill?: AddAnythingPrefill;
}

const ADD_ANYTHING_WORDS = ['add', 'import', 'upload', 'file', 'pdf', 'photo', 'link', 'save', 'paste', 'booking'];

/**
 * Palette actions that open the Add anything sheet. A query that is a web
 * address offers to save it; otherwise the generic action shows for an empty
 * query or one that names what it does.
 */
export function addAnythingActionSpecs(query: string): AddAnythingActionSpec[] {
  const q = query.trim().toLowerCase();
  const url = asSingleUrl(query);
  if (url) {
    return [
      { id: 'add-anything-link', label: 'Save this link', hint: 'Add anything', icon: 'savedLink', prefill: { url } },
    ];
  }
  const generic: AddAnythingActionSpec = {
    id: 'add-anything',
    label: 'Add a booking, file, link or text',
    hint: 'Add anything',
    icon: 'upload',
  };
  const matches =
    !q || generic.label.toLowerCase().includes(q) || ADD_ANYTHING_WORDS.some((word) => word.startsWith(q) || q.startsWith(word));
  return matches ? [generic] : [];
}
