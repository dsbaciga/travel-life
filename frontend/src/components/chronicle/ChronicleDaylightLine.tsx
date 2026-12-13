import Icon from '../ui/Icon';
import type { IconName } from '../ui/iconRegistry';
import type { AfterSunsetWarning, DaylightKind, DaylightMarker } from '../../utils/chronicleDaylight';
import { formatTimeInTimezone } from '../../utils/timezone';

const MARKER_STYLE: Record<
  DaylightKind,
  {
    icon: IconName;
    lineClass: string;
    pillClass: string;
    iconClass: string;
  }
> = {
  sunrise: {
    icon: 'weatherClear',
    lineClass: 'border-amber-200/80 dark:border-amber-400/25',
    pillClass:
      'border-amber-200 bg-amber-50/90 text-amber-800 dark:border-amber-400/30 dark:bg-amber-950/40 dark:text-amber-200',
    iconClass: 'text-amber-600 dark:text-amber-300',
  },
  'golden-hour': {
    icon: 'twilight',
    lineClass: 'border-amber-300/80 dark:border-amber-400/30',
    pillClass:
      'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-400/35 dark:bg-amber-950/50 dark:text-amber-200',
    iconClass: 'text-amber-600 dark:text-amber-300',
  },
  sunset: {
    icon: 'twilight',
    lineClass: 'border-indigo-200/80 dark:border-indigo-400/25',
    pillClass:
      'border-indigo-200 bg-indigo-50/90 text-indigo-800 dark:border-indigo-400/30 dark:bg-indigo-950/40 dark:text-indigo-200',
    iconClass: 'text-indigo-500 dark:text-indigo-300',
  },
};

/**
 * Slim chronological divider in the Chronicle day stream marking Sunrise, Golden Hour, or Sunset.
 * Its time is in the day's own zone, so a Tokyo day on a New York trip reads in JST with the zone named.
 */
export function ChronicleDaylightLine({ marker }: { marker: DaylightMarker }) {
  const style = MARKER_STYLE[marker.kind];
  // Shown in the zone of the place the day is spent in, labelled when that is not the trip's zone.
  const timeText = formatTimeInTimezone(marker.iso, marker.timezone, undefined, marker.showZone);

  return (
    <div
      role="separator"
      className="flex items-center gap-2 py-0.5 select-none"
      data-daylight-kind={marker.kind}
      aria-label={`${marker.label} at ${timeText}`}
    >
      <div className={`flex-1 border-t border-dashed ${style.lineClass}`} />
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${style.pillClass}`}
      >
        <Icon name={style.icon} size={13} className={`shrink-0 ${style.iconClass}`} />
        <span>
          {marker.label} · {timeText}
        </span>
      </span>
      <div className={`flex-1 border-t border-dashed ${style.lineClass}`} />
    </div>
  );
}

/**
 * Row chip next to Opening Hours warning when an outdoor activity overlaps darkness.
 */
export function ChronicleDarkSkyChip({ warning }: { warning?: AfterSunsetWarning | null }) {
  if (!warning) return null;
  return (
    <span
      title={warning.note}
      className="inline-flex max-w-full items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-900 dark:border-indigo-400/30 dark:bg-indigo-950/40 dark:text-indigo-200"
    >
      <Icon name="nightClear" size={11} className="shrink-0" />
      <span className="truncate">{warning.label}</span>
      <span className="sr-only">. {warning.note}</span>
    </span>
  );
}

/**
 * Inspector notice below the opening-hours callout explaining why an outdoor activity was flagged.
 */
export function AfterSunsetNote({ warning }: { warning?: AfterSunsetWarning | null }) {
  if (!warning) return null;
  return (
    <div className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-2.5 text-sm text-indigo-900 dark:border-indigo-400/30 dark:bg-indigo-950/40 dark:text-indigo-200">
      <Icon name="nightClear" size={16} className="mt-0.5 shrink-0" />
      <p className="min-w-0">{warning.note}</p>
    </div>
  );
}
