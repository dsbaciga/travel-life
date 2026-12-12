/** A coordinate pair as [latitude, longitude], the order Leaflet draws in. */
export type LatLngTuple = [number, number];

/** The caller's own recorded route, simplified on the server. */
export interface RecordedRoute {
  date: string | null;
  timezone: string;
  /** Pieces of the trail; a new piece starts after a hole in the recording. */
  segments: LatLngTuple[][];
  distanceMeters: number;
  pointCount: number;
  rawPointCount: number;
  droppedPoor: number;
  startedAt: string | null;
  endedAt: string | null;
}

export interface TrackDaySummary {
  date: string;
  pointCount: number;
  distanceMeters: number;
}

export interface TrackSummary {
  timezone: string;
  days: TrackDaySummary[];
  totalDistanceMeters: number;
}

export interface SkippedItemHint {
  id: number;
  name: string;
}

export interface UnloggedStopHint {
  latitude: number;
  longitude: number;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
}

export interface RouteVisits {
  date: string;
  timezone: string;
  coverage: { fraction: number; good: boolean };
  skipped: SkippedItemHint[];
  stops: UnloggedStopHint[];
}
