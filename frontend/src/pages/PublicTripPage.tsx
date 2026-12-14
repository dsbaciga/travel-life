import { useCallback, useEffect, useMemo, useState } from 'react';
import AppTileLayer from '../components/AppTileLayer';
import MapUnmountGuard from '../components/map/MapUnmountGuard';
import { Link, useParams } from 'react-router';
import { isAxiosError } from 'axios';
import { MapContainer, Marker, Popup } from 'react-leaflet';
import { LatLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../utils/mapUtils';
import shareService from '../services/share.service';
import type {
  PublicTrip,
  PublicActivity,
  PublicTransportation,
  PublicLodging,
  PublicLocation,
  PublicCustomItem,
  PublicMeal,
  PublicPhoto,
} from '../services/share.service';
import MarkdownRenderer from '../components/MarkdownRenderer';
import { getFullAssetUrl } from '../lib/config';
import {
  dayKeyInTimezone,
  formatDateOnly,
  resolveTimezone,
} from '../utils/timezone';
import Icon, { type IconName } from '../components/ui/Icon';
import { stayRowTitle, transportRowTitle, UNTITLED_JOURNAL_ENTRY } from '../utils/dayChronicle';
import { titleCase } from '../utils/agendaPoints';
import { OTHER_CITY_LABEL } from '../utils/tripCities';
import { countryNameFromCode } from '../utils/countryDisplay';
import RouteReplayPlayer from '../components/map/RouteReplayPlayer';
import { buildPublicReplayKeyframes } from '../utils/routeReplay';

// ---------------------------------------------------------------------------
// Date helpers.
//
// Times are shown in the zone the event actually happens in — its own, else
// the trip's — so a 7pm dinner in Tokyo reads as 7pm to every viewer. Only
// when nothing on the trip names a zone does this fall back to the viewer's
// own, which for a signed-out visitor is their browser's.
// ---------------------------------------------------------------------------

const formatDayLabel = (dateStr: string | null): string | null =>
  formatDateOnly(dateStr, {
    weekday: 'short',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

const formatTime = (
  iso: string | null,
  timezone: string | null | undefined
): string | null => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: resolveTimezone(timezone),
  });
};

// ---------------------------------------------------------------------------
// Day-by-day itinerary model
// ---------------------------------------------------------------------------

type ItineraryEvent = { timezone: string | null } & (
  | { kind: 'activity'; time: string | null; activity: PublicActivity }
  | { kind: 'transportation'; time: string | null; transport: PublicTransportation }
  | { kind: 'lodging-checkin'; time: string | null; lodging: PublicLodging }
  | { kind: 'lodging-checkout'; time: string | null; lodging: PublicLodging }
  | { kind: 'lodging-staying'; time: null; lodging: PublicLodging }
  | { kind: 'custom'; time: string | null; item: PublicCustomItem }
  | { kind: 'meal'; time: string | null; meal: PublicMeal }
);

interface ItineraryDay {
  key: string;
  label: string;
  events: ItineraryEvent[];
}

/** The bucket for items with no day yet, named as in the app. */
const UNSCHEDULED_KEY = 'no-day-yet';

/** The calendar day after a YYYY-MM-DD key. Calendar dates are walked in UTC on purpose. */
function nextDay(key: string): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

function buildItinerary(trip: PublicTrip): ItineraryDay[] {
  const byDay = new Map<string, ItineraryEvent[]>();

  const push = (dayKey: string | null, event: ItineraryEvent) => {
    const key = dayKey ?? UNSCHEDULED_KEY;
    const list = byDay.get(key) ?? [];
    list.push(event);
    byDay.set(key, list);
  };

  for (const activity of trip.activities) {
    const timezone = resolveTimezone(activity.timezone, trip.timezone);
    push(dayKeyInTimezone(activity.startTime, timezone), {
      kind: 'activity',
      time: activity.startTime,
      activity,
      timezone,
    });
  }
  for (const transport of trip.transportation) {
    const timezone = resolveTimezone(transport.startTimezone, trip.timezone);
    push(dayKeyInTimezone(transport.scheduledStart, timezone), {
      kind: 'transportation',
      time: transport.scheduledStart,
      transport,
      timezone,
    });
  }
  for (const lodging of trip.lodging) {
    const timezone = resolveTimezone(lodging.timezone, trip.timezone);
    push(dayKeyInTimezone(lodging.checkInDate, timezone), {
      kind: 'lodging-checkin',
      time: lodging.checkInDate,
      lodging,
      timezone,
    });
    const checkOutDay = dayKeyInTimezone(lodging.checkOutDate, timezone);
    push(checkOutDay, {
      kind: 'lodging-checkout',
      time: lodging.checkOutDate,
      lodging,
      timezone,
    });
    // The days between check-in and check-out, as the app lists them.
    const checkInDay = dayKeyInTimezone(lodging.checkInDate, timezone);
    if (checkInDay && checkOutDay) {
      for (let day = nextDay(checkInDay); day < checkOutDay; day = nextDay(day)) {
        push(day, { kind: 'lodging-staying', time: null, lodging, timezone });
      }
    }
  }

  for (const item of trip.customItems ?? []) {
    const timezone = resolveTimezone(item.timezone, trip.timezone);
    push(dayKeyInTimezone(item.startTime, timezone), {
      kind: 'custom',
      time: item.startTime,
      item,
      timezone,
    });
  }

  // A meal sits on its own day, else on the day of the activity it is linked to. The activity's
  // clock time only applies when the meal is on that activity's day, as in the Chronicle.
  const activityById = new Map(trip.activities.map((activity) => [activity.id, activity]));
  for (const meal of trip.meals ?? []) {
    const linked = meal.activityId != null ? activityById.get(meal.activityId) : undefined;
    const timezone = resolveTimezone(linked?.timezone, trip.timezone);
    const linkedDay = linked ? dayKeyInTimezone(linked.startTime, timezone) : null;
    const day = meal.date ?? linkedDay;
    push(day, {
      kind: 'meal',
      time: linked && linkedDay === day ? linked.startTime : null,
      meal,
      timezone,
    });
  }

  const sortedKeys = [...byDay.keys()].sort((a, b) => {
    if (a === UNSCHEDULED_KEY) return 1;
    if (b === UNSCHEDULED_KEY) return -1;
    return a.localeCompare(b);
  });

  return sortedKeys.map((key) => {
    const events = (byDay.get(key) ?? []).sort((a, b) => {
      if (a.time === b.time) return 0;
      if (a.time === null) return 1;
      if (b.time === null) return -1;
      return a.time.localeCompare(b.time);
    });
    return {
      key,
      label: key === UNSCHEDULED_KEY ? 'No day yet' : (formatDayLabel(key) ?? key),
      events,
    };
  });
}

// ---------------------------------------------------------------------------
// Presentational bits
// ---------------------------------------------------------------------------

const EVENT_ICONS: Record<ItineraryEvent['kind'], IconName> = {
  activity: 'activity',
  transportation: 'transportation',
  'lodging-checkin': 'checkIn',
  'lodging-checkout': 'checkOut',
  'lodging-staying': 'lodging',
  custom: 'custom',
  meal: 'foodLog',
};

/** "Carbonara at Da Enzo", or just the restaurant when no dish was logged (as in the Chronicle). */
const mealTitle = (meal: PublicMeal): string =>
  meal.dish ? `${meal.dish} at ${meal.restaurantName}` : meal.restaurantName;

// ---------------------------------------------------------------------------
// Places by city
// ---------------------------------------------------------------------------

interface CityGroup {
  key: string;
  /** Null for places with no known city. Always last. */
  city: string | null;
  countryCode: string | null;
  places: PublicLocation[];
}

/**
 * The places grouped by city, cities in the order the trip reached them (earliest dated item,
 * undated last, then by name), as the app's by-city view orders them. Returns null when no place
 * has a city, so the page shows the flat list instead (an older payload, or nothing geocoded).
 */
function groupPlacesByCity(locations: PublicLocation[]): CityGroup[] | null {
  if (!locations.some((location) => location.city)) return null;

  const groups = new Map<string, CityGroup & { first: number }>();
  const ms = (value: string | null | undefined) => {
    const time = value ? Date.parse(value) : NaN;
    return Number.isNaN(time) ? Infinity : time;
  };

  for (const location of locations) {
    const city = location.city?.trim() || null;
    const countryCode = city ? (location.countryCode ?? null) : null;
    const key = city ? `${countryCode ?? ''}|${city.toLowerCase()}` : '|';
    let group = groups.get(key);
    if (!group) {
      group = { key, city, countryCode, places: [], first: Infinity };
      groups.set(key, group);
    }
    group.places.push(location);
    group.first = Math.min(group.first, ms(location.firstDate));
  }

  const ordered = [...groups.values()];
  for (const group of ordered) {
    group.places.sort((a, b) => {
      const byDate = ms(a.firstDate) - ms(b.firstDate);
      return byDate !== 0 && !Number.isNaN(byDate) ? byDate : a.name.localeCompare(b.name);
    });
  }
  ordered.sort((a, b) => {
    if ((a.city === null) !== (b.city === null)) return a.city === null ? 1 : -1;
    if (a.first !== b.first) {
      if (a.first === Infinity) return 1;
      if (b.first === Infinity) return -1;
      return a.first - b.first;
    }
    return (a.city ?? '').localeCompare(b.city ?? '');
  });
  return ordered;
}

function PlaceCard({ location }: { location: PublicLocation }) {
  return (
    <li className="p-3 rounded-xl bg-white dark:bg-dusk-800 border border-primary-100 dark:border-dusk-700 shadow-sm">
      <div className="font-medium text-charcoal dark:text-white break-words">{location.name}</div>
      {location.category && (
        <div className="text-sm text-slate dark:text-dusk-400">{location.category}</div>
      )}
      {location.notes && (
        <p className="text-sm text-slate dark:text-dusk-400 mt-1 whitespace-pre-wrap break-words">
          {location.notes}
        </p>
      )}
    </li>
  );
}

function EventCard({ event }: { event: ItineraryEvent }) {
  const time = formatTime(event.time, event.timezone);

  let title = '';
  let subtitle: string | null = null;
  let notes: string | null = null;
  let arrow: { from: string; to: string } | null = null;

  switch (event.kind) {
    case 'activity':
      title = event.activity.name;
      subtitle = [event.activity.category, event.activity.locationName]
        .filter(Boolean)
        .join(' · ') || null;
      notes = event.activity.notes;
      break;
    case 'transportation': {
      const { from, to, type } = event.transport;
      title = transportRowTitle(from, to, type);
      // The kind of transport, unless the title is already just that.
      // then the carrier and number ("TAP Air Portugal TP 123"), never a booking number.
      const carrierLine = [event.transport.carrier, event.transport.vehicleNumber]
        .filter(Boolean)
        .join(' ');
      subtitle =
        [from && to ? titleCase(type) : null, carrierLine || null].filter(Boolean).join(' · ') ||
        null;
      if (from && to) arrow = { from, to };
      break;
    }
    case 'lodging-checkin':
      title = stayRowTitle('check-in', event.lodging.name);
      subtitle = titleCase(event.lodging.type);
      break;
    case 'lodging-checkout':
      title = stayRowTitle('check-out', event.lodging.name);
      subtitle = titleCase(event.lodging.type);
      break;
    case 'lodging-staying':
      title = stayRowTitle('staying', event.lodging.name);
      subtitle = titleCase(event.lodging.type);
      break;
    case 'custom':
      title = event.item.name;
      subtitle = [event.item.type, event.item.locationName].filter(Boolean).join(' · ') || null;
      break;
    case 'meal':
      title = mealTitle(event.meal);
      subtitle = event.meal.locationName;
      break;
  }

  const isAllDay =
    (event.kind === 'activity' && event.activity.allDay) ||
    (event.kind === 'custom' && event.item.allDay);

  return (
    <div className="flex gap-3 p-3 rounded-xl bg-white dark:bg-dusk-800 border border-primary-100 dark:border-dusk-700 shadow-sm">
      <div className="leading-none pt-0.5" aria-hidden="true">
        <Icon name={EVENT_ICONS[event.kind]} size={24} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          {time && !isAllDay && (
            <span className="text-sm font-semibold text-primary-700 dark:text-teal-300 tabular-nums">
              {time}
            </span>
          )}
          {isAllDay && (
            <span className="eyebrow text-primary-700 dark:text-teal-300">
              All day
            </span>
          )}
          <span className="font-medium text-charcoal dark:text-white break-words">
            {arrow ? (
              <>
                {arrow.from}
                <Icon name="chevronRight" size={16} className="inline-block align-text-bottom mx-0.5" />
                <span className="sr-only"> to </span>
                {arrow.to}
              </>
            ) : (
              title
            )}
          </span>
        </div>
        {subtitle && (
          <p className="text-sm text-slate dark:text-dusk-400 mt-0.5 break-words">{subtitle}</p>
        )}
        {notes && (
          <p className="text-sm text-slate dark:text-dusk-400 mt-1 whitespace-pre-wrap break-words">
            {notes}
          </p>
        )}
      </div>
    </div>
  );
}

function TripMap({ trip }: { trip: PublicTrip }) {
  const [replayOpen, setReplayOpen] = useState(false);
  const points = trip.locations.filter(
    (location) =>
      location.latitude !== null &&
      location.longitude !== null &&
      !location.excludeFromMap
  );
  const replayKeyframes = useMemo(() => buildPublicReplayKeyframes(trip), [trip]);

  const bounds = useMemo(() => {
    if (points.length === 0) return null;
    return new LatLngBounds(
      points.map((p) => [p.latitude as number, p.longitude as number] as [number, number])
    ).pad(0.2);
  }, [points]);

  if (points.length === 0 || !bounds) return null;

  return (
    <section aria-label="Trip map" className="rounded-2xl overflow-hidden border border-primary-100 dark:border-dusk-700 shadow-sm">
      {replayKeyframes.length >= 2 && (
        <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-primary-100 dark:border-dusk-700 bg-white/90 dark:bg-navy-800/90">
          <span className="text-xs font-medium text-slate dark:text-dusk-300">
            {replayOpen
              ? `Journey replay · ${replayKeyframes.length} stops`
              : `${points.length} mapped ${points.length === 1 ? 'place' : 'places'}`}
          </span>
          <button
            type="button"
            onClick={() => setReplayOpen((open) => !open)}
            aria-pressed={replayOpen}
            className="btn-ghost-sm"
          >
            <Icon name={replayOpen ? 'map' : 'play'} size={15} />
            {replayOpen ? 'Static map' : 'Replay journey'}
          </button>
        </div>
      )}
      <div className={`${replayOpen ? 'h-[340px] sm:h-[420px]' : 'h-[280px] sm:h-[360px]'} relative z-0`}>
        {replayOpen && replayKeyframes.length >= 2 ? (
          <RouteReplayPlayer
            keyframes={replayKeyframes}
            isPublic
            autoPlay
            heightClassName="h-full"
            onClose={() => setReplayOpen(false)}
          />
        ) : (
          <MapContainer
            bounds={bounds}
            scrollWheelZoom={false}
            style={{ height: '100%', width: '100%' }}
            className="z-0"
          >
            <AppTileLayer forceOpenStreetMap />
            <MapUnmountGuard />
            {points.map((location) => (
              <Marker
                key={location.id}
                position={[location.latitude as number, location.longitude as number]}
              >
                <Popup>
                  <div className="text-sm">
                    <strong>{location.name}</strong>
                    {location.category && (
                      <div className="text-xs text-gray-500">{location.category}</div>
                    )}
                  </div>
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        )}
      </div>
    </section>
  );
}

/**
 * `photos` are the tiles of this grid; `sequence` is what the lightbox steps through. The page
 * passes the highlights followed by the other photos to both grids, so arrows move through one
 * continuous order whichever grid was opened.
 */
function PhotoGrid({ photos: tiles, sequence }: { photos: PublicPhoto[]; sequence?: PublicPhoto[] }) {
  const photos = sequence ?? tiles;
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const close = useCallback(() => setLightboxIndex(null), []);
  const step = useCallback(
    (delta: number) => {
      setLightboxIndex((current) => {
        if (current === null) return current;
        return (current + delta + photos.length) % photos.length;
      });
    },
    [photos.length]
  );

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, close, step]);

  if (tiles.length === 0) return null;

  const selected = lightboxIndex !== null ? photos[lightboxIndex] : null;

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-3">
        {tiles.map((photo) => (
          <button
            key={photo.id}
            type="button"
            onClick={() => setLightboxIndex(Math.max(0, photos.findIndex((p) => p.id === photo.id)))}
            className="group relative aspect-square overflow-hidden rounded-xl bg-cream dark:bg-dusk-800 border border-primary-100 dark:border-dusk-700 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:focus:ring-gold"
            aria-label={photo.caption || 'View photo'}
          >
            <img
              src={getFullAssetUrl(photo.thumbnailUrl) ?? undefined}
              alt={photo.caption || ''}
              loading="lazy"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          </button>
        ))}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={close}
        >
          <button
            type="button"
            onClick={close}
            className="absolute top-4 right-4 p-2 text-white/80 hover:text-white leading-none"
            aria-label="Close"
          >
            <Icon name="close" size={24} />
          </button>
          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  step(-1);
                }}
                className="absolute left-2 sm:left-6 p-3 text-white/80 hover:text-white leading-none"
                aria-label="Previous photo"
              >
                <Icon name="chevronLeft" size={32} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  step(1);
                }}
                className="absolute right-2 sm:right-6 p-3 text-white/80 hover:text-white leading-none"
                aria-label="Next photo"
              >
                <Icon name="chevronRight" size={32} />
              </button>
            </>
          )}
          <figure
            className="max-w-full max-h-full flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={getFullAssetUrl(selected.url) ?? undefined}
              alt={selected.caption || ''}
              className="max-w-full max-h-[80vh] object-contain rounded-lg"
            />
            {selected.caption && (
              <figcaption className="text-sm text-white/90 text-center max-w-2xl">
                {selected.caption}
              </figcaption>
            )}
          </figure>
        </div>
      )}
    </>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-2xl font-display font-bold text-charcoal dark:text-white mb-4">{children}</h2>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function PublicTripPage() {
  const { token } = useParams<{ token: string }>();
  const [trip, setTrip] = useState<PublicTrip | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!token) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        setLoadFailed(false);
        setNotFound(false);
        const data = await shareService.getPublicTrip(token);
        if (!cancelled) setTrip(data);
      } catch (error) {
        // A 404 is a dead link; anything else (offline, server trouble) is worth another try.
        if (!cancelled) {
          if (isAxiosError(error) && error.response?.status === 404) {
            setNotFound(true);
          } else {
            setLoadFailed(true);
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  useEffect(() => {
    if (trip) document.title = `${trip.title} — Travel Life`;
    return () => {
      document.title = 'Travel Life';
    };
  }, [trip]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-cream to-parchment dark:from-navy-900 dark:to-navy-800">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 dark:border-gold mx-auto"></div>
          <p className="mt-4 text-slate dark:text-dusk-300">Loading trip…</p>
        </div>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-cream to-parchment dark:from-navy-900 dark:to-navy-800 px-4">
        <div className="text-center max-w-md">
          <h1 className="text-2xl font-display font-bold text-charcoal dark:text-white mb-2">
            Couldn't load this trip
          </h1>
          <p className="text-slate dark:text-dusk-400 mb-4">
            Check your connection and try again.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (notFound || !trip) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-cream to-parchment dark:from-navy-900 dark:to-navy-800 px-4">
        <div className="text-center max-w-md">
          <div className="mb-4 flex justify-center" aria-hidden="true">
            <Icon name="unlink" size={48} />
          </div>
          <h1 className="text-2xl font-display font-bold text-charcoal dark:text-white mb-2">
            Trip not available
          </h1>
          <p className="text-slate dark:text-dusk-400">
            This link doesn't work. The owner may have turned sharing off or replaced the link.
          </p>
          <p className="mt-3 text-slate dark:text-dusk-400">
            Ask whoever sent it for a new link. If you have a Travel Life account, you can sign in to see trips shared with you.
          </p>
          <Link to="/login" className="btn btn-primary mt-5 inline-flex">
            Go to Travel Life
          </Link>
        </div>
      </div>
    );
  }

  const highlights = trip.photos.filter((p) => p.isFavorite);
  const otherPhotos = trip.photos.filter((p) => !p.isFavorite);
  // One order for the lightbox: highlights first, then everything else.
  const photoSequence = [...highlights, ...otherPhotos];
  const hasStory = trip.journalEntries.length > 0 || highlights.length > 0;
  const itinerary = buildItinerary(trip);
  const cityGroups = groupPlacesByCity(trip.locations);
  const startDate = formatDateOnly(trip.startDate);
  const endDate = formatDateOnly(trip.endDate);
  const dateRange =
    startDate && endDate
      ? startDate === endDate
        ? startDate
        : `${startDate} – ${endDate}`
      : startDate ?? endDate;

  return (
    <div className="min-h-screen bg-gradient-to-br from-cream to-parchment dark:from-navy-900 dark:to-navy-800">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Header */}
        <header className="text-center space-y-3">
          {trip.tripTypeEmoji && (
            <div className="text-5xl" aria-hidden="true">
              {trip.tripTypeEmoji}
            </div>
          )}
          <h1 className="text-3xl sm:text-4xl font-display font-bold text-charcoal dark:text-white tracking-tight break-words">
            {trip.title}
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-slate dark:text-dusk-400">
            {dateRange && <span>{dateRange}</span>}
            {trip.tripType && (
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary-100 dark:bg-gold/15 text-primary-800 dark:text-gold">
                {trip.tripType}
              </span>
            )}
          </div>
          {trip.description && (
            <div className="text-left max-w-2xl mx-auto pt-2">
              <MarkdownRenderer content={trip.description} compact />
            </div>
          )}
          {hasStory && token && (
            <Link to={`/share/${token}/story`} className="btn btn-secondary inline-flex mt-2">
              Read the story
            </Link>
          )}
        </header>

        {/* Map */}
        <TripMap trip={trip} />

        {/* Places */}
        {trip.locations.length > 0 && (
          <section aria-label="Places">
            <SectionHeading>Places</SectionHeading>
            {cityGroups ? (
              <div className="space-y-6">
                {cityGroups.map((group) => {
                  const country = group.countryCode ? countryNameFromCode(group.countryCode) : '';
                  const count = `${group.places.length} ${group.places.length === 1 ? 'place' : 'places'}`;
                  return (
                    <div key={group.key}>
                      <h3 className="font-display text-xl font-bold text-charcoal dark:text-white break-words">
                        {group.city ?? OTHER_CITY_LABEL}
                      </h3>
                      <p className="eyebrow text-primary-600 dark:text-gold mb-2">
                        {[country, count].filter(Boolean).join(' · ')}
                      </p>
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {group.places.map((location) => (
                          <PlaceCard key={location.id} location={location} />
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {trip.locations.map((location) => (
                  <PlaceCard key={location.id} location={location} />
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Day-by-day itinerary */}
        {itinerary.length > 0 && (
          <section aria-label="Itinerary">
            <SectionHeading>Itinerary</SectionHeading>
            <div className="space-y-6">
              {itinerary.map((day) => (
                <div key={day.key}>
                  <h3 className="eyebrow text-primary-600 dark:text-gold mb-2">
                    {day.label}
                  </h3>
                  <div className="space-y-2">
                    {day.events.map((event, index) => (
                      <EventCard key={`${day.key}-${index}`} event={event} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Journal */}
        {trip.journalEntries.length > 0 && (
          <section aria-label="Journal">
            <SectionHeading>Journal</SectionHeading>
            <div className="space-y-4">
              {trip.journalEntries.map((entry) => (
                <article
                  key={entry.id}
                  className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-dusk-800 border border-primary-100 dark:border-dusk-700 shadow-sm"
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-2">
                    <h3 className="font-display text-lg font-bold text-charcoal dark:text-white break-words">
                      {entry.title || UNTITLED_JOURNAL_ENTRY}
                    </h3>
                    {entry.date && (
                      <span className="text-sm text-slate dark:text-dusk-400">
                        {formatDateOnly(entry.date)}
                      </span>
                    )}
                    {entry.mood && (
                      <span className="text-sm text-slate dark:text-dusk-400">{entry.mood}</span>
                    )}
                  </div>
                  <MarkdownRenderer content={entry.content} compact />
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Highlights: only photos the owner starred, never auto-picked */}
        {highlights.length > 0 && (
          <section aria-label="Highlights">
            <SectionHeading>Highlights</SectionHeading>
            <PhotoGrid photos={highlights} sequence={photoSequence} />
          </section>
        )}

        {/* The rest: a highlight is not shown a second time here */}
        {otherPhotos.length > 0 && (
          <section aria-label={highlights.length > 0 ? 'More photos' : 'Photos'}>
            <SectionHeading>{highlights.length > 0 ? 'More photos' : 'Photos'}</SectionHeading>
            <PhotoGrid photos={otherPhotos} sequence={photoSequence} />
          </section>
        )}

        <footer className="pt-6 border-t border-primary-100 dark:border-dusk-700 text-center text-sm text-slate dark:text-dusk-400">
          Shared with Travel Life
        </footer>
      </div>
    </div>
  );
}
