import type { ChronicleBlock } from './dayChronicle';
import type { PublicLocation, PublicTrip } from '../services/share.service';
import { haversineKm } from './routePlanner';
import { createTripDayResolver, tripDayShortLabel } from './tripDayNumber';
import { dayKeyInTimezone, formatDateOnly, resolveTimezone } from './timezone';

export type ReplayEntityType = 'activity' | 'transportation' | 'lodging' | 'food' | 'custom';

export interface ReplayKeyframe {
  index: number;
  dayKey: string;
  dayLabel: string;
  title: string;
  subtitle: string | null;
  entityType: ReplayEntityType;
  lat: number;
  lng: number;
  endLat?: number;
  endLng?: number;
  transportType?: string;
  rating?: number | null;
  photoUrl?: string | null;
}

const SAME_SPOT_THRESHOLD_KM = 0.05; // 50 meters
const MAX_ARC_LAT = 85;

function isFiniteCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  );
}

function isSameSpot(aLat: number, aLng: number, bLat: number, bLng: number): boolean {
  return (
    haversineKm({ latitude: aLat, longitude: aLng }, { latitude: bLat, longitude: bLng }) <
    SAME_SPOT_THRESHOLD_KM
  );
}

function isReplayEntity(entityType: ChronicleBlock['entityType']): entityType is ReplayEntityType {
  return (
    entityType === 'activity' ||
    entityType === 'transportation' ||
    entityType === 'lodging' ||
    entityType === 'food' ||
    entityType === 'custom'
  );
}

export function isFlightTransport(transportType?: string): boolean {
  return transportType?.toLowerCase() === 'flight';
}

/**
 * Walks chronological trip days and extracts ordered map keyframes from mapped stops and
 * transportation legs, skipping repeating ongoing-stay blocks and consecutive <50m duplicates.
 */
export function buildReplayKeyframes({
  days,
  blocksByDay,
  getDayLabel,
  photosByDay,
}: {
  days: readonly string[];
  blocksByDay: ReadonlyMap<string, readonly ChronicleBlock[]>;
  getDayLabel: (dayKey: string) => string;
  photosByDay?: ReadonlyMap<string, string>;
}): ReplayKeyframe[] {
  const frames: ReplayKeyframe[] = [];

  for (const dayKey of days) {
    const blocks = blocksByDay.get(dayKey) ?? [];
    const dayLabel = getDayLabel(dayKey);
    const dayPhoto = photosByDay?.get(dayKey) ?? null;

    for (const block of blocks) {
      if (!isReplayEntity(block.entityType)) continue;
      if (block.stayRole === 'staying') continue;

      // A point whose place is hidden from the map counts as absent: skip the stop, or use only
      // the visible end of a transport leg.
      const startPt = block.pointHidden ? null : block.point;
      const endPt = block.endPointHidden ? null : block.endPoint;

      let lat: number | null = null;
      let lng: number | null = null;
      let endLat: number | undefined;
      let endLng: number | undefined;

      if (startPt && isFiniteCoord(startPt.latitude, startPt.longitude)) {
        lat = startPt.latitude;
        lng = startPt.longitude;
        if (
          block.entityType === 'transportation' &&
          endPt &&
          isFiniteCoord(endPt.latitude, endPt.longitude) &&
          !isSameSpot(startPt.latitude, startPt.longitude, endPt.latitude, endPt.longitude)
        ) {
          endLat = endPt.latitude;
          endLng = endPt.longitude;
        }
      } else if (endPt && isFiniteCoord(endPt.latitude, endPt.longitude)) {
        lat = endPt.latitude;
        lng = endPt.longitude;
      }

      if (lat === null || lng === null) continue;

      const prev = frames[frames.length - 1];
      if (prev && endLat === undefined && endLng === undefined) {
        const prevEndLat = prev.endLat ?? prev.lat;
        const prevEndLng = prev.endLng ?? prev.lng;
        if (isSameSpot(prevEndLat, prevEndLng, lat, lng)) {
          continue;
        }
      }

      frames.push({
        index: frames.length,
        dayKey,
        dayLabel,
        title: block.title,
        subtitle: block.subtitle,
        entityType: block.entityType,
        lat,
        lng,
        ...(endLat !== undefined && endLng !== undefined ? { endLat, endLng } : {}),
        ...(block.entityType === 'transportation' && block.raw?.transportType
          ? { transportType: block.raw.transportType }
          : {}),
        rating: block.rating ?? null,
        photoUrl: dayPhoto,
      });
    }
  }

  return frames;
}

/**
 * Builds keyframes exclusively from the public share payload (`PublicTrip`), never reading
 * or exposing private ratings, costs, or booking fields.
 */
export function buildPublicReplayKeyframes(trip: PublicTrip): ReplayKeyframe[] {
  const mappableLocations = trip.locations.filter(
    (loc): loc is PublicLocation & { latitude: number; longitude: number } =>
      !loc.excludeFromMap && isFiniteCoord(loc.latitude, loc.longitude)
  );
  if (mappableLocations.length === 0) return [];

  const locationById = new Map<number, PublicLocation & { latitude: number; longitude: number }>();
  const locationByName = new Map<string, PublicLocation & { latitude: number; longitude: number }>();
  for (const loc of mappableLocations) {
    locationById.set(loc.id, loc);
    const key = loc.name.trim().toLowerCase();
    if (key && !locationByName.has(key)) {
      locationByName.set(key, loc);
    }
  }

  // Finds the mappable place an item points at. A payload that carries ids is matched by id only:
  // a linked place that is hidden or has no coordinates yields no stop, and a missing link (null)
  // never borrows a same-named place. Names are only for an older cached payload with no ids.
  const findLocation = (id: number | null | undefined, name: string | null | undefined) => {
    if (id !== undefined) return id === null ? undefined : locationById.get(id);
    return name ? locationByName.get(name.trim().toLowerCase()) : undefined;
  };

  const tripTz = resolveTimezone(trip.timezone);
  const photoByDay = new Map<string, string>();
  const favoriteByDay = new Set<string>();
  for (const photo of trip.photos) {
    const dayKey = photo.takenAt ? dayKeyInTimezone(photo.takenAt, tripTz) : null;
    if (!dayKey) continue;
    const url = photo.thumbnailUrl || photo.url;
    if (!url) continue;
    if (!photoByDay.has(dayKey) || (photo.isFavorite && !favoriteByDay.has(dayKey))) {
      photoByDay.set(dayKey, url);
      if (photo.isFavorite) favoriteByDay.add(dayKey);
    }
  }

  interface Candidate {
    dayKey: string;
    /** Instant used to order timed items within their day; null for items with no clock time. */
    ms: number | null;
    /** 0 for an item, 1 for a meal that rides along with its linked activity. */
    tie: number;
    seq: number;
    title: string;
    subtitle: string | null;
    entityType: ReplayEntityType;
    lat: number;
    lng: number;
    endLat?: number;
    endLng?: number;
    transportType?: string;
  }

  const candidates: Candidate[] = [];
  const parseMs = (iso: string | null | undefined): number | null => {
    if (!iso) return null;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? ms : null;
  };
  const addCandidate = (item: Omit<Candidate, 'seq'>) =>
    candidates.push({ ...item, seq: candidates.length });

  for (const activity of trip.activities) {
    const loc = findLocation(activity.locationId, activity.locationName);
    if (!loc) continue;
    const tz = resolveTimezone(activity.timezone, tripTz);
    const dayKey = activity.startTime ? dayKeyInTimezone(activity.startTime, tz) : null;
    if (!dayKey) continue;
    addCandidate({
      dayKey,
      ms: parseMs(activity.startTime),
      tie: 0,
      title: activity.name,
      subtitle: activity.category || loc.city || loc.name,
      entityType: 'activity',
      lat: loc.latitude,
      lng: loc.longitude,
    });
  }

  for (const leg of trip.transportation) {
    const fromLoc = findLocation(leg.fromLocationId, leg.from);
    const toLoc = findLocation(leg.toLocationId, leg.to);
    if (!fromLoc && !toLoc) continue;
    const tz = resolveTimezone(leg.startTimezone, tripTz);
    const dayKey = leg.scheduledStart ? dayKeyInTimezone(leg.scheduledStart, tz) : null;
    if (!dayKey) continue;

    const startLoc = fromLoc ?? toLoc!;
    const hasLeg = Boolean(
      fromLoc &&
        toLoc &&
        !isSameSpot(fromLoc.latitude, fromLoc.longitude, toLoc.latitude, toLoc.longitude)
    );
    const title =
      leg.from && leg.to
        ? `${leg.from} → ${leg.to}`
        : leg.from || leg.to || leg.type;

    addCandidate({
      dayKey,
      ms: parseMs(leg.scheduledStart),
      tie: 0,
      title,
      subtitle: [leg.carrier, leg.vehicleNumber].filter(Boolean).join(' ') || leg.type,
      entityType: 'transportation',
      lat: startLoc.latitude,
      lng: startLoc.longitude,
      ...(hasLeg ? { endLat: toLoc!.latitude, endLng: toLoc!.longitude } : {}),
      transportType: leg.type,
    });
  }

  // A meal sits on its own date, else on the day of the activity it is linked to (as in the
  // itinerary). Only a meal on its linked activity's day takes that activity's clock time.
  const activityById = new Map(trip.activities.map((activity) => [activity.id, activity]));
  for (const meal of trip.meals ?? []) {
    const loc = findLocation(meal.locationId, meal.locationName);
    if (!loc) continue;
    const linked = meal.activityId != null ? activityById.get(meal.activityId) : undefined;
    const linkedTz = resolveTimezone(linked?.timezone, tripTz);
    const linkedDay = linked ? dayKeyInTimezone(linked.startTime, linkedTz) : null;
    const dayKey = meal.date ? meal.date.slice(0, 10) : linkedDay;
    if (!dayKey) continue;
    const onLinkedDay = linkedDay !== null && linkedDay === dayKey;
    addCandidate({
      dayKey,
      ms: onLinkedDay ? parseMs(linked?.startTime) : null,
      tie: 1,
      title: meal.restaurantName || meal.dish,
      subtitle: meal.restaurantName && meal.dish ? meal.dish : loc.name,
      entityType: 'food',
      lat: loc.latitude,
      lng: loc.longitude,
    });
  }

  for (const custom of trip.customItems ?? []) {
    const loc = findLocation(custom.locationId, custom.locationName);
    if (!loc) continue;
    const tz = resolveTimezone(custom.timezone, tripTz);
    const dayKey = custom.startTime ? dayKeyInTimezone(custom.startTime, tz) : null;
    if (!dayKey) continue;
    addCandidate({
      dayKey,
      ms: parseMs(custom.startTime),
      tie: 0,
      title: custom.name,
      subtitle: custom.type || loc.name,
      entityType: 'custom',
      lat: loc.latitude,
      lng: loc.longitude,
    });
  }

  // Day first (each item is filed on the calendar day of its own timezone, so a flight that
  // crosses the date line still lands between the days either side of it), then clock time
  // within the day. Items with no clock time go last in their day.
  candidates.sort((a, b) => {
    if (a.dayKey !== b.dayKey) return a.dayKey < b.dayKey ? -1 : 1;
    if (a.ms !== null && b.ms !== null) {
      return a.ms - b.ms || a.tie - b.tie || a.seq - b.seq;
    }
    if (a.ms !== null) return -1;
    if (b.ms !== null) return 1;
    return a.seq - b.seq;
  });

  const uniqueDays = Array.from(new Set(candidates.map((c) => c.dayKey))).sort();
  const resolveDay = createTripDayResolver(trip.startDate, trip.endDate, uniqueDays);
  const labelForDay = (dayKey: string) => {
    const info = resolveDay(dayKey);
    return info.position === 'in-trip' && info.number !== null
      ? tripDayShortLabel(info)
      : formatDateOnly(dayKey) || dayKey;
  };

  const frames: ReplayKeyframe[] = [];
  for (const item of candidates) {
    const prev = frames[frames.length - 1];
    if (prev && item.endLat === undefined && item.endLng === undefined) {
      const prevEndLat = prev.endLat ?? prev.lat;
      const prevEndLng = prev.endLng ?? prev.lng;
      if (isSameSpot(prevEndLat, prevEndLng, item.lat, item.lng)) {
        continue;
      }
    }
    frames.push({
      index: frames.length,
      dayKey: item.dayKey,
      dayLabel: labelForDay(item.dayKey),
      title: item.title,
      subtitle: item.subtitle,
      entityType: item.entityType,
      lat: item.lat,
      lng: item.lng,
      ...(item.endLat !== undefined && item.endLng !== undefined
        ? { endLat: item.endLat, endLng: item.endLng }
        : {}),
      ...(item.transportType ? { transportType: item.transportType } : {}),
      rating: null,
      photoUrl: photoByDay.get(item.dayKey) ?? null,
    });
  }

  if (frames.length >= 2) return frames;

  // Fallback: public locations ordered by firstDate (preserving share route order)
  const orderedLocations = [...mappableLocations].sort((a, b) => {
    if (a.firstDate && b.firstDate) return a.firstDate.localeCompare(b.firstDate);
    if (a.firstDate) return -1;
    if (b.firstDate) return 1;
    return 0;
  });

  return orderedLocations.map((loc, idx) => {
    // firstDate is an instant: file it on the trip's calendar day, not the UTC one.
    const firstDay = loc.firstDate ? dayKeyInTimezone(loc.firstDate, tripTz) : null;
    const dayKey = firstDay ?? `stop-${idx + 1}`;
    const dayLabel = firstDay ? labelForDay(firstDay) : `Stop ${idx + 1}`;
    return {
      index: idx,
      dayKey,
      dayLabel,
      title: loc.name,
      subtitle: [loc.city, loc.category].filter(Boolean).join(' · ') || null,
      entityType: 'activity',
      lat: loc.latitude,
      lng: loc.longitude,
      rating: null,
      photoUrl: firstDay ? photoByDay.get(dayKey) ?? null : null,
    };
  });
}

/**
 * Returns `toLng` shifted by multiples of 360 so `|result - fromLng| <= 180`,
 * ensuring trans-Pacific / antimeridian routes take the short way round.
 */
export function shortestEndLng(fromLng: number, toLng: number): number {
  let dLng = toLng - fromLng;
  if (!Number.isFinite(dLng)) return toLng;
  while (dLng > 180) dLng -= 360;
  while (dLng < -180) dLng += 360;
  return fromLng + dLng;
}

function getArcControlPoint(from: [number, number], to: [number, number]): [number, number] {
  const endLng = shortestEndLng(from[1], to[1]);
  const dLat = to[0] - from[0];
  const dLng = endLng - from[1];
  const dist = Math.hypot(dLat, dLng);
  if (dist < 1e-6) return from;

  let nx = -dLng / dist;
  let ny = dLat / dist;
  // Bow poleward: toward the north in the northern hemisphere, the south in the southern one.
  const poleward = from[0] + to[0] < 0 ? -1 : 1;
  if (nx * poleward < 0) {
    nx = -nx;
    ny = -ny;
  }
  const bulge = Math.min(18, dist * 0.22);
  // Keep the control point inside the map's latitude limit (Web Mercator stops near 85 degrees).
  const ctrlLat = Math.max(-MAX_ARC_LAT, Math.min(MAX_ARC_LAT, (from[0] + to[0]) / 2 + nx * bulge));
  return [ctrlLat, (from[1] + endLng) / 2 + ny * bulge];
}

/**
 * Interpolates a position along a segment `[from, to]` for `t in [0, 1]`.
 * When `curved` is true (flight legs), follows a quadratic Bezier arc bowing poleward.
 */
export function interpolateReplayPoint(
  from: [number, number],
  to: [number, number],
  t: number,
  curved: boolean
): [number, number] {
  const u = Math.max(0, Math.min(1, t));
  const endLng = shortestEndLng(from[1], to[1]);
  if (!curved) {
    return [from[0] + (to[0] - from[0]) * u, from[1] + (endLng - from[1]) * u];
  }
  const ctrl = getArcControlPoint(from, to);
  const inv = 1 - u;
  return [
    inv * inv * from[0] + 2 * inv * u * ctrl[0] + u * u * to[0],
    inv * inv * from[1] + 2 * inv * u * ctrl[1] + u * u * endLng,
  ];
}

/** Samples points along a segment so polyline geometry matches `interpolateReplayPoint`. */
export function buildSegmentPolyline(
  from: [number, number],
  to: [number, number],
  curved: boolean,
  steps = 24
): [number, number][] {
  if (!curved) return [from, [to[0], shortestEndLng(from[1], to[1])]];
  const count = Math.max(2, steps);
  const pts: [number, number][] = [];
  for (let i = 0; i <= count; i++) {
    pts.push(interpolateReplayPoint(from, to, i / count, true));
  }
  return pts;
}

export const interpolatePosition = interpolateReplayPoint;
export const buildArcPoints = buildSegmentPolyline;
