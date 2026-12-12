import type { ActivityOpeningCheck } from '../types/openingCheck';

const WEEKDAYS_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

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
        label: `Opens ${check.opensAt}`,
        note: `This place isn't open yet at the planned time. It opens at ${check.opensAt}.`,
        tone: 'warn',
      };
    }
    return {
      label: 'Closed then',
      note: 'This place looks closed at the planned time.',
      tone: 'warn',
    };
  }

  if (check.closesAt && check.runsPastClosing) {
    return {
      label: `Runs past ${check.closesAt}`,
      note: `This place closes at ${check.closesAt}, and the visit runs past it.`,
      tone: 'warn',
    };
  }
  if (check.closesAt) {
    return { label: `Closes ${check.closesAt}`, note: `This place closes at ${check.closesAt}.`, tone: 'info' };
  }
  return null;
}
