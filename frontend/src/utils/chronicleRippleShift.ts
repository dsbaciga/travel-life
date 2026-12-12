import type { ChronicleBlock } from './dayChronicle';
import {
  addDaysToDayKey,
  dayDelta,
  planBulkMove,
  type BulkMoveEntities,
  type BulkMovePatch,
} from './chronicleBulkMove';

export interface RippleShiftPlan {
  deltaDays: number;
  patches: BulkMovePatch[];
  /** Number of distinct downstream entities that will shift. */
  itemCount: number;
  /** Number of downstream days affected. */
  dayCount: number;
}

/**
 * Only anchor bookings (transportation legs and lodging stays) trigger a ripple-shift offer
 * when dragged to a different day.
 */
export function isRippleAnchor(block: ChronicleBlock): boolean {
  return block.entityType === 'transportation' || block.entityType === 'lodging';
}

/**
 * Computes the bulk-move patches required to shift all scheduled items on days strictly
 * after `fromDay` by `delta = dayDelta(fromDay, toDay)` days (excluding the already-moved anchor).
 */
export function buildRippleShiftPlan({
  movedBlock,
  fromDay,
  toDay,
  days,
  blocksByDay,
  entities,
  resolveEntityTz,
}: {
  movedBlock: ChronicleBlock;
  fromDay: string;
  toDay: string;
  days: readonly string[];
  blocksByDay: ReadonlyMap<string, ChronicleBlock[]>;
  entities: BulkMoveEntities;
  resolveEntityTz: (entityTz: string | null | undefined) => string;
}): RippleShiftPlan | null {
  if (!isRippleAnchor(movedBlock)) return null;
  const deltaDays = dayDelta(fromDay, toDay);
  if (deltaDays === 0) return null;

  const movedIdentity = `${movedBlock.entityType}:${movedBlock.entityId}`;
  const seen = new Set<string>([movedIdentity]);
  const patches: BulkMovePatch[] = [];
  const affectedDays = new Set<string>();

  for (const day of days) {
    if (day <= fromDay) continue;
    const dayBlocks = blocksByDay.get(day) ?? [];
    const candidates = dayBlocks.filter((b) => {
      const id = `${b.entityType}:${b.entityId}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (candidates.length === 0) continue;

    const targetDay = addDaysToDayKey(day, deltaDays);
    const plan = planBulkMove(candidates, entities, day, targetDay, resolveEntityTz);
    if (plan.patches.length > 0) {
      patches.push(...plan.patches);
      affectedDays.add(day);
    }
  }

  if (patches.length === 0) return null;

  return {
    deltaDays,
    patches,
    itemCount: patches.length,
    dayCount: affectedDays.size,
  };
}
