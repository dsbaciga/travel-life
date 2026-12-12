import { useId, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { activityService } from '../../services/activity.service';
import foodLogService from '../../services/foodLog.service';
import locationService from '../../services/location.service';
import nearbyFoodService from '../../services/nearbyFood.service';
import { savedLinkService } from '../../services/savedLink.service';
import tripCitiesService from '../../services/tripCities.service';
import { tripCitiesQueryKey } from '../../hooks/usePlaces';
import { useUnits } from '../../hooks/useUnits';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { invalidateTripItems } from '../../lib/invalidateTripItems';
import { getApiErrorMessage } from '../../lib/errors';
import type { CreateActivityInput } from '../../types/activity';
import type { NearbyFoodPlace } from '../../types/nearbyFood';
import {
  cityNearGap,
  gapWantsSuggestions,
  inboxLinkIdeas,
  nearestSavedPlaces,
  orderAgainMeals,
  visitWindow,
  type GapInput,
} from '../../utils/gapSuggestions';
import { formatDateOnly } from '../../utils/timezone';
import Icon from '../ui/Icon';

export type { GapInput };

interface GapSuggestionsProps {
  tripId: number;
  /** The day the gap is on (`YYYY-MM-DD`). */
  dayKey: string;
  gap: GapInput;
  /** Adding changes the trip, so a viewer sees nothing. */
  canEdit: boolean;
}

const STALE_MS = 5 * 60 * 1000;

/**
 * "Ideas nearby" for a free gap of an hour or more with a known position: places saved on the
 * trip that nothing uses, links waiting in the Inbox, meals worth ordering again in the same
 * city, and food nearby. Nothing is fetched until it is opened, and each source fails on its
 * own and quietly: a source that errors just leaves its section out. One tap adds the idea to
 * the day at the start of the gap.
 */
export default function GapSuggestions({ tripId, dayKey, gap, canEdit }: GapSuggestionsProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (!canEdit || !gapWantsSuggestions(gap) || !gap.near) return null;

  return (
    <div className="text-sm" data-testid="gap-suggestions">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="focus-ring inline-flex items-center gap-1 rounded-lg px-1 py-0.5 font-semibold text-primary-700 dark:text-gold"
      >
        <Icon name="lightbulb" size={16} />
        Ideas nearby
        <Icon name={open ? 'collapse' : 'expand'} size={16} />
      </button>
      {open && (
        <div id={panelId} className="mt-2">
          <Ideas tripId={tripId} dayKey={dayKey} gap={gap} near={gap.near} />
        </div>
      )}
    </div>
  );
}

function Ideas({
  tripId,
  dayKey,
  gap,
  near,
}: {
  tripId: number;
  dayKey: string;
  gap: GapInput;
  near: { latitude: number; longitude: number };
}) {
  const queryClient = useQueryClient();
  const { formatDistance } = useUnits();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const { run } = useSubmitLock();
  const resolveTz = useTimezoneResolver();
  // Places made for a nearby-food suggestion, so a retry after a failed add reuses the place.
  const createdPlaces = useRef(new Map<string, number>());

  const citiesQuery = useQuery({
    queryKey: tripCitiesQueryKey(tripId),
    queryFn: () => tripCitiesService.getTripCities(tripId),
    staleTime: STALE_MS,
    retry: 0,
  });
  const inboxQuery = useQuery({
    queryKey: ['savedLinks', 'inbox'],
    queryFn: () => savedLinkService.getSavedLinks('none'),
    staleTime: STALE_MS,
    retry: 0,
  });
  const mealsQuery = useQuery({
    queryKey: ['food-log', 'order-again'],
    queryFn: () => foodLogService.search({ orderAgain: true }),
    staleTime: STALE_MS,
    retry: 0,
  });
  // The point is rounded the way the server caches it (about 110 m), so a small shift is no new search.
  const lat = Math.round(near.latitude * 1000) / 1000;
  const lng = Math.round(near.longitude * 1000) / 1000;
  const foodQuery = useQuery({
    queryKey: ['nearbyFood', lat, lng],
    queryFn: () => nearbyFoodService.search(lat, lng),
    staleTime: STALE_MS,
    retry: 0,
  });

  const savedPlaces = nearestSavedPlaces(citiesQuery.data, near);
  const links = inboxLinkIdeas(inboxQuery.data);
  const meals = orderAgainMeals(mealsQuery.data, cityNearGap(citiesQuery.data, near), tripId);
  const food = (foodQuery.data?.places ?? []).slice(0, 3);

  const loading = [citiesQuery, inboxQuery, mealsQuery, foodQuery].some((q) => q.isLoading);
  const empty = savedPlaces.length + links.length + meals.length + food.length === 0;

  /** Add one idea as an activity at the gap start, then refresh what shows the trip's items. */
  const add = async (key: string, name: string, build: () => Promise<Partial<CreateActivityInput>>, after?: () => Promise<void>) => {
    await run(async () => {
      setBusyKey(key);
      try {
        const extra = await build();
        // The zone the gap is in (the item before it), then the user's own: never UTC by default.
        await activityService.createActivity({
          tripId,
          name,
          ...visitWindow(gap),
          timezone: resolveTz(gap.timezone),
          ...extra,
        });
        if (after) await after().catch(() => undefined);
        toast.success(`Added ${name} to ${formatDateOnly(dayKey) || 'this day'}`);
        await Promise.all([
          invalidateTripItems(queryClient, tripId),
          queryClient.invalidateQueries({ queryKey: tripCitiesQueryKey(tripId) }),
          queryClient.invalidateQueries({ queryKey: ['savedLinks'] }),
        ]);
      } catch (err) {
        toast.error(getApiErrorMessage(err, `Couldn't add ${name}. Try again.`));
        // A place made for this idea is now saved without an item: show it in the trip's places.
        if (createdPlaces.current.has(key)) {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['locations', tripId] }),
            queryClient.invalidateQueries({ queryKey: tripCitiesQueryKey(tripId) }),
          ]);
        }
      } finally {
        setBusyKey(null);
      }
    });
  };

  const addNearbyFood = (place: NearbyFoodPlace) =>
    add(`food:${place.id}`, place.name, async () => {
      const key = `food:${place.id}`;
      const existing = createdPlaces.current.get(key);
      if (existing !== undefined) return { locationId: existing, category: 'Dining' };
      const location = await locationService.createLocation({
        tripId,
        name: place.name,
        latitude: place.latitude,
        longitude: place.longitude,
        ...(place.address ? { address: place.address } : {}),
        ...(place.openingHours ? { openingHours: place.openingHours } : {}),
      });
      createdPlaces.current.set(key, location.id);
      return { locationId: location.id, category: 'Dining' };
    });

  if (loading && empty) {
    return <p className="text-slate dark:text-dusk-400">Looking for ideas…</p>;
  }
  if (empty) {
    return <p className="text-slate dark:text-dusk-400">No ideas for this gap yet. Save a few places to the trip and they will show up here.</p>;
  }

  return (
    <div className="space-y-3 rounded-xl border border-gray-200 bg-cream p-3 dark:border-dusk-700 dark:bg-navy-900">
      {savedPlaces.length > 0 && (
        <Section title="Saved places you haven't planned">
          {savedPlaces.map((p) => (
            <Idea
              key={p.id}
              label={p.name}
              detail={formatDistance(p.distanceKm)}
              busy={busyKey === `place:${p.id}`}
              disabled={busyKey !== null}
              onAdd={() => add(`place:${p.id}`, p.name, async () => ({ locationId: p.id }))}
            />
          ))}
        </Section>
      )}
      {links.length > 0 && (
        <Section title="From your Inbox">
          {links.map((l) => (
            <Idea
              key={l.id}
              label={l.title}
              busy={busyKey === `link:${l.id}`}
              disabled={busyKey !== null}
              onAdd={() =>
                add(
                  `link:${l.id}`,
                  l.title,
                  async () => ({ bookingUrl: l.url }),
                  async () => {
                    await savedLinkService.updateSavedLink(l.id, { tripId });
                  }
                )
              }
            />
          ))}
        </Section>
      )}
      {meals.length > 0 && (
        <Section title="Worth ordering again">
          {meals.map((m) => (
            <Idea
              key={m.id}
              label={m.restaurantName}
              detail={m.dish}
              busy={busyKey === `meal:${m.id}`}
              disabled={busyKey !== null}
              onAdd={() =>
                add(`meal:${m.id}`, m.restaurantName, async () => ({
                  category: 'Dining',
                  notes: `Order again: ${m.dish}`,
                  ...(m.locationId ? { locationId: m.locationId } : {}),
                }))
              }
            />
          ))}
        </Section>
      )}
      {food.length > 0 && (
        <Section title="Food nearby">
          {food.map((f) => (
            <Idea
              key={f.id}
              label={f.name}
              detail={formatDistance(f.distanceMeters / 1000)}
              busy={busyKey === `food:${f.id}`}
              disabled={busyKey !== null}
              onAdd={() => addNearbyFood(f)}
            />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="eyebrow mb-1 text-slate dark:text-dusk-400">{title}</h4>
      <ul role="list" className="space-y-1">
        {children}
      </ul>
    </section>
  );
}

function Idea({
  label,
  detail,
  busy,
  disabled,
  onAdd,
}: {
  label: string;
  detail?: string;
  busy: boolean;
  disabled: boolean;
  onAdd: () => void;
}) {
  return (
    <li className="flex items-center justify-between gap-2">
      <span className="min-w-0 truncate text-charcoal dark:text-white">
        {label}
        {detail && <span className="text-slate dark:text-dusk-400"> · {detail}</span>}
      </span>
      <button
        type="button"
        onClick={onAdd}
        disabled={disabled}
        aria-label={`Add ${label} to this day`}
        className="btn-ghost-sm shrink-0"
      >
        <Icon name="add" size={16} />
        {busy ? 'Adding…' : 'Add'}
      </button>
    </li>
  );
}
