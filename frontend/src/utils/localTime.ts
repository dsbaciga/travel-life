/** Format a clock time ("3:05 PM") in a zone; an invalid zone falls back to the device's clock. */
export function formatClockTime(date: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: timezone,
    }).format(date);
  } catch {
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }
}

/** A zone's short name ("PST", "CET") at a moment, with a readable fallback for an invalid zone. */
export function zoneAbbreviation(date: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZoneName: 'short',
      timeZone: timezone,
    }).formatToParts(date);

    const tzPart = parts.find((part) => part.type === 'timeZoneName');
    return tzPart?.value || timezone.split('/').pop() || '';
  } catch {
    return timezone.split('/').pop()?.replace(/_/g, ' ') || 'Local';
  }
}

/** Hours `timezone1` is ahead of `timezone2` right now (negative when behind); 0 if it can't be worked out. */
export function hoursBetweenZones(timezone1: string, timezone2: string): number {
  try {
    const now = new Date();
    const getOffset = (tz: string): number => {
      const date = new Date(now.toLocaleString('en-US', { timeZone: tz }));
      const utcDate = new Date(now.toLocaleString('en-US', { timeZone: 'UTC' }));
      return (date.getTime() - utcDate.getTime()) / (1000 * 60 * 60);
    };
    return getOffset(timezone1) - getOffset(timezone2);
  } catch {
    return 0;
  }
}

/** "+8 hours", "-5:30", "Same time". */
export function formatHourDifference(hours: number): string {
  if (hours === 0) return 'Same time';

  const absHours = Math.abs(hours);
  const sign = hours > 0 ? '+' : '-';

  if (Number.isInteger(absHours)) {
    return `${sign}${absHours} hour${absHours === 1 ? '' : 's'}`;
  }

  // Half hours (e.g., India's +5:30)
  const wholeHours = Math.floor(absHours);
  const minutes = Math.round((absHours - wholeHours) * 60);

  if (wholeHours === 0) {
    return `${sign}${minutes} min`;
  }

  return `${sign}${wholeHours}:${minutes.toString().padStart(2, '0')}`;
}

/** The trip zone's weekday ("Tue") when it is a different day than at home right now, else null. */
export function dayIndicatorFromHome(tripTimezone: string, homeTimezone: string): string | null {
  try {
    const now = new Date();
    const tripDay = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: tripTimezone }).format(now);
    const homeDay = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: homeTimezone }).format(now);
    return tripDay !== homeDay ? tripDay : null;
  } catch {
    return null;
  }
}
