import type { ReactNode } from 'react';
import Icon from '../ui/Icon';
import {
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
  /** Extra content under the connector (the gap suggestions). */
  renderGapExtras?: (gap: DayGap, travel: TravelEstimate | null | undefined) => ReactNode;
}

/**
 * What happens between two timed items: travel time and spare time, or just the free time of a
 * long open stretch. Quiet text; a tight or impossible connection also gets an icon and a spoken
 * prefix, so the warning is not colour alone. Hidden in print. Renders nothing when there is
 * nothing to say and nothing extra to show.
 */
export default function ChronicleGapConnector({ gap, travel, renderGapExtras }: ChronicleGapConnectorProps) {
  const summary = summarizeGap(gap, travel);
  const extras = renderGapExtras?.(gap, travel);
  if (!summary && !extras) return null;

  const icon = summary?.tone === 'quiet' ? (summary.mode === 'walk' ? 'walk' : summary.mode === 'drive' ? 'car' : 'schedule') : 'alert';
  return (
    <div data-testid="chronicle-gap" data-tone={summary?.tone} className="print:hidden pl-3">
      {summary && (
        <p className={`flex items-center gap-1.5 py-0.5 text-xs ${TONE_CLASS[summary.tone]}`}>
          <Icon name={icon} size={14} className="shrink-0" aria-hidden="true" />
          <span>{summary.text}</span>
        </p>
      )}
      {extras}
    </div>
  );
}
