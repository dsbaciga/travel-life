import type { ActivityOpeningCheck } from '../types/openingCheck';

const WEEKDAYS_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * A server `HH:MM` as the Chronicle shows times ("5:00 PM", the same engine as the row's own
 * time). A closing at 00:00 reads "midnight".
 */
export function formatClockTime(hhmm: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!match) return hhmm;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours % 24 === 0 && minutes === 0) return 'midnight';
  return new Date(Date.UTC(2000, 0, 1, hours % 24, minutes)).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  });
}

export interface OpeningVerdictText {
  /** Short, for the row's chip. */
  label: string;
  /** A full sentence, for the Details panel. */
  note: string;
  /** `warn` for a problem with the plan; `info` for a plain fact. */
  tone: 'warn' | 'info';
}

/**
 * The words for a verdict. The server decides what the hours mean (openingHours.service); this
 * only phrases it. Returns null when there is nothing worth saying.
 */
export function describeOpeningCheck(check: ActivityOpeningCheck | null | undefined): OpeningVerdictText | null {
  if (!check) return null;

  if (check.status === 'CLOSED') {
    if (check.closedAllDay && check.weekday !== undefined && WEEKDAYS[check.weekday]) {
      return {
        label: `Closed ${WEEKDAYS_PLURAL[check.weekday]}`,
        note: `This place is closed on ${WEEKDAYS_PLURAL[check.weekday]}, so a visit that day won't work.`,
        tone: 'warn',
      };
    }
    if (check.opensAt) {
      return {
        label: `Opens ${formatClockTime(check.opensAt)}`,
        note: `This place isn't open yet at the planned time. It opens at ${formatClockTime(check.opensAt)}.`,
        tone: 'warn',
      };
    }
    return {
      label: 'Closed then',
      note: 'This place looks closed at the planned time.',
      tone: 'warn',
    };
  }

  const closes = check.closesAt ? formatClockTime(check.closesAt) : null;
  if (closes && check.runsPastClosing) {
    return {
      label: `Runs past ${closes}`,
      note: `This place closes at ${closes}, and the visit runs past it.`,
      tone: 'warn',
    };
  }
  if (closes) {
    return { label: `Closes ${closes}`, note: `This place closes at ${closes}.`, tone: 'info' };
  }
  return null;
}
