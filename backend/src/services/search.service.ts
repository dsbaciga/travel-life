import prisma from '../config/database';
import { GlobalSearchQuery, SearchResult } from '../types/search.types';
import { convertDecimals } from '../services/_shared/decimalConversion';
import { getUserTimezone, resolveTimezone } from './_shared/timezoneResolution';

/**
 * Trips the search may look inside: the ones the user owns, the same rule the
 * trip search itself uses. Every per-trip type filters through this.
 */
const ownTrip = (userId: number) => ({ trip: { userId } });

/** Trip fields the item results need for their title line and date zone. */
const tripSelect = { select: { title: true, timezone: true } } as const;
const placeSelect = { select: { city: true, name: true } } as const;

const icontains = (q: string) => ({ contains: q, mode: 'insensitive' as const });

/** "Mar 4, 2026" in the given zone; date-only columns pass 'UTC'. Never throws. */
function formatDay(date: Date | null | undefined, timeZone: string): string | undefined {
  if (!date) return undefined;
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone,
    }).format(date);
  } catch {
    return undefined;
  }
}

const joinParts = (...parts: Array<string | null | undefined>): string | undefined =>
  parts.filter((part): part is string => Boolean(part && part.trim())).join(' · ') || undefined;

/**
 * `/trips/:id?item=<type>-<id>`: opens the item in the trip page's Chronicle. No `day` is added: the
 * Chronicle finds the item's day itself, so the link does not depend on a time zone worked out here.
 */
const itemUrl = (tripId: number, type: string, id: number) =>
  `/trips/${tripId}?item=${type}-${id}`;

export class SearchService {
  async globalSearch(userId: number, query: GlobalSearchQuery) {
    const { q, type, limit: limitStr } = query;
    const limit = parseInt(limitStr);

    // When searching all types, fetch proportionally from each to avoid over-fetching
    // We fetch slightly more per type to handle uneven distribution
    const entityTypes = [
      'trip', 'location', 'journal', 'photo', 'trip-series',
      'activity', 'transportation', 'lodging', 'custom', 'food', 'expense',
    ];
    const perTypeLimit = type === 'all'
      ? Math.ceil(limit / entityTypes.length) + 2  // +2 buffer for uneven distribution
      : limit;

    // Build array of query promises based on requested type(s)
    // Execute all queries in parallel for better performance
    const queryPromises: Promise<SearchResult[]>[] = [];
    const wants = (t: string) => type === 'all' || type === t;

    // Dates show in the item's own zone, then its trip's, then the user's.
    // The user's zone is read once, and only when an item type needs it.
    let userTzPromise: Promise<string | null> | undefined;
    const zoneFor = async (...candidates: Array<string | null | undefined>) => {
      if (candidates.some((c) => c?.trim())) return resolveTimezone(...candidates);
      userTzPromise ??= getUserTimezone(userId).catch(() => null);
      return resolveTimezone(...candidates, await userTzPromise);
    };

    // Search for trips
    if (wants('trip')) {
      queryPromises.push(
        prisma.trip.findMany({
          where: {
            userId,
            OR: [
              { title: icontains(q) },
              { description: icontains(q) },
              { tripType: icontains(q) },
            ],
          },
          take: perTypeLimit,
          orderBy: { updatedAt: 'desc' },
        }).then((trips) =>
          trips.map((trip) => ({
            id: trip.id,
            type: 'trip' as const,
            title: trip.title,
            subtitle: [trip.status, trip.tripType].filter(Boolean).join(' · '),
            url: `/trips/${trip.id}`,
            date: trip.startDate?.toISOString(),
          }))
        )
      );
    }

    // Search for locations
    if (wants('location')) {
      queryPromises.push(
        prisma.location.findMany({
          where: {
            ...ownTrip(userId),
            OR: [
              { name: icontains(q) },
              { address: icontains(q) },
              { city: icontains(q) },
              { notes: icontains(q) },
            ],
          },
          take: perTypeLimit,
          include: { trip: tripSelect },
          orderBy: { updatedAt: 'desc' },
        }).then((locations) =>
          locations.map((loc) => ({
            id: loc.id,
            type: 'location' as const,
            tripId: loc.tripId,
            tripTitle: loc.trip.title,
            title: loc.name,
            subtitle: loc.city ?? undefined,
            url: `/trips/${loc.tripId}?view=places&place=${loc.id}`,
            date: loc.visitDatetime?.toISOString(),
          }))
        )
      );
    }

    // Search for journal entries
    if (wants('journal')) {
      queryPromises.push(
        prisma.journalEntry.findMany({
          where: {
            ...ownTrip(userId),
            OR: [
              { title: icontains(q) },
              { content: icontains(q) },
            ],
          },
          take: perTypeLimit,
          include: { trip: tripSelect },
          orderBy: { updatedAt: 'desc' },
        }).then((journals) =>
          journals.map((journal) => ({
            id: journal.id,
            type: 'journal' as const,
            tripId: journal.tripId,
            tripTitle: journal.trip.title,
            title: journal.title || 'Untitled Journal Entry',
            // JournalEntry.date is a calendar day.
            subtitle: formatDay(journal.date, 'UTC'),
            url: itemUrl(journal.tripId, 'journal', journal.id),
            date: journal.date?.toISOString(),
          }))
        )
      );
    }

    // Search for photos
    if (wants('photo')) {
      queryPromises.push(
        prisma.photo.findMany({
          where: {
            ...ownTrip(userId),
            caption: icontains(q),
          },
          take: perTypeLimit,
          include: { trip: tripSelect },
          orderBy: { updatedAt: 'desc' },
        }).then((photos) =>
          Promise.all(photos.map(async (photo) => ({
            id: photo.id,
            type: 'photo' as const,
            tripId: photo.tripId,
            tripTitle: photo.trip.title,
            title: photo.caption || 'Unnamed Photo',
            subtitle: formatDay(photo.takenAt, await zoneFor(photo.trip.timezone)),
            // Opens the trip's photos tab with this photo in the lightbox.
            url: `/trips/${photo.tripId}?view=photos&photo=${photo.id}`,
            thumbnail: photo.thumbnailPath || photo.localPath || undefined,
            date: photo.takenAt?.toISOString(),
          })))
        )
      );
    }

    // Search for trip series
    if (wants('trip-series')) {
      queryPromises.push(
        prisma.tripSeries.findMany({
          where: {
            userId,
            OR: [
              { name: icontains(q) },
              { description: icontains(q) },
            ],
          },
          take: perTypeLimit,
          include: {
            _count: { select: { trips: true } },
          },
          orderBy: { updatedAt: 'desc' },
        }).then((series) =>
          series.map((s) => ({
            id: s.id,
            type: 'trip-series' as const,
            title: s.name,
            subtitle: `${s._count.trips} trip${s._count.trips !== 1 ? 's' : ''}`,
            url: `/trip-series/${s.id}`,
            date: s.updatedAt?.toISOString(),
          }))
        )
      );
    }

    // Activities
    if (wants('activity')) {
      queryPromises.push(
        prisma.activity.findMany({
          where: {
            ...ownTrip(userId),
            OR: [{ name: icontains(q) }, { bookingReference: icontains(q) }],
          },
          take: perTypeLimit,
          include: { trip: tripSelect, location: placeSelect },
          orderBy: { updatedAt: 'desc' },
        }).then((rows) =>
          Promise.all(rows.map(async (row) => ({
            id: row.id,
            type: 'activity' as const,
            tripId: row.tripId,
            tripTitle: row.trip.title,
            title: row.name,
            subtitle: joinParts(
              formatDay(row.startTime, await zoneFor(row.timezone, row.trip.timezone)),
              row.location?.city,
            ),
            url: itemUrl(row.tripId, 'activity', row.id),
            date: row.startTime?.toISOString(),
          })))
        )
      );
    }

    // Transportation: from/to text, carrier, flight or vehicle number, confirmation
    if (wants('transportation')) {
      queryPromises.push(
        prisma.transportation.findMany({
          where: {
            ...ownTrip(userId),
            OR: [
              { startLocationText: icontains(q) },
              { endLocationText: icontains(q) },
              { company: icontains(q) },
              { referenceNumber: icontains(q) },
              { bookingReference: icontains(q) },
            ],
          },
          take: perTypeLimit,
          include: { trip: tripSelect },
          orderBy: { updatedAt: 'desc' },
        }).then((rows) =>
          Promise.all(rows.map(async (row) => ({
            id: row.id,
            type: 'transportation' as const,
            tripId: row.tripId,
            tripTitle: row.trip.title,
            title: row.startLocationText && row.endLocationText
              ? `${row.startLocationText} → ${row.endLocationText}`
              : row.startLocationText || row.endLocationText || row.type,
            subtitle: joinParts(
              formatDay(row.scheduledStart, await zoneFor(row.startTimezone, row.trip.timezone)),
              row.type,
              row.company,
              row.referenceNumber,
            ),
            url: itemUrl(row.tripId, 'transportation', row.id),
            date: row.scheduledStart?.toISOString(),
          })))
        )
      );
    }

    // Lodging
    if (wants('lodging')) {
      queryPromises.push(
        prisma.lodging.findMany({
          where: {
            ...ownTrip(userId),
            OR: [{ name: icontains(q) }, { confirmationNumber: icontains(q) }],
          },
          take: perTypeLimit,
          include: { trip: tripSelect, location: placeSelect },
          orderBy: { updatedAt: 'desc' },
        }).then((rows) =>
          Promise.all(rows.map(async (row) => ({
            id: row.id,
            type: 'lodging' as const,
            tripId: row.tripId,
            tripTitle: row.trip.title,
            title: row.name,
            subtitle: joinParts(
              formatDay(row.checkInDate, await zoneFor(row.timezone, row.trip.timezone)),
              row.location?.city,
            ),
            url: itemUrl(row.tripId, 'lodging', row.id),
            date: row.checkInDate?.toISOString(),
          })))
        )
      );
    }

    // Custom items
    if (wants('custom')) {
      queryPromises.push(
        prisma.customItem.findMany({
          where: {
            ...ownTrip(userId),
            OR: [{ name: icontains(q) }, { confirmationNumber: icontains(q) }],
          },
          take: perTypeLimit,
          include: { trip: tripSelect, location: placeSelect },
          orderBy: { updatedAt: 'desc' },
        }).then((rows) =>
          Promise.all(rows.map(async (row) => ({
            id: row.id,
            type: 'custom' as const,
            tripId: row.tripId,
            tripTitle: row.trip.title,
            title: row.name,
            subtitle: joinParts(
              formatDay(row.startTime, await zoneFor(row.timezone, row.trip.timezone)),
              row.location?.city,
            ),
            url: itemUrl(row.tripId, 'custom', row.id),
            date: row.startTime?.toISOString(),
          })))
        )
      );
    }

    // Food log entries
    if (wants('food')) {
      queryPromises.push(
        prisma.foodLogEntry.findMany({
          where: {
            ...ownTrip(userId),
            OR: [{ restaurantName: icontains(q) }, { dish: icontains(q) }],
          },
          take: perTypeLimit,
          include: { trip: tripSelect, location: placeSelect },
          orderBy: { updatedAt: 'desc' },
        }).then((rows) =>
          rows.map((row) => ({
            id: row.id,
            type: 'food' as const,
            tripId: row.tripId,
            tripTitle: row.trip.title,
            title: row.restaurantName,
            // @db.Date column: a calendar day, so format it as UTC.
            subtitle: joinParts(row.dish, formatDay(row.date, 'UTC'), row.location?.city),
            url: itemUrl(row.tripId, 'food', row.id),
            date: row.date?.toISOString(),
          }))
        )
      );
    }

    // Expenses
    if (wants('expense')) {
      queryPromises.push(
        prisma.tripExpense.findMany({
          where: { ...ownTrip(userId), description: icontains(q) },
          take: perTypeLimit,
          include: { trip: tripSelect },
          orderBy: { updatedAt: 'desc' },
        }).then((rows) =>
          rows.map((row) => ({
            id: row.id,
            type: 'expense' as const,
            tripId: row.tripId,
            tripTitle: row.trip.title,
            title: row.description,
            subtitle: formatDay(row.date, 'UTC'),
            url: itemUrl(row.tripId, 'expense', row.id),
            date: row.date?.toISOString(),
          }))
        )
      );
    }

    // Execute all queries in parallel and flatten results
    const resultArrays = await Promise.all(queryPromises);
    const results = resultArrays.flat();

    // Sort results by date (if available) or byUpdatedAt (implicitly handled by database queries per entity)
    // For a truly global search, we might want to sort combined results by some timestamp
    const sortedResults = results.sort((a, b) => {
      const dateA = a.date ? new Date(a.date).getTime() : 0;
      const dateB = b.date ? new Date(b.date).getTime() : 0;
      return dateB - dateA;
    }).slice(0, limit);

    return {
      results: convertDecimals(sortedResults),
      total: sortedResults.length,
    };
  }
}

export default new SearchService();
