import type { MapsPlace } from '../../lib/mapsDeepLinks';
import { hasUsableLocation } from '../../lib/mapsDeepLinks';
import type { ChronicleBlock } from '../../utils/dayChronicle';

function placeOf(
  name: string | null | undefined,
  address: string | null | undefined,
  point: ChronicleBlock['point']
): MapsPlace {
  return {
    name: name ?? null,
    address: address ?? null,
    latitude: point?.latitude ?? null,
    longitude: point?.longitude ?? null,
  };
}

/**
 * The place a traveller needs directions TO for an item, or null when it has nothing to navigate
 * to. A transport's destination is where it departs from (you get to the station, not to the city
 * you arrive in). A stay is navigable by name alone; other items need a place, an address or
 * coordinates, since their titles ("Dinner") are not places.
 */
export function chronicleDirectionsDestination(block: ChronicleBlock): MapsPlace | null {
  if (block.entityType === 'transportation') {
    const name = block.place?.name ?? block.fromName ?? block.raw?.fromName ?? null;
    const place = placeOf(name, null, block.point);
    return hasUsableLocation(place) ? place : null;
  }
  if (block.entityType === 'lodging') {
    const place = placeOf(block.raw?.name || block.title, block.raw?.address ?? null, block.point);
    return hasUsableLocation(place) ? place : null;
  }
  if (block.entityType === 'journal' || block.entityType === 'expense') return null;
  const hasWhere = block.point !== null || Boolean(block.place) || Boolean(block.raw?.address);
  if (!hasWhere) return null;
  const place = placeOf(block.place?.name ?? block.raw?.name ?? block.title, block.raw?.address ?? null, block.point);
  return hasUsableLocation(place) ? place : null;
}

/** Where the traveller is after an item (a transport ends at its arrival), for "from" in directions. */
function chronicleEndPlace(block: ChronicleBlock): MapsPlace | null {
  if (block.entityType === 'transportation') {
    const name = block.endPlace?.name ?? block.toName ?? block.raw?.toName ?? null;
    const place = placeOf(name, null, block.endPoint);
    return hasUsableLocation(place) ? place : null;
  }
  return chronicleDirectionsDestination(block);
}

/**
 * The nearest earlier item in `blocks` with a usable place, as the "from" end of directions. Null
 * lets the maps app use the device's location.
 */
export function chronicleDirectionsOrigin(
  blocks: readonly ChronicleBlock[],
  target: ChronicleBlock
): MapsPlace | null {
  const index = blocks.findIndex((block) => block.key === target.key);
  for (let i = index - 1; i >= 0; i -= 1) {
    const place = chronicleEndPlace(blocks[i]);
    if (place) return place;
  }
  return null;
}
