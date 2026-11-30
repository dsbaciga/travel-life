import prisma from '../../config/database';
import type { EntityLinkResponse } from '../../types/entityLink.types';

/**
 * Compatibility layer for "this activity / lodging / photo / journal entry is at this place".
 *
 * That fact lives in `location_id` on the entity's own row (a real foreign key). Clients written
 * before the FK existed (installed Android app, cached web bundles) still read and write it as an
 * `EntityLink` row, so the link API shows the FK as a *synthetic* link
 * (`<entity> -> LOCATION`) and accepts the old link calls against it:
 *
 *   ACTIVITY and LODGING   relationship OCCURRED_AT
 *   PHOTO                  relationship TAKEN_AT
 *   JOURNAL_ENTRY          relationship DOCUMENTS
 *
 * Synthetic links have no row. Their id is negative and encodes the entity, so a client that
 * deletes "the link" by id still reaches the FK:
 *
 *   ACTIVITY id N -> -(2N)        LODGING id N -> -(2N + 1)       (the original encoding)
 *   PHOTO id N -> -(PHOTO_BASE + N)   JOURNAL_ENTRY id N -> -(JOURNAL_BASE + N)
 *
 * The photo and journal ranges start far above any activity or lodging id (an id would have to
 * pass 500 billion to collide), so every id ever handed out still decodes the same way.
 */

export type LocationBearingType = 'ACTIVITY' | 'LODGING' | 'PHOTO' | 'JOURNAL_ENTRY';

const PHOTO_BASE = 1_000_000_000_000;
const JOURNAL_BASE = 2_000_000_000_000;
const RANGE_SIZE = 1_000_000_000_000;

/** Entity types whose place is a `location_id` foreign key. */
export const LOCATION_BEARING_TYPES: readonly LocationBearingType[] = ['ACTIVITY', 'LODGING', 'PHOTO', 'JOURNAL_ENTRY'];

export function isLocationBearingType(value: string): value is LocationBearingType {
  return (LOCATION_BEARING_TYPES as readonly string[]).includes(value);
}

/** Id given to the synthetic link of an entity. Always negative. */
export function syntheticLocationLinkId(type: LocationBearingType, entityId: number): number {
  switch (type) {
    case 'ACTIVITY':
      return -(entityId * 2);
    case 'LODGING':
      return -(entityId * 2 + 1);
    case 'PHOTO':
      return -(PHOTO_BASE + entityId);
    case 'JOURNAL_ENTRY':
      return -(JOURNAL_BASE + entityId);
  }
}

/** Inverse of {@link syntheticLocationLinkId}; null when `linkId` is a real (positive) link id. */
export function decodeSyntheticLocationLinkId(
  linkId: number
): { type: LocationBearingType; entityId: number } | null {
  if (!Number.isInteger(linkId) || linkId >= -1) return null;
  const n = -linkId;
  if (n >= JOURNAL_BASE && n < JOURNAL_BASE + RANGE_SIZE) return { type: 'JOURNAL_ENTRY', entityId: n - JOURNAL_BASE };
  if (n >= PHOTO_BASE && n < PHOTO_BASE + RANGE_SIZE) return { type: 'PHOTO', entityId: n - PHOTO_BASE };
  return n % 2 === 0
    ? { type: 'ACTIVITY', entityId: n / 2 }
    : { type: 'LODGING', entityId: (n - 1) / 2 };
}

const RELATIONSHIP: Record<LocationBearingType, 'OCCURRED_AT' | 'TAKEN_AT' | 'DOCUMENTS'> = {
  ACTIVITY: 'OCCURRED_AT',
  LODGING: 'OCCURRED_AT',
  PHOTO: 'TAKEN_AT',
  JOURNAL_ENTRY: 'DOCUMENTS',
};

function toLink(
  type: LocationBearingType,
  row: { id: number; tripId: number; locationId: number | null; createdAt: Date }
): EntityLinkResponse {
  return {
    id: syntheticLocationLinkId(type, row.id),
    tripId: row.tripId,
    sourceType: type,
    sourceId: row.id,
    targetType: 'LOCATION',
    targetId: row.locationId as number,
    relationship: RELATIONSHIP[type],
    sortOrder: null,
    notes: null,
    createdAt: row.createdAt,
  };
}

export interface SyntheticLocationLinkFilter {
  /** Only the link of this entity (the "links from this entity" view). */
  entity?: { type: LocationBearingType; id: number };
  /** Only links that point at this location (the "links to this location" view). */
  locationId?: number;
}

/**
 * The FK-backed place of every activity, lodging, photo and journal entry of a trip, expressed
 * as link rows. Optionally narrowed to one entity or one location.
 */
export async function findSyntheticLocationLinks(
  tripId: number,
  filter: SyntheticLocationLinkFilter = {}
): Promise<EntityLinkResponse[]> {
  const { entity, locationId } = filter;
  const select = { id: true, tripId: true, locationId: true, createdAt: true } as const;
  const where = (idFilter?: number) => ({
    tripId,
    locationId: locationId ?? { not: null },
    ...(idFilter !== undefined ? { id: idFilter } : {}),
  });
  const wants = (type: LocationBearingType) => !entity || entity.type === type;
  const orderBy = { id: 'asc' } as const;

  const [activities, lodgings, photos, journalEntries] = await Promise.all([
    wants('ACTIVITY')
      ? prisma.activity.findMany({ where: where(entity?.id), select, orderBy })
      : Promise.resolve([]),
    wants('LODGING')
      ? prisma.lodging.findMany({ where: where(entity?.id), select, orderBy })
      : Promise.resolve([]),
    wants('PHOTO')
      ? prisma.photo.findMany({ where: where(entity?.id), select, orderBy })
      : Promise.resolve([]),
    wants('JOURNAL_ENTRY')
      ? prisma.journalEntry.findMany({ where: where(entity?.id), select, orderBy })
      : Promise.resolve([]),
  ]);

  return [
    ...activities.map((row) => toLink('ACTIVITY', row)),
    ...lodgings.map((row) => toLink('LODGING', row)),
    ...photos.map((row) => toLink('PHOTO', row)),
    ...journalEntries.map((row) => toLink('JOURNAL_ENTRY', row)),
  ];
}
