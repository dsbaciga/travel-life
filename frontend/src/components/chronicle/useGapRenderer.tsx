import { useCallback, useMemo, type ReactNode } from 'react';
import ChronicleGapConnector from './ChronicleGapConnector';
import { useDayTravelTimes } from '../../hooks/useDayTravelTimes';
import { computeDayGaps, type DayGap, type TravelEstimate } from '../../utils/dayGaps';
import type { ChronicleBlock } from '../../utils/dayChronicle';

/**
 * A function that draws the connector directly above the day's block it leads to, for
 * `ChronicleBlockList`'s `renderGap`. Gaps are worked out from all of the day's blocks; one is shown
 * only when the item before it is also on screen (a lens can hide it).
 */
export function useGapRenderer(
  tripId: number | undefined,
  dayBlocks: ChronicleBlock[],
  renderGapExtras?: (gap: DayGap, travel: TravelEstimate | null | undefined) => ReactNode
) {
  const gaps = useMemo(() => computeDayGaps(dayBlocks), [dayBlocks]);
  const gapByBefore = useMemo(() => new Map(gaps.map((g) => [g.beforeKey, g])), [gaps]);
  const travel = useDayTravelTimes(tripId, gaps);
  const blockByKey = useMemo(() => new Map(dayBlocks.map((b) => [b.key, b])), [dayBlocks]);
  return useCallback(
    (block: ChronicleBlock, shownKeys: ReadonlySet<string>): ReactNode => {
      const gap = gapByBefore.get(block.key);
      if (!gap || !shownKeys.has(gap.afterKey)) return null;
      const earlier = blockByKey.get(gap.afterKey);
      return (
        <ChronicleGapConnector
          gap={gap}
          travel={travel.get(gap.afterKey)}
          fromName={earlier ? (earlier.endPlace?.name ?? earlier.place?.name ?? earlier.title) : null}
          toName={block.place?.name ?? block.title}
          renderGapExtras={renderGapExtras}
        />
      );
    },
    [gapByBefore, blockByKey, travel, renderGapExtras]
  );
}
