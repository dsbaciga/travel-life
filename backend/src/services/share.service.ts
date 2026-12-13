import crypto from 'crypto';
import path from 'path';
import prisma from '../config/database';
import { config } from '../config';
import { AppError } from '../errors/errors';
import type { SharePreviewData } from '../http/sharePreviewPage';

/**
 * Share service — public trip sharing via unguessable share links.
 *
 * A trip owner can generate a share token (32 random bytes, hex-encoded) that
 * makes a SANITIZED, read-only view of the trip available to anyone with the
 * link — no authentication required.
 *
 * Design decisions:
 * - Disabling sharing keeps the token but sets shareEnabled=false, so
 *   re-enabling restores the same URL. Use rotate for a brand-new URL.
 * - The public payload is built explicitly field-by-field. Raw Prisma objects
 *   are NEVER spread into the response, so confirmation numbers, costs,
 *   booking references, seat numbers, and Immich data cannot leak.
 * - Only LOCAL photos are exposed (Immich assets require authenticated
 *   proxying). Photo binaries are streamed through a token-scoped public
 *   endpoint because the /uploads static route requires authentication.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ShareInfo {
  shareEnabled: boolean;
  shareToken: string | null;
  /** Frontend route path for the share link (no origin). */
  sharePath: string | null;
}

export interface PublicLocation {
  id: number;
  name: string;
  category: string | null;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  excludeFromMap: boolean;
  /** The city the place sits in (null when unknown). Used to group places by city. */
  city: string | null;
  /** ISO 3166-1 alpha-2 country code, only when a city is known. */
  countryCode: string | null;
  /**
   * Earliest dated item at this place (ISO), or null. Orders cities the way the trip reached
   * them, as the by-city view does. Never the place's address.
   */
  firstDate: string | null;
}

export interface PublicActivity {
  id: number;
  name: string;
  category: string | null;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  timezone: string | null;
  locationName: string | null;
  /** Id of the place in `locations`, or null when unlinked. Lets clients tell same-named places apart. */
  locationId: number | null;
  notes: string | null;
}

export interface PublicTransportation {
  id: number;
  type: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  startTimezone: string | null;
  endTimezone: string | null;
  from: string | null;
  to: string | null;
  /** Ids of the places in `locations` the leg starts and ends at, or null when unlinked. */
  fromLocationId: number | null;
  toLocationId: number | null;
  /** Carrier or company, e.g. "TAP Air Portugal". */
  carrier: string | null;
  /** Flight, train or vehicle number, e.g. "TP 123". NOT a confirmation or booking number. */
  vehicleNumber: string | null;
}

export interface PublicCustomItem {
  id: number;
  name: string;
  /** The custom item type's name (e.g. "Concert"), or null when untyped. */
  type: string | null;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  timezone: string | null;
  locationName: string | null;
  /** Id of the place in `locations`, or null when unlinked. */
  locationId: number | null;
}

export interface PublicMeal {
  id: number;
  restaurantName: string;
  dish: string;
  /** Calendar day (YYYY-MM-DD), or null: clients then use the linked activity's day. */
  date: string | null;
  activityId: number | null;
  locationName: string | null;
  /** Id of the place in `locations`, or null when unlinked. */
  locationId: number | null;
}

export interface PublicLodging {
  id: number;
  name: string;
  type: string;
  checkInDate: string;
  checkOutDate: string;
  timezone: string | null;
}

export interface PublicJournalEntry {
  id: number;
  title: string | null;
  content: string;
  date: string | null;
  entryType: string;
  mood: string | null;
}

export interface PublicPhoto {
  id: number;
  caption: string | null;
  takenAt: string | null;
  /** Starred by the owner; the favorites form the trip's highlight set. */
  isFavorite: boolean;
  /** API path that streams the full-size image (token-scoped, unauthenticated). */
  url: string;
  /** API path that streams the thumbnail (falls back to the full image). */
  thumbnailUrl: string;
}

export interface PublicTripPayload {
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  timezone: string | null;
  tripType: string | null;
  tripTypeEmoji: string | null;
  locations: PublicLocation[];
  activities: PublicActivity[];
  transportation: PublicTransportation[];
  lodging: PublicLodging[];
  customItems: PublicCustomItem[];
  meals: PublicMeal[];
  journalEntries: PublicJournalEntry[];
  photos: PublicPhoto[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const generateShareToken = (): string => crypto.randomBytes(32).toString('hex');

const toShareInfo = (trip: { shareEnabled: boolean; shareToken: string | null }): ShareInfo => ({
  shareEnabled: trip.shareEnabled,
  shareToken: trip.shareToken,
  sharePath: trip.shareToken ? `/share/${trip.shareToken}` : null,
});

const toIso = (value: Date | null): string | null => (value ? value.toISOString() : null);

const toNumberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

/** Origin of the app as written in FRONTEND_URL, without a trailing slash. */
const appOrigin = (): string => config.frontendUrl.replace(/\/+$/, '');

/** Owner-only guard: the trip must exist AND belong to the user. */
const requireOwnedTrip = async (userId: number, tripId: number) => {
  const trip = await prisma.trip.findFirst({
    where: { id: tripId, userId },
    select: { id: true, shareToken: true, shareEnabled: true },
  });

  if (!trip) {
    throw new AppError("We couldn't find that trip, or you don't have permission to manage sharing.", 404);
  }

  return trip;
};

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

class ShareService {
  /**
   * Enable sharing for a trip (owner only). Generates a token on first use;
   * re-enabling after a disable reuses the existing token.
   */
  async enableShare(userId: number, tripId: number): Promise<ShareInfo> {
    const trip = await requireOwnedTrip(userId, tripId);

    const updated = await prisma.trip.update({
      where: { id: trip.id },
      data: {
        shareToken: trip.shareToken ?? generateShareToken(),
        shareEnabled: true,
      },
      select: { shareToken: true, shareEnabled: true },
    });

    return toShareInfo(updated);
  }

  /**
   * Rotate the share token (owner only). The old link stops working
   * immediately; sharing stays enabled with the new token.
   */
  async rotateShareToken(userId: number, tripId: number): Promise<ShareInfo> {
    const trip = await requireOwnedTrip(userId, tripId);

    const updated = await prisma.trip.update({
      where: { id: trip.id },
      data: {
        shareToken: generateShareToken(),
        shareEnabled: true,
      },
      select: { shareToken: true, shareEnabled: true },
    });

    return toShareInfo(updated);
  }

  /**
   * Disable sharing (owner only). The token is KEPT (not nulled) so that
   * re-enabling restores the same URL; the public endpoint 404s while
   * shareEnabled is false. Rotate to invalidate the URL permanently.
   */
  async disableShare(userId: number, tripId: number): Promise<ShareInfo> {
    const trip = await requireOwnedTrip(userId, tripId);

    const updated = await prisma.trip.update({
      where: { id: trip.id },
      data: { shareEnabled: false },
      select: { shareToken: true, shareEnabled: true },
    });

    return toShareInfo(updated);
  }

  /**
   * Public, unauthenticated trip view. 404s unless a trip has this exact
   * token AND sharing is currently enabled.
   *
   * SECURITY: every field in the returned payload is copied explicitly.
   * Excluded on purpose: costs/currency, confirmation numbers, booking
   * references/URLs, seat numbers, companion/collaborator data, addresses of
   * lodging and places, meal ratings and notes, custom item notes, links and
   * confirmation numbers, Immich photos, and any user account information.
   *
   * There are no per-section share options: a share exposes the whole itinerary.
   * Custom items and meals ride with it (same exposure as activities), and a
   * disabled or rotated share 404s before any of it is read.
   */
  async getPublicTrip(token: string): Promise<PublicTripPayload> {
    const trip = await prisma.trip.findFirst({
      where: { shareToken: token, shareEnabled: true },
      select: {
        title: true,
        description: true,
        startDate: true,
        endDate: true,
        timezone: true,
        tripType: true,
        tripTypeEmoji: true,
        locations: {
          select: {
            id: true,
            name: true,
            city: true,
            countryCode: true,
            latitude: true,
            longitude: true,
            notes: true,
            excludeFromMap: true,
            category: { select: { name: true } },
          },
          orderBy: [{ visitDatetime: 'asc' }, { id: 'asc' }],
        },
        activities: {
          select: {
            id: true,
            name: true,
            category: true,
            allDay: true,
            startTime: true,
            endTime: true,
            timezone: true,
            locationId: true,
            notes: true,
          },
          orderBy: [{ startTime: 'asc' }, { id: 'asc' }],
        },
        transportation: {
          select: {
            id: true,
            type: true,
            scheduledStart: true,
            scheduledEnd: true,
            startTimezone: true,
            endTimezone: true,
            startLocationId: true,
            endLocationId: true,
            startLocationText: true,
            endLocationText: true,
            company: true,
            referenceNumber: true,
            startLocation: { select: { name: true } },
            endLocation: { select: { name: true } },
          },
          orderBy: [{ scheduledStart: 'asc' }, { id: 'asc' }],
        },
        lodging: {
          select: {
            id: true,
            name: true,
            type: true,
            checkInDate: true,
            checkOutDate: true,
            timezone: true,
            locationId: true,
          },
          orderBy: [{ checkInDate: 'asc' }, { id: 'asc' }],
        },
        customItems: {
          select: {
            id: true,
            name: true,
            allDay: true,
            startTime: true,
            endTime: true,
            timezone: true,
            locationId: true,
            type: { select: { name: true } },
          },
          orderBy: [{ startTime: 'asc' }, { id: 'asc' }],
        },
        foodLogEntries: {
          select: {
            id: true,
            restaurantName: true,
            dish: true,
            date: true,
            activityId: true,
            locationId: true,
          },
          orderBy: [{ date: 'asc' }, { id: 'asc' }],
        },
        journalEntries: {
          select: {
            id: true,
            title: true,
            content: true,
            date: true,
            entryType: true,
            mood: true,
            locationId: true,
          },
          orderBy: [{ date: 'asc' }, { id: 'asc' }],
        },
        photos: {
          where: { source: { in: ['local', 'google_photos'] }, mediaType: 'image' },
          select: {
            id: true,
            caption: true,
            takenAt: true,
            isFavorite: true,
            localPath: true,
            thumbnailPath: true,
          },
          orderBy: [{ takenAt: 'asc' }, { id: 'asc' }],
        },
      },
    });

    if (!trip) {
      throw new AppError("We couldn't find that shared trip.", 404);
    }

    // Activity -> location name, from the activity's own locationId
    const locationNameById = new Map<number, string>();
    for (const location of trip.locations) {
      locationNameById.set(location.id, location.name);
    }

    // Only ids of places that are in the published `locations` leave this function.
    const publishedLocationId = (locationId: number | null | undefined): number | null =>
      locationId != null && locationNameById.has(locationId) ? locationId : null;

    // Earliest dated item at each place, so the page can list cities in the order the trip
    // reached them. Only the instant leaves this function, never the items themselves.
    const activityStartById = new Map<number, Date | null>();
    for (const activity of trip.activities) activityStartById.set(activity.id, activity.startTime);
    const firstMsByLocation = new Map<number, number>();
    const noteDate = (locationId: number | null, value: Date | null | undefined) => {
      if (locationId === null || !value) return;
      const ms = value.getTime();
      const current = firstMsByLocation.get(locationId);
      if (current === undefined || ms < current) firstMsByLocation.set(locationId, ms);
    };
    for (const activity of trip.activities) noteDate(activity.locationId, activity.startTime);
    for (const stay of trip.lodging) noteDate(stay.locationId, stay.checkInDate);
    for (const item of trip.customItems) noteDate(item.locationId, item.startTime);
    for (const meal of trip.foodLogEntries) {
      noteDate(meal.locationId, meal.date ?? (meal.activityId != null ? activityStartById.get(meal.activityId) : null));
    }
    for (const entry of trip.journalEntries) noteDate(entry.locationId, entry.date);
    for (const leg of trip.transportation) {
      noteDate(leg.startLocationId, leg.scheduledStart);
      noteDate(leg.endLocationId, leg.scheduledEnd);
    }

    // Trip dates are DATE columns; expose only the date part to avoid
    // timezone-shifting on the client.
    const toDateOnly = (value: Date | null): string | null =>
      value ? value.toISOString().split('T')[0] : null;

    return {
      title: trip.title,
      description: trip.description,
      startDate: toDateOnly(trip.startDate),
      endDate: toDateOnly(trip.endDate),
      timezone: trip.timezone,
      tripType: trip.tripType,
      tripTypeEmoji: trip.tripTypeEmoji,
      locations: trip.locations.map((location) => ({
        id: location.id,
        name: location.name,
        category: location.category?.name ?? null,
        latitude: toNumberOrNull(location.latitude),
        longitude: toNumberOrNull(location.longitude),
        notes: location.notes,
        excludeFromMap: location.excludeFromMap,
        city: location.city,
        countryCode: location.city ? location.countryCode : null,
        firstDate: firstMsByLocation.has(location.id)
          ? new Date(firstMsByLocation.get(location.id) as number).toISOString()
          : null,
      })),
      activities: trip.activities.map((activity) => ({
        id: activity.id,
        name: activity.name,
        category: activity.category,
        allDay: activity.allDay,
        startTime: toIso(activity.startTime),
        endTime: toIso(activity.endTime),
        timezone: activity.timezone,
        locationName: (activity.locationId != null ? locationNameById.get(activity.locationId) : undefined) ?? null,
        locationId: publishedLocationId(activity.locationId),
        notes: activity.notes,
      })),
      transportation: trip.transportation.map((transport) => ({
        id: transport.id,
        type: transport.type,
        scheduledStart: toIso(transport.scheduledStart),
        scheduledEnd: toIso(transport.scheduledEnd),
        startTimezone: transport.startTimezone,
        endTimezone: transport.endTimezone,
        from: transport.startLocation?.name ?? transport.startLocationText,
        to: transport.endLocation?.name ?? transport.endLocationText,
        fromLocationId: publishedLocationId(transport.startLocationId),
        toLocationId: publishedLocationId(transport.endLocationId),
        carrier: transport.company,
        vehicleNumber: transport.referenceNumber,
      })),
      lodging: trip.lodging.map((stay) => ({
        id: stay.id,
        name: stay.name,
        type: stay.type,
        checkInDate: stay.checkInDate.toISOString(),
        checkOutDate: stay.checkOutDate.toISOString(),
        timezone: stay.timezone,
      })),
      customItems: trip.customItems.map((item) => ({
        id: item.id,
        name: item.name,
        type: item.type?.name ?? null,
        allDay: item.allDay,
        startTime: toIso(item.startTime),
        endTime: toIso(item.endTime),
        timezone: item.timezone,
        locationName: (item.locationId != null ? locationNameById.get(item.locationId) : undefined) ?? null,
        locationId: publishedLocationId(item.locationId),
      })),
      meals: trip.foodLogEntries.map((meal) => ({
        id: meal.id,
        restaurantName: meal.restaurantName,
        dish: meal.dish,
        date: toDateOnly(meal.date),
        activityId: meal.activityId,
        locationName: (meal.locationId != null ? locationNameById.get(meal.locationId) : undefined) ?? null,
        locationId: publishedLocationId(meal.locationId),
      })),
      journalEntries: trip.journalEntries.map((entry) => ({
        id: entry.id,
        title: entry.title,
        content: entry.content,
        date: toDateOnly(entry.date),
        entryType: entry.entryType,
        mood: entry.mood,
      })),
      photos: trip.photos
        .filter((photo) => photo.localPath)
        .map((photo) => ({
          id: photo.id,
          caption: photo.caption,
          takenAt: toIso(photo.takenAt),
          isFavorite: photo.isFavorite,
          url: `/api/public/trips/${token}/photos/${photo.id}/file`,
          thumbnailUrl: photo.thumbnailPath
            ? `/api/public/trips/${token}/photos/${photo.id}/thumbnail`
            : `/api/public/trips/${token}/photos/${photo.id}/file`,
        })),
    };
  }

  /**
   * Data for the link-preview page crawlers see instead of the SPA. Returns null unless a trip
   * has this exact token AND sharing is enabled, so unknown, rotated and disabled tokens are
   * indistinguishable. Only the title, the dates and a cover image URL leave this method; the
   * image is always a token-scoped public photo route, never an uploads path.
   */
  async getSharePreview(token: string): Promise<SharePreviewData | null> {
    const trip = await prisma.trip.findFirst({
      where: { shareToken: token, shareEnabled: true },
      select: {
        title: true,
        startDate: true,
        endDate: true,
        coverPhoto: { select: { id: true, source: true, mediaType: true, localPath: true } },
        photos: {
          where: {
            source: { in: ['local', 'google_photos'] },
            mediaType: 'image',
            isFavorite: true,
            localPath: { not: null },
          },
          select: { id: true },
          orderBy: [{ takenAt: 'asc' }, { id: 'asc' }],
          take: 1,
        },
      },
    });
    if (!trip) return null;

    const cover = trip.coverPhoto;
    const isLocalStored = (source: string) => source === 'local' || source === 'google_photos';
    const coverId =
      cover && isLocalStored(cover.source) && cover.mediaType === 'image' && cover.localPath
        ? cover.id
        : (trip.photos[0]?.id ?? null);
    const origin = appOrigin();

    return {
      title: trip.title,
      startDate: trip.startDate ? trip.startDate.toISOString().split('T')[0] : null,
      endDate: trip.endDate ? trip.endDate.toISOString().split('T')[0] : null,
      pageUrl: `${origin}/share/${token}`,
      imageUrl: coverId !== null ? `${origin}/api/public/trips/${token}/photos/${coverId}/file` : null,
    };
  }

  /**
   * Resolve the absolute filesystem path for a locally stored photo belonging to the
   * shared trip. 404s if the token is invalid/disabled, the photo does not
   * belong to that trip, or the photo is not stored locally. Path traversal is
   * prevented by confining the resolved path to the uploads directory.
   */
  async getPublicPhotoFilePath(
    token: string,
    photoId: number,
    variant: 'full' | 'thumbnail'
  ): Promise<string> {
    const photo = await prisma.photo.findFirst({
      where: {
        id: photoId,
        source: { in: ['local', 'google_photos'] },
        mediaType: 'image',
        trip: { shareToken: token, shareEnabled: true },
      },
      select: { localPath: true, thumbnailPath: true },
    });

    if (!photo) {
      throw new AppError("We couldn't find that.", 404);
    }

    const stored = variant === 'thumbnail' ? (photo.thumbnailPath ?? photo.localPath) : photo.localPath;
    if (!stored || !stored.startsWith('/uploads/')) {
      throw new AppError("We couldn't find that.", 404);
    }

    // Stored paths look like /uploads/photos/<file>; the uploads root on disk
    // is config.upload.dir (default ./uploads relative to cwd).
    const uploadsRoot = path.resolve(config.upload.dir);
    const absolute = path.resolve(uploadsRoot, stored.slice('/uploads/'.length));

    if (!absolute.startsWith(uploadsRoot + path.sep)) {
      throw new AppError("We couldn't find that.", 404);
    }

    return absolute;
  }
}

export default new ShareService();
