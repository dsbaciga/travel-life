import prisma from '../config/database';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import { PendingEntityStatus, PendingEntityType } from '@prisma/client';
import { pdfImportService, parseBookingDateTime } from './pdfImport.service';
import tripService from './trip.service';
import { createTripSchema } from '../types/trip.types';
import { getUserTimezone, resolveTimezone } from './_shared/timezoneResolution';
import { dayKeyInTimezone } from './_shared/dayDraft';
import { deriveLocationCity } from './_shared/cityFromAddress';
import { isValidTimezone } from './_shared/bulkImportRows';
import { isRentalActivity } from './_shared/carRentalImport';
import type { NewTripFromImportInput } from '../types/pdfImport.types';

export interface TripSuggestion {
  title: string;
  startDate: string | null;
  endDate: string | null;
}

export type AcceptItemStatus = 'accepted' | 'already_accepted' | 'skipped' | 'failed';

export interface AcceptItemResult {
  id: number;
  status: AcceptItemStatus;
  createdEntityId?: number | null;
  createdEntityType?: string | null;
  error?: string;
}

export interface AcceptAllResult {
  tripId: number | null;
  /** True when this call made the trip (and it still exists). */
  tripCreated: boolean;
  accepted: number;
  failed: number;
  results: AcceptItemResult[];
}

/** Imports with an accept-all running, so a double click cannot start a second one. */
const acceptingImports = new Set<number>();

/** Test hook. */
export function resetAcceptLocks(): void {
  acceptingImports.clear();
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function zoneOf(value: unknown): string | undefined {
  const zone = str(value);
  return zone && isValidTimezone(zone) ? zone : undefined;
}

/** Strips an airport code or a trailing "Airport" so "Lisbon (LIS)" reads as "Lisbon". */
function cleanPlaceName(name: string): string {
  return name
    .replace(/\(.*?\)/g, '')
    .replace(/\b(international|intl\.?)?\s*airport\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The local calendar day of a booked date/time, never the UTC day. */
function localDay(raw: unknown, entityZone: string | undefined, userZone: string | null, defaultTime: string): string | null {
  const zone = resolveTimezone(entityZone, userZone);
  try {
    const parsed = parseBookingDateTime(raw, zone, defaultTime, 'date');
    if (!parsed) return null;
    return parsed.dateOnly && typeof raw === 'string'
      ? raw.trim()
      : dayKeyInTimezone(parsed.date, zone);
  } catch {
    return null;
  }
}

/** A booked date/time as an instant, read on the entity's (else the user's) clock; null when unusable. */
function instantOf(raw: unknown, entityZone: string | undefined, userZone: string | null): Date | null {
  try {
    return parseBookingDateTime(raw, resolveTimezone(entityZone, userZone), '00:00', 'time')?.date ?? null;
  } catch {
    return null;
  }
}

export interface TransportLeg {
  from: string | null;
  to: string | null;
  departs: Date | null;
  arrives: Date | null;
}

/** A stay of at least this long between two legs is a stay; shorter is a connection. */
const MIN_STAY_MS = 24 * 60 * 60 * 1000;

/**
 * Reduces a place name to something two spellings of one place share:
 * "New York (JFK)", "New York JFK" and "New York John F. Kennedy International
 * Airport" all become "new york" (or start with it). Airport codes, "airport",
 * "international" and "terminal" are dropped.
 */
export function placeKey(name: string | null | undefined): string {
  if (!name) return '';
  const withoutParens = name.replace(/\(.*?\)/g, ' ');
  const codeOnly = /^\s*([A-Za-z]{3})\s*$/.exec(name)?.[1] ?? /\(([A-Z]{3})\)/.exec(name)?.[1] ?? '';
  const words = withoutParens
    .split(/[\s,/-]+/)
    .filter((word) => word && !/^[A-Z]{3}$/.test(word) && !/^(airport|international|intl\.?|terminal)$/i.test(word));
  const key = words.join(' ').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim();
  return key || codeOnly.toLowerCase();
}

/** Same place, spoken tolerantly: equal keys, or one is a leading part of the other. Unknown is not "same". */
export function samePlace(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = placeKey(a);
  const kb = placeKey(b);
  if (!ka || !kb) return false;
  return ka === kb || ka.startsWith(`${kb} `) || kb.startsWith(`${ka} `);
}

/**
 * Where the trip is to, from its transport legs.
 *
 * Legs are ordered by departure (not by row order). The place the traveller
 * stays longest between arriving and the next departure wins, so a round trip
 * names the far end and "New York to London (2 hours) to Lisbon" names Lisbon.
 * With no stay of a day or more (a one-way journey) it is the final
 * destination. Without usable times it is the first destination that is not
 * the origin. A place that cannot be told apart from the origin is skipped.
 */
export function pickDestination(legs: TransportLeg[]): string | undefined {
  if (!legs.some((leg) => leg.to)) return undefined;
  const timed = legs.every((leg) => leg.departs !== null);
  const ordered = timed
    ? [...legs].sort((a, b) => a.departs!.getTime() - b.departs!.getTime())
    : legs;
  const origin = ordered[0].from;

  if (timed) {
    let best: { place: string; gap: number } | undefined;
    for (let i = 0; i < ordered.length - 1; i++) {
      const place = ordered[i].to;
      const arrives = ordered[i].arrives;
      if (!place || !arrives) continue;
      const gap = ordered[i + 1].departs!.getTime() - arrives.getTime();
      if (gap >= MIN_STAY_MS && (!best || gap > best.gap)) best = { place, gap };
    }
    if (best) return cleanPlaceName(best.place) || undefined;
    // One-way: where it ends. A journey that ends where it began falls through.
    const last = ordered[ordered.length - 1].to;
    if (last && !samePlace(last, origin)) return cleanPlaceName(last) || undefined;
  }

  const away = ordered.find((leg) => leg.to && !samePlace(leg.to, origin)) ?? ordered.find((leg) => leg.to);
  return away?.to ? cleanPlaceName(away.to) || undefined : undefined;
}

/** Title and dates for a trip made from these parsed items. Pure, so it can be tested directly. */
export function suggestTripFromEntities(
  entities: Array<{ entityType: string; parsedData: unknown }>,
  userZone: string | null
): TripSuggestion {
  const days: string[] = [];
  const add = (day: string | null) => {
    if (day) days.push(day);
  };
  let location: string | undefined;
  let lodgingCity: string | undefined;
  let rentalPlace: string | undefined;
  const legs: TransportLeg[] = [];

  for (const entity of entities) {
    const data = (entity.parsedData ?? {}) as Record<string, unknown>;
    switch (entity.entityType) {
      case PendingEntityType.TRANSPORTATION: {
        const startZone = zoneOf(data.startTimezone);
        const endZone = zoneOf(data.endTimezone) ?? startZone;
        add(localDay(data.departureTime, startZone, userZone, '00:00'));
        add(localDay(data.arrivalTime, endZone, userZone, '00:00'));
        legs.push({
          from: str(data.fromLocationName) ?? null,
          to: str(data.toLocationName) ?? null,
          departs: instantOf(data.departureTime, startZone, userZone),
          arrives: instantOf(data.arrivalTime, endZone, userZone),
        });
        break;
      }
      case PendingEntityType.LODGING: {
        const zone = zoneOf(data.timezone);
        add(localDay(data.checkInDate, zone, userZone, '15:00'));
        add(localDay(data.checkOutDate, zone, userZone, '11:00'));
        lodgingCity ??= deriveLocationCity(null, str(data.address)) ?? undefined;
        break;
      }
      case PendingEntityType.ACTIVITY: {
        const zone = zoneOf(data.timezone);
        add(localDay(data.startTime, zone, userZone, '00:00'));
        add(localDay(data.endTime, zone, userZone, '00:00'));
        if (isRentalActivity(data)) {
          rentalPlace ??=
            deriveLocationCity(null, str(data.address)) ?? (cleanPlaceName(str(data.locationName) ?? '') || undefined);
        }
        break;
      }
      case PendingEntityType.LOCATION:
        location ??= str(data.name);
        break;
      default:
        break;
    }
  }

  days.sort();
  return {
    title: lodgingCity ?? location ?? pickDestination(legs) ?? rentalPlace ?? 'New trip',
    startDate: days[0] ?? null,
    endDate: days[days.length - 1] ?? null,
  };
}

class PdfImportReviewService {
  private async requireOwnImport(userId: number, importId: number) {
    const record = await prisma.pdfImport.findFirst({ where: { id: importId, userId }, select: { id: true } });
    if (!record) throw new AppError("We couldn't find that import.", 404);
  }

  /** A pre-filled title and dates for "Create a trip from this", from the import's pending items. */
  async suggestTrip(userId: number, importId: number): Promise<TripSuggestion> {
    await this.requireOwnImport(userId, importId);
    const entities = await prisma.pendingEntity.findMany({
      where: { pdfImportId: importId, userId, status: PendingEntityStatus.PENDING },
      select: { entityType: true, parsedData: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return suggestTripFromEntities(entities, await getUserTimezone(userId));
  }

  /**
   * Accepts the pending items of one import into one trip, one at a time, and
   * reports each. Safe to retry: an item already accepted is reported as such
   * and never created twice, and a second call for the same import while one is
   * running is refused (409) rather than racing it.
   *
   * With `newTrip` the trip is made first through the normal trip service
   * (defaults, partner sharing, "Myself" companion). If not one item could be
   * added, that trip is removed again so no empty trip is left behind; the
   * per-item errors say why.
   */
  async acceptAll(
    userId: number,
    importId: number,
    target: { tripId?: number; newTrip?: NewTripFromImportInput },
    items?: Array<{ id: number; overrides?: Record<string, unknown> }>
  ): Promise<AcceptAllResult> {
    await this.requireOwnImport(userId, importId);
    if (acceptingImports.has(importId)) {
      throw new AppError('These bookings are already being added. Give it a moment.', 409);
    }
    acceptingImports.add(importId);
    try {
      return await this.run(userId, importId, target, items);
    } finally {
      acceptingImports.delete(importId);
    }
  }

  private async run(
    userId: number,
    importId: number,
    target: { tripId?: number; newTrip?: NewTripFromImportInput },
    items?: Array<{ id: number; overrides?: Record<string, unknown> }>
  ): Promise<AcceptAllResult> {
    const rows = await prisma.pendingEntity.findMany({
      where: {
        pdfImportId: importId,
        userId,
        ...(items ? { id: { in: items.map((item) => item.id) } } : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const overridesById = new Map((items ?? []).map((item) => [item.id, item.overrides]));

    const results: AcceptItemResult[] = [];
    // Items asked for that are not part of this import (or not the user's).
    for (const item of items ?? []) {
      if (!rows.some((row) => row.id === item.id)) {
        results.push({ id: item.id, status: 'failed', error: "We couldn't find that item in this import." });
      }
    }
    const pending = rows.filter((row) => row.status === PendingEntityStatus.PENDING);
    for (const row of rows) {
      if (row.status === PendingEntityStatus.ACCEPTED) {
        results.push({
          id: row.id,
          status: 'already_accepted',
          createdEntityId: row.createdEntityId,
          createdEntityType: row.createdEntityType,
        });
      } else if (row.status === PendingEntityStatus.REJECTED) {
        results.push({ id: row.id, status: 'skipped' });
      }
    }

    let tripId = target.tripId ?? null;
    let tripCreated = false;
    if (pending.length === 0) {
      if (target.newTrip) {
        throw new AppError("There's nothing left to add from this import.", 409);
      }
      if (tripId !== null) await this.requireOwnTrip(userId, tripId);
    } else if (target.newTrip) {
      // Failing here creates nothing, so the error goes straight back.
      const trip = await tripService.createTrip(
        userId,
        createTripSchema.parse({
          title: target.newTrip.title,
          startDate: target.newTrip.startDate,
          endDate: target.newTrip.endDate,
        })
      );
      tripId = trip.id;
      tripCreated = true;
    } else if (tripId !== null) {
      await this.requireOwnTrip(userId, tripId);
    }

    for (const row of pending) {
      try {
        const created = await pdfImportService.acceptPendingEntity(
          userId,
          row.id,
          tripId as number,
          overridesById.get(row.id)
        );
        results.push({ id: row.id, status: 'accepted', ...created });
      } catch (err) {
        // A parallel request may have accepted it between our read and now.
        const latest = await prisma.pendingEntity.findFirst({ where: { id: row.id, userId } });
        if (latest?.status === PendingEntityStatus.ACCEPTED) {
          results.push({
            id: row.id,
            status: 'already_accepted',
            createdEntityId: latest.createdEntityId,
            createdEntityType: latest.createdEntityType,
          });
          continue;
        }
        logger.warn('Accept-all item failed', { pdfImportId: importId, pendingEntityId: row.id, err });
        results.push({
          id: row.id,
          status: 'failed',
          error: err instanceof AppError ? err.message : "We couldn't add this item. Try again.",
        });
      }
    }

    const accepted = results.filter((r) => r.status === 'accepted').length;
    const failed = results.filter((r) => r.status === 'failed').length;

    if (tripCreated && tripId !== null && accepted === 0) {
      try {
        await tripService.deleteTrip(userId, tripId);
        tripId = null;
        tripCreated = false;
      } catch (err) {
        // Keep the trip rather than hide it: the response still names it.
        logger.error('Could not remove the empty trip after a failed import', { tripId, err });
      }
    }

    results.sort((a, b) => a.id - b.id);
    return { tripId, tripCreated, accepted, failed, results };
  }

  private async requireOwnTrip(userId: number, tripId: number) {
    const trip = await prisma.trip.findFirst({ where: { id: tripId, userId }, select: { id: true } });
    if (!trip) throw new AppError("We couldn't find that trip, or you don't have access to it.", 404);
  }
}

export const pdfImportReviewService = new PdfImportReviewService();
