/** `GET /api/trips/:tripId/opening-checks`: what a place's opening hours say about one planned visit. */
export interface ActivityOpeningCheck {
  activityId: number;
  status: 'OPEN' | 'CLOSED';
  /** Local weekday of the visit, 0 = Sunday. */
  weekday?: number;
  /** CLOSED: no hours at all that weekday. */
  closedAllDay?: boolean;
  /** CLOSED: local `HH:MM` the place opens later that day. */
  opensAt?: string | null;
  /** OPEN: local `HH:MM` it closes, null when it never does. */
  closesAt?: string | null;
  /** OPEN: the visit ends after closing time. */
  runsPastClosing?: boolean;
}

export interface OpeningChecksResponse {
  checks: ActivityOpeningCheck[];
}
