import { useCallback, useMemo, type ReactNode } from 'react';
import ChronicleGapConnector from './ChronicleGapConnector';
import { useDayTravelTimes } from '../../hooks/useDayTravelTimes';
import { computeDayGaps, type DayGap, type TravelEstimate } from '../../utils/dayGaps';
import type { ChronicleBlock } from '../../utils/dayChronicle';

/**
 * A function that draws the connector after a day's block, for `ChronicleBlockList`'s `renderGap`.
 * Gaps are worked out from all of the day's blocks; one is shown only when the item it leads to is
 * also on screen (a lens can hide it).
 */
export function useGapRenderer(
  tripId: number | undefined,
  dayBlocks: ChronicleBlock[],
  renderGapExtras?: (gap: DayGap, travel: TravelEstimate | null | undefined) => ReactNode
) {
  const gaps = useMemo(() => computeDayGaps(dayBlocks), [dayBlocks]);
  const gapByAfter = useMemo(() => new Map(gaps.map((g) => [g.afterKey, g])), [gaps]);
  const travel = useDayTravelTimes(tripId, gaps);
  return useCallback(
    (block: ChronicleBlock, shownKeys: ReadonlySet<string>): ReactNode => {
      const gap = gapByAfter.get(block.key);
      if (!gap || !shownKeys.has(gap.beforeKey)) return null;
      return <ChronicleGapConnector gap={gap} travel={travel.get(gap.afterKey)} renderGapExtras={renderGapExtras} />;
    },
    [gapByAfter, travel, renderGapExtras]
  );
}
