import type { ChronicleBlock } from '../../../utils/dayChronicle';

/** A minimal Chronicle block for component tests. */
export function testBlock(key: string, extra: Partial<ChronicleBlock> = {}): ChronicleBlock {
  const [entity, id] = key.split('-');
  return {
    key,
    number: 1,
    entityType: (entity as ChronicleBlock['entityType']) ?? 'activity',
    entityId: Number(id) || 1,
    lens: 'activity',
    title: key,
    subtitle: null,
    notes: null,
    time: null,
    timezone: 'UTC',
    allDay: true,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    legacyTab: 'activities',
    ...extra,
  };
}
