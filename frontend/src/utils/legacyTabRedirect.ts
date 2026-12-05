/**
 * Old trip links carried `?tab=<id>` (and `?edit=`, `?highlight=`, `?action=`) for the tab views
 * the Chronicle replaced. This maps each of them to the Chronicle's own params so a bookmark, a
 * shared link or an old notification still opens the matching place in the trip page.
 *
 * | old `tab` | opens |
 * | --- | --- |
 * | dashboard, timeline, itinerary, daily, trip-map, route-planner, unscheduled | Days (keeps `day`) |
 * | places, locations, cities (or the `#locations` hash) | `view=places`; `highlight` or `edit` becomes `place` |
 * | photos, photo-map, photo-timeline | `view=photos` (keeps `photo`, `album`) |
 * | budget | `item=expense-<edit>`, or `view=budget` |
 * | activities, transportation, lodging, custom, journal, food-log | `item=<type>-<edit>`, or the matching `lens` |
 * | deadlines, links, companions, emergency, local-norms | `view=essentials&section=<same>` |
 */

type Mapping =
  | { kind: 'days' }
  | { kind: 'places' }
  | { kind: 'photos' }
  | { kind: 'budget' }
  | { kind: 'item'; itemType: string; lens: string }
  | { kind: 'essentials'; section: string };

const DAYS: Mapping = { kind: 'days' };
const PLACES: Mapping = { kind: 'places' };
const PHOTOS: Mapping = { kind: 'photos' };

const TAB_MAPPINGS: Record<string, Mapping> = {
  dashboard: DAYS,
  timeline: DAYS,
  itinerary: DAYS,
  daily: DAYS,
  'trip-map': DAYS,
  'route-planner': DAYS,
  unscheduled: DAYS,
  places: PLACES,
  locations: PLACES,
  cities: PLACES,
  photos: PHOTOS,
  'photo-map': PHOTOS,
  'photo-timeline': PHOTOS,
  budget: { kind: 'budget' },
  activities: { kind: 'item', itemType: 'activity', lens: 'activity' },
  transportation: { kind: 'item', itemType: 'transportation', lens: 'logistics' },
  lodging: { kind: 'item', itemType: 'lodging', lens: 'logistics' },
  custom: { kind: 'item', itemType: 'custom', lens: 'custom' },
  journal: { kind: 'item', itemType: 'journal', lens: 'journal' },
  'food-log': { kind: 'item', itemType: 'food', lens: 'food' },
  deadlines: { kind: 'essentials', section: 'deadlines' },
  links: { kind: 'essentials', section: 'links' },
  companions: { kind: 'essentials', section: 'companions' },
  emergency: { kind: 'essentials', section: 'emergency' },
  'local-norms': { kind: 'essentials', section: 'local-norms' },
};

function positiveId(value: string | null): string | null {
  return value !== null && /^\d+$/.test(value) && Number(value) > 0 ? value : null;
}

/**
 * The params an old `?tab=` link should become, or null when `params` is not an old link (no `tab`
 * and no `#locations` hash). Pure: it reads `params` and `hash` and changes neither.
 *
 * `tab`, `edit` and `highlight` are always dropped. `action` survives only as `new` on Places and
 * `upload` on Photos, the one-shot actions those views run. Every other param (`day`, `item`,
 * `phase`, ...) is kept, except the ones that only make sense beside a view the link does not open.
 */
export function legacyTabRedirect(params: URLSearchParams, hash = ''): URLSearchParams | null {
  const rawTab = params.get('tab');
  const tab = rawTab ?? (hash === '#locations' ? 'locations' : null);
  if (tab === null) return null;

  const next = new URLSearchParams(params);
  const edit = positiveId(params.get('edit'));
  const highlight = positiveId(params.get('highlight'));
  const action = params.get('action');
  next.delete('tab');
  next.delete('edit');
  next.delete('highlight');
  next.delete('action');

  const mapping: Mapping | undefined = Object.prototype.hasOwnProperty.call(TAB_MAPPINGS, tab)
    ? TAB_MAPPINGS[tab]
    : undefined;
  // An unknown tab only loses its params; the link opens the trip as it is.
  if (!mapping) return next;

  // What the tab opens decides the view; the params that belong to another view go.
  const setView = (view: string | null) => {
    if (view === null) next.delete('view');
    else next.set('view', view);
    if (view !== 'places') next.delete('place');
    if (view !== 'photos') {
      next.delete('photo');
      next.delete('album');
    }
    if (view !== 'essentials') next.delete('section');
  };

  switch (mapping.kind) {
    case 'days':
      setView(null);
      next.delete('lens');
      break;
    case 'places': {
      setView('places');
      next.delete('lens');
      const place = highlight ?? edit;
      if (place) next.set('place', place);
      if (action === 'new') next.set('action', 'new');
      break;
    }
    case 'photos':
      setView('photos');
      next.delete('lens');
      if (action === 'upload') next.set('action', 'upload');
      break;
    case 'budget':
      next.delete('lens');
      if (edit) {
        setView(null);
        next.set('item', `expense-${edit}`);
      } else {
        setView('budget');
      }
      break;
    case 'item':
      setView(null);
      if (edit) {
        next.delete('lens');
        next.set('item', `${mapping.itemType}-${edit}`);
      } else {
        next.set('lens', mapping.lens);
      }
      break;
    case 'essentials':
      setView('essentials');
      next.delete('lens');
      next.set('section', mapping.section);
      break;
  }
  return next;
}
