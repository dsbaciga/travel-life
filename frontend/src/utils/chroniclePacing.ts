import type { ChronicleBlock } from './dayChronicle';
import { haversineKm } from './routePlanner';

export type DayPacingLevel = 'empty' | 'light' | 'balanced' | 'packed';

export interface DayPacingSummary {
  level: DayPacingLevel;
  /** Total explicit scheduled duration (minutes) across activities, custom items, and non-flight transport. */
  scheduledMinutes: number;
  /** Count of scheduled itinerary stops (activities, transport, custom items, check-in/out). */
  stopCount: number;
  /** Total intra-day distance (km) across consecutive mapped stops, excluding inter-city legs (> 80 km). */
  intraDayDistanceKm: number;
}

const INTER_CITY_LEG_KM = 80;

function blockDurationMinutes(block: ChronicleBlock): number {
  if (!block.time || block.allDay) return 0;
  const endStr =
    block.entityType === 'transportation' ? block.raw?.arrivalTime : block.raw?.endTime;
  if (!endStr) return 0;
  const startMs = Date.parse(block.time);
  const endMs = Date.parse(endStr);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return 0;
  // Cap single-block contribution at 12 hours so multi-day spans don't distort a single day.
  return Math.min(12 * 60, Math.round((endMs - startMs) / 60_000));
}

function isItineraryStop(block: ChronicleBlock): boolean {
  if (block.entityType === 'journal' || block.entityType === 'expense') return false;
  if (block.entityType === 'lodging' && block.stayRole === 'staying') return false;
  return true;
}

/**
 * Summarises how full a single day is by combining stop count, explicit scheduled hours,
 * and intra-day travel distance between consecutive mapped stops.
 */
export function computeDayPacing(blocks: readonly ChronicleBlock[]): DayPacingSummary {
  const stops = blocks.filter(isItineraryStop);
  if (stops.length === 0) {
    return { level: 'empty', scheduledMinutes: 0, stopCount: 0, intraDayDistanceKm: 0 };
  }

  let scheduledMinutes = 0;
  for (const b of stops) {
    scheduledMinutes += blockDurationMinutes(b);
  }

  let intraDayDistanceKm = 0;
  let prevPoint: { latitude: number; longitude: number } | null = null;
  for (const b of stops) {
    if (b.point) {
      if (prevPoint) {
        const km = haversineKm(prevPoint, b.point);
        if (km >= 0.05 && km <= INTER_CITY_LEG_KM) {
          intraDayDistanceKm += km;
        }
      }
      prevPoint = b.endPoint ?? b.point;
    }
  }

  const stopCount = stops.length;
  let level: DayPacingLevel;
  if (scheduledMinutes > 7 * 60 || stopCount >= 6 || intraDayDistanceKm > 15) {
    level = 'packed';
  } else if (scheduledMinutes >= 3 * 60 || stopCount >= 3 || intraDayDistanceKm >= 5) {
    level = 'balanced';
  } else {
    level = 'light';
  }

  return {
    level,
    scheduledMinutes,
    stopCount,
    intraDayDistanceKm: Math.round(intraDayDistanceKm * 10) / 10,
  };
}
