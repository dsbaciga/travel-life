import { useCallback, type ReactNode } from 'react';
import GapSuggestions from './GapSuggestions';
import { MIN_GAP_MINUTES } from '../../utils/gapSuggestions';
import type { DayGap, TravelEstimate } from '../../utils/dayGaps';
import type { TripPhase } from '../../hooks/useTripPhase';

/**
 * The "Ideas nearby" row under a gap connector, for `useGapRenderer`'s third argument. Ideas are
 * offered while planning and travelling, never while reliving, and only to someone who can edit.
 * A gap is skipped when its earlier item has no end time (the free time is only an upper bound),
 * when it is already over, and when the travel between the two items would leave less than an
 * hour to fill. The callback stays the same between renders, so the connectors do not redraw.
 */
export function useGapExtras(tripId: number, dayKey: string, canEdit: boolean, phase: TripPhase) {
  const offer = canEdit && phase !== 'relive';
  return useCallback(
    (gap: DayGap, travel: TravelEstimate | null | undefined): ReactNode => {
      if (!offer || !gap.endKnown) return null;
      if (phase === 'go' && Date.parse(gap.endIso) <= Date.now()) return null;
      const travelMinutes = travel?.durationMinutes != null && travel.durationMinutes > 0 ? travel.durationMinutes : 0;
      if (gap.freeMinutes - travelMinutes < MIN_GAP_MINUTES) return null;
      return <GapSuggestions tripId={tripId} dayKey={dayKey} gap={gap} canEdit={canEdit} />;
    },
    [offer, phase, tripId, dayKey, canEdit]
  );
}
