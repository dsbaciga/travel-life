import type { BlockConnector } from '../../utils/chronicleConnectors';
import { formatGapMinutes, MIN_FREE_GAP_MINUTES } from '../../utils/chronicleConnectors';
import { useUnits } from '../../hooks/useUnits';
import DirectionsButton from '../DirectionsButton';
import Icon from '../ui/Icon';

interface ChronicleGapConnectorProps {
  connector: BlockConnector;
}

/**
 * Subtle vertical connector strip between two consecutive timed Chronicle blocks.
 * Shows free windows, walking/travel distance estimates, tight-connection warnings,
 * and a one-tap Directions trigger when both stops have coordinates.
 */
export default function ChronicleGapConnector({ connector }: ChronicleGapConnectorProps) {
  const { formatDistance } = useUnits();
  const { gapMinutes, distanceKm, estimatedMinutes, mode, isTight, origin, destination } = connector;

  const showFreeGap = !isTight && gapMinutes !== null && gapMinutes >= MIN_FREE_GAP_MINUTES;

  return (
    <div
      data-testid="chronicle-gap-connector"
      className="relative flex items-center gap-2 py-0.5 pl-[3.25rem] sm:pl-[5.5rem] text-xs"
    >
      {/* Vertical stem connecting the two cards */}
      <span
        aria-hidden="true"
        className={`h-6 w-0.5 shrink-0 rounded-full ${
          isTight
            ? 'bg-amber-400 dark:bg-amber-500/80'
            : 'bg-gray-200 dark:bg-dusk-700'
        }`}
      />

      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {isTight && gapMinutes !== null && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
            <Icon name="alert" size={12} />
            {gapMinutes === 0 ? 'Back-to-back' : `${formatGapMinutes(gapMinutes)} gap`}
            {estimatedMinutes !== null && ` · ~${formatGapMinutes(estimatedMinutes)} ${mode === 'walking' ? 'walk' : 'travel'}`}
          </span>
        )}

        {showFreeGap && gapMinutes !== null && (
          <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 py-0.5 text-slate dark:bg-navy-900 dark:text-dusk-300">
            {formatGapMinutes(gapMinutes)} free
          </span>
        )}

        {!isTight && distanceKm !== null && estimatedMinutes !== null && (
          <span className="inline-flex items-center gap-1 text-slate dark:text-dusk-400 tabular-nums">
            <Icon name="route" size={12} className="shrink-0 opacity-75" />
            <span>
              {formatDistance(distanceKm)} · ~{formatGapMinutes(estimatedMinutes)}{' '}
              {mode === 'walking' ? 'walk' : 'travel'}
            </span>
          </span>
        )}

        {origin && destination && (
          <DirectionsButton
            origin={origin}
            destination={destination}
            mode={mode ?? 'driving'}
            variant="icon"
            className="[&>button]:h-7 [&>button]:w-7 [&>button]:min-h-0 [&>button]:min-w-0 [&>button]:rounded-full [&>button]:p-1 [&>button]:text-slate hover:[&>button]:text-primary-600 dark:hover:[&>button]:text-gold"
          />
        )}
      </div>
    </div>
  );
}
