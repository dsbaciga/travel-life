import Icon from '../ui/Icon';
import { useState, useEffect, useMemo } from 'react';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import {
  dayIndicatorFromHome,
  formatClockTime,
  formatHourDifference,
  hoursBetweenZones,
  zoneAbbreviation,
} from '../../utils/localTime';

interface LocalTimeWidgetProps {
  tripTimezone: string; // IANA timezone like 'Europe/Paris'
  homeTimezone?: string; // User's home timezone, defaults to browser timezone
  locationName?: string; // Display name for the destination
  className?: string;
}

/**
 * Clock icon for the widget header
 */
function ClockIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <Icon name="schedule" className={className} />
  );
}

/**
 * Globe icon for home timezone
 */
function GlobeIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <Icon name="timezone" className={className} />
  );
}

/**
 * LocalTimeWidget - Displays current time at trip destination with home timezone comparison
 *
 * Features:
 * - Real-time clock updates every second
 * - Shows time difference from home timezone
 * - Displays timezone abbreviations
 * - Indicates if it's a different day at the destination
 * - Compact design with dark mode support
 */
export default function LocalTimeWidget({
  tripTimezone,
  homeTimezone,
  locationName,
  className = '',
}: LocalTimeWidgetProps) {
  const [currentTime, setCurrentTime] = useState(new Date());
  const resolveTz = useTimezoneResolver();

  // Home is the viewer's configured zone, then their browser's.
  const resolvedHomeTimezone = useMemo(
    () => resolveTz(homeTimezone),
    [homeTimezone, resolveTz]
  );

  // Check if timezones are the same
  const isSameTimezone = tripTimezone === resolvedHomeTimezone;

  // Update time every second
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  // Calculate derived values
  const tripTime = formatClockTime(currentTime, tripTimezone);
  const tripTimezoneAbbr = zoneAbbreviation(currentTime, tripTimezone);
  const homeTime = formatClockTime(currentTime, resolvedHomeTimezone);
  const homeTimezoneAbbr = zoneAbbreviation(currentTime, resolvedHomeTimezone);
  const timeDifference = hoursBetweenZones(tripTimezone, resolvedHomeTimezone);
  const timeDifferenceDisplay = formatHourDifference(timeDifference);
  const dayIndicator = dayIndicatorFromHome(tripTimezone, resolvedHomeTimezone);

  // Display name for destination
  const destinationLabel = locationName || tripTimezone.split('/').pop()?.replace(/_/g, ' ') || 'Destination';

  return (
    <div className={`card animate-fade-in ${className}`}>
      {/* Header */}
      <div className="flex items-center gap-2 mb-3">
        <ClockIcon className="w-5 h-5 text-primary-500 dark:text-gold" />
        <h3 className="font-semibold text-charcoal dark:text-warm-gray font-body text-sm">
          Local time
        </h3>
      </div>

      {/* Destination Time - Large Display */}
      <div className="mb-3">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-display font-bold text-charcoal dark:text-warm-gray tabular-nums">
            {tripTime}
          </span>
          <span className="text-sm font-medium text-slate dark:text-warm-gray/70">
            {tripTimezoneAbbr}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-1">
          <span className="text-sm text-slate dark:text-warm-gray/70 truncate">
            {destinationLabel}
          </span>
          {dayIndicator && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
              {dayIndicator}
            </span>
          )}
        </div>
      </div>

      {/* Time Difference Badge */}
      {!isSameTimezone && (
        <div className="mb-3">
          <span
            className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium
              ${timeDifference > 0
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                : timeDifference < 0
                  ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400'
                  : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
              }`}
          >
            {timeDifferenceDisplay} from home
          </span>
        </div>
      )}

      {/* Home Time - Compact Display */}
      {!isSameTimezone && (
        <div className="pt-3 border-t border-slate/10 dark:border-warm-gray/10">
          <div className="flex items-center gap-2">
            <GlobeIcon className="w-4 h-4 text-slate dark:text-warm-gray/50" />
            <span className="text-xs text-slate dark:text-warm-gray/60">Home</span>
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-lg font-body font-semibold text-charcoal/80 dark:text-warm-gray/80 tabular-nums">
              {homeTime}
            </span>
            <span className="text-xs text-slate dark:text-warm-gray/60">
              {homeTimezoneAbbr}
            </span>
          </div>
        </div>
      )}

      {/* Same timezone indicator */}
      {isSameTimezone && (
        <div className="pt-2">
          <span className="text-xs text-slate dark:text-warm-gray/60">
            Same as home timezone
          </span>
        </div>
      )}
    </div>
  );
}
