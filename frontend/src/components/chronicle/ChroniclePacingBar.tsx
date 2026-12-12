import type { DayPacingSummary, DayPacingLevel } from '../../utils/chroniclePacing';
import { formatGapMinutes } from '../../utils/chronicleConnectors';
import { useUnits } from '../../hooks/useUnits';
import Icon from '../ui/Icon';

interface ChroniclePacingBarProps {
  pacing: DayPacingSummary;
}

const LEVEL_STYLES: Record<
  Exclude<DayPacingLevel, 'empty'>,
  { label: string; pillClass: string; segments: number; barClass: string }
> = {
  light: {
    label: 'Relaxed pace',
    pillClass: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
    segments: 1,
    barClass: 'bg-emerald-500 dark:bg-emerald-400',
  },
  balanced: {
    label: 'Balanced pace',
    pillClass: 'bg-primary-50 text-primary-700 dark:bg-gold/15 dark:text-gold',
    segments: 2,
    barClass: 'bg-primary-600 dark:bg-gold',
  },
  packed: {
    label: 'Packed day',
    pillClass: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    segments: 3,
    barClass: 'bg-amber-500 dark:bg-amber-400',
  },
};

/**
 * Compact pacing summary shown at the top of a day in Plan phase so travelers can
 * spot overstuffed days at a glance (scheduled time, stop count, intra-day distance).
 */
export default function ChroniclePacingBar({ pacing }: ChroniclePacingBarProps) {
  const { formatDistance } = useUnits();

  if (pacing.level === 'empty') return null;

  const style = LEVEL_STYLES[pacing.level];
  const metrics: string[] = [];
  if (pacing.scheduledMinutes > 0) {
    metrics.push(`${formatGapMinutes(pacing.scheduledMinutes)} scheduled`);
  }
  metrics.push(`${pacing.stopCount} ${pacing.stopCount === 1 ? 'stop' : 'stops'}`);
  if (pacing.intraDayDistanceKm >= 0.2) {
    metrics.push(formatDistance(pacing.intraDayDistanceKm));
  }

  return (
    <div
      data-testid="chronicle-pacing-bar"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white/80 px-3 py-2 text-xs dark:border-dusk-700 dark:bg-navy-800/80"
    >
      <div className="flex items-center gap-2">
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${style.pillClass}`}>
          {pacing.level === 'packed' && <Icon name="alert" size={12} />}
          {style.label}
        </span>
        <span className="flex items-center gap-0.5" aria-hidden="true">
          {[1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`h-1.5 w-3 rounded-full ${
                idx <= style.segments ? style.barClass : 'bg-gray-200 dark:bg-dusk-700'
              }`}
            />
          ))}
        </span>
      </div>
      <span className="tabular-nums text-slate dark:text-dusk-400">
        {metrics.join(' · ')}
      </span>
    </div>
  );
}
