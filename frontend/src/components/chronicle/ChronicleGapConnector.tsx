import type { ReactNode } from 'react';
import DirectionsButton from '../DirectionsButton';
import Icon from '../ui/Icon';
import { haversineKm } from '../../utils/routePlanner';
import {
  SAME_PLACE_KM,
  WALK_MAX_KM,
  summarizeGap,
  type DayGap,
  type GapTone,
  type TravelEstimate,
} from '../../utils/dayGaps';

const TONE_CLASS: Record<GapTone, string> = {
  quiet: 'text-slate dark:text-dusk-400',
  tight: 'font-semibold text-amber-800 dark:text-amber-300',
  impossible: 'font-semibold text-red-700 dark:text-red-300',
};

export interface ChronicleGapConnectorProps {
  gap: DayGap;
  travel?: TravelEstimate | null;
  /** Names for the directions link: where the earlier item ends and the later item's place. */
  fromName?: string | null;
  toName?: string | null;
  /** Extra content under the connector (the gap suggestions). */
  renderGapExtras?: (gap: DayGap, travel: TravelEstimate | null | undefined) => ReactNode;
}

/**
 * What happens between two timed items: travel time and spare time, or just the free time of a
 * long open stretch. Quiet text; a tight or impossible connection also gets an icon and a spoken
 * prefix, so the warning is not colour alone. When both ends have coordinates and are not the
 * same place, a one-tap directions button sits at the end of the line. Hidden in print. Renders
 * nothing when there is nothing to say, nothing to open and nothing extra to show.
 */
export default function ChronicleGapConnector({
  gap,
  travel,
  fromName,
  toName,
  renderGapExtras,
}: ChronicleGapConnectorProps) {
  const summary = summarizeGap(gap, travel);
  const extras = renderGapExtras?.(gap, travel);
  const hopKm = gap.from && gap.to ? haversineKm(gap.from, gap.to) : null;
  const canNavigate = gap.from != null && gap.to != null && hopKm !== null && hopKm >= SAME_PLACE_KM;
  if (!summary && !extras && !canNavigate) return null;

  const icon = summary?.tone === 'quiet' ? (summary.mode === 'walk' ? 'walk' : summary.mode === 'drive' ? 'car' : 'schedule') : 'alert';
  // The travel result decides the mode; without one, a short hop is walked.
  const mode = travel ? (travel.mode === 'walk' ? 'walking' : 'driving') : (hopKm ?? 0) <= WALK_MAX_KM ? 'walking' : 'driving';
  return (
    <div data-testid="chronicle-gap" data-tone={summary?.tone} className="print:hidden pl-3">
      {(summary || canNavigate) && (
        <div className="flex items-center gap-1.5">
          {summary && (
            <p className={`flex items-center gap-1.5 py-0.5 text-xs ${TONE_CLASS[summary.tone]}`}>
              <Icon name={icon} size={14} className="shrink-0" aria-hidden="true" />
              <span>{summary.text}</span>
            </p>
          )}
          {canNavigate && gap.from && gap.to && (
            <DirectionsButton
              origin={{ ...gap.from, name: fromName }}
              destination={{ ...gap.to, name: toName }}
              mode={mode}
              variant="icon"
              className="[&>button]:h-7 [&>button]:w-7 [&>button]:min-h-0 [&>button]:min-w-0 [&>button]:rounded-full [&>button]:p-1 max-lg:[&>button]:h-11 max-lg:[&>button]:w-11 [&>button]:text-slate hover:[&>button]:text-primary-600 dark:hover:[&>button]:text-gold"
            />
          )}
        </div>
      )}
      {extras}
    </div>
  );
}
