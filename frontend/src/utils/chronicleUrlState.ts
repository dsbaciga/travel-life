import type { TripPhase } from '../hooks/useTripPhase';
import type { ChronicleBlock, ChronicleEntityType, ChronicleLens } from './dayChronicle';

/**
 * The Chronicle's place in the URL, so a link or a return from another tab lands where you were.
 *
 *   day=YYYY-MM-DD        the selected day
 *   item=<type>-<id>      the open item (activity, transportation, lodging, custom, food, journal, expense)
 *   view=places           the Places browse view; absent means Days (`view=cities`, its earlier
 *                         value, is still read as places and rewritten on the next URL update)
 *                         Photos, Budget and Essentials are the other views: `view=photos|budget|essentials`
 *   place=<location id>   the place highlighted in the Places view
 *   lens=<lens id>        the Whole trip stream narrowed to one kind of item (logistics, activity, food,
 *                         journal, money, custom); only with the Days view, and absent for "All"
 *   section=<id>          the Essentials section to scroll to (only with `view=essentials`)
 *   phase=plan|go|relive  only when the user overrode the automatic phase
 */
export const CHRONICLE_URL_PARAMS = ['day', 'item', 'view', 'place', 'section', 'lens', 'phase'] as const;

type ChronicleUrlParam = (typeof CHRONICLE_URL_PARAMS)[number];

/** The browse views besides Days (Days is `view` absent). */
export const CHRONICLE_VIEWS = ['places', 'photos', 'budget', 'essentials'] as const;
export type ChronicleView = (typeof CHRONICLE_VIEWS)[number];

/** The sections of the Essentials view, in the order the view shows them. */
export const ESSENTIALS_SECTIONS = [
  'checklists',
  'deadlines',
  'links',
  'companions',
  'emergency',
  'local-norms',
] as const;
export type EssentialsSection = (typeof ESSENTIALS_SECTIONS)[number];

/** Keyed by the lens so a lens added to `ChronicleLens` cannot be forgotten here. "All" is the absence of `lens`. */
const LENS_PARAM_KEYS: Record<Exclude<ChronicleLens, 'all'>, true> = {
  logistics: true,
  activity: true,
  food: true,
  journal: true,
  money: true,
  custom: true,
};
/** The lens ids `lens=` can carry. */
export const CHRONICLE_LENS_PARAMS = Object.keys(LENS_PARAM_KEYS) as Array<Exclude<ChronicleLens, 'all'>>;
export type ChronicleLensParam = (typeof CHRONICLE_LENS_PARAMS)[number];

export interface ChronicleItemRef {
  type: ChronicleEntityType;
  id: number;
}

export interface ChronicleUrlState {
  day: string | null;
  item: ChronicleItemRef | null;
  view: ChronicleView | null;
  place: number | null;
  section: EssentialsSection | null;
  lens: ChronicleLensParam | null;
  phase: TripPhase | null;
}

const ITEM_TYPES: readonly ChronicleEntityType[] = [
  'activity',
  'transportation',
  'lodging',
  'custom',
  'food',
  'journal',
  'expense',
];
/** The `view` value the Places view had before it was renamed; old links still carry it. */
const LEGACY_VIEW_CITIES = 'cities';
const PHASES: readonly TripPhase[] = ['plan', 'go', 'relive'];

export function isValidDayKey(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** `activity-12` to `{ type: 'activity', id: 12 }`, or null. */
export function parseItemParam(value: string | null | undefined): ChronicleItemRef | null {
  const match = value?.match(/^([a-z]+)-(\d+)$/);
  if (!match) return null;
  const type = match[1] as ChronicleEntityType;
  const id = Number(match[2]);
  if (!ITEM_TYPES.includes(type) || !Number.isSafeInteger(id) || id <= 0) return null;
  return { type, id };
}

export function formatItemParam(ref: ChronicleItemRef): string {
  return `${ref.type}-${ref.id}`;
}

/** The item a block key stands for: `lodging-12-check-in` is the stay `lodging-12`. */
export function blockKeyToItem(key: string | null | undefined): ChronicleItemRef | null {
  const match = key?.match(/^([a-z]+)-(\d+)(?:-(?:check-in|staying|check-out))?$/);
  return match ? parseItemParam(`${match[1]}-${match[2]}`) : null;
}

export interface ParsedChronicleUrl {
  state: ChronicleUrlState;
  /** Chronicle params that are present but unusable. They should be removed. */
  invalid: ChronicleUrlParam[];
}

/** Reads the Chronicle's params. A value that does not parse is left out and listed in `invalid`. */
export function parseChronicleUrlState(params: URLSearchParams): ParsedChronicleUrl {
  const state: ChronicleUrlState = {
    day: null,
    item: null,
    view: null,
    place: null,
    section: null,
    lens: null,
    phase: null,
  };
  const invalid: ChronicleUrlParam[] = [];

  const day = params.get('day');
  if (day !== null) {
    if (isValidDayKey(day)) state.day = day;
    else invalid.push('day');
  }
  const item = params.get('item');
  if (item !== null) {
    state.item = parseItemParam(item);
    if (!state.item) invalid.push('item');
  }
  const view = params.get('view');
  if (view !== null) {
    if (view === LEGACY_VIEW_CITIES) state.view = 'places';
    else if ((CHRONICLE_VIEWS as readonly string[]).includes(view)) state.view = view as ChronicleView;
    else invalid.push('view');
  }
  const place = params.get('place');
  if (place !== null) {
    if (/^\d+$/.test(place) && Number(place) > 0) state.place = Number(place);
    else invalid.push('place');
  }
  const section = params.get('section');
  if (section !== null) {
    if ((ESSENTIALS_SECTIONS as readonly string[]).includes(section)) state.section = section as EssentialsSection;
    else invalid.push('section');
  }
  const lens = params.get('lens');
  if (lens !== null) {
    if ((CHRONICLE_LENS_PARAMS as readonly string[]).includes(lens)) state.lens = lens as ChronicleLensParam;
    else invalid.push('lens');
  }
  const phase = params.get('phase');
  if (phase !== null) {
    if ((PHASES as readonly string[]).includes(phase)) state.phase = phase as TripPhase;
    else invalid.push('phase');
  }
  return { state, invalid };
}

/**
 * A copy of `current` with the Chronicle params in `patch` set (or removed for null). Params the
 * Chronicle does not own are kept, and a key missing from `patch` is left as it is.
 */
export function applyChronicleUrlState(
  current: URLSearchParams,
  patch: { [K in keyof ChronicleUrlState]?: ChronicleUrlState[K] }
): URLSearchParams {
  const next = new URLSearchParams(current);
  // Carry an old `view=cities` forward as `view=places` whenever the URL is rewritten.
  if (next.get('view') === LEGACY_VIEW_CITIES) next.set('view', 'places');
  const set = (key: ChronicleUrlParam, value: string | null) => {
    if (value === null) next.delete(key);
    else next.set(key, value);
  };
  if ('day' in patch) set('day', patch.day ?? null);
  if ('item' in patch) set('item', patch.item ? formatItemParam(patch.item) : null);
  if ('view' in patch) set('view', patch.view ?? null);
  if ('place' in patch) set('place', patch.place != null ? String(patch.place) : null);
  if ('section' in patch) set('section', patch.section ?? null);
  if ('lens' in patch) set('lens', patch.lens ?? null);
  if ('phase' in patch) set('phase', patch.phase ?? null);
  return next;
}

/** A copy of `current` without the named Chronicle params. */
export function removeChronicleParams(current: URLSearchParams, keys: readonly ChronicleUrlParam[]): URLSearchParams {
  const next = new URLSearchParams(current);
  keys.forEach((key) => next.delete(key));
  return next;
}

export type ChronicleBlockRef = Pick<ChronicleBlock, 'key' | 'entityType' | 'entityId' | 'stayRole'>;

const STAY_ROLE_ORDER = ['check-in', 'check-out', 'staying'] as const;

/**
 * The key of the block on one day that shows `ref`. A stay can show two blocks on a day (a same-day
 * check-out and check-in); the check-in is preferred, then check-out, then "staying".
 */
export function resolveItemBlockKey(ref: ChronicleItemRef, dayBlocks: readonly ChronicleBlockRef[]): string | null {
  const matches = dayBlocks.filter((b) => b.entityType === ref.type && b.entityId === ref.id);
  if (matches.length === 0) return null;
  if (ref.type !== 'lodging') return matches[0].key;
  for (const role of STAY_ROLE_ORDER) {
    const hit = matches.find((b) => b.stayRole === role);
    if (hit) return hit.key;
  }
  return matches[0].key;
}

/**
 * The day an item opens on when the URL names no day: the first day with its block, and for a stay
 * its check-in day.
 */
export function findItemDay(
  days: readonly string[],
  blocksByDay: ReadonlyMap<string, readonly ChronicleBlockRef[]>,
  ref: ChronicleItemRef
): string | null {
  let firstDay: string | null = null;
  for (const day of days) {
    const matches = (blocksByDay.get(day) ?? []).filter((b) => b.entityType === ref.type && b.entityId === ref.id);
    if (matches.length === 0) continue;
    if (ref.type !== 'lodging') return day;
    if (matches.some((b) => b.stayRole === 'check-in')) return day;
    firstDay ??= day;
  }
  return firstDay;
}
