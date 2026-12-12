import { useMemo, useState } from 'react';
import type { Activity } from '../../types/activity';
import type { WeatherDisplay } from '../../types/weather';
import { findRainHint, outdoorActivityCounts } from '../../utils/rainPlan';
import Notice from '../ui/Notice';

interface ChronicleRainNoticeProps {
  tripId: number;
  days: readonly string[];
  weatherByDay: Record<string, WeatherDisplay>;
  /** Today in the trip's zone. */
  todayKey: string | null;
  activities: readonly Activity[];
  resolveEntityTz: (entityTz: string | null | undefined) => string;
  getDayLabel: (day: string) => string;
  /** Opens a day. The parent guards unsaved edits. */
  onGoToDay: (day: string) => void;
  /**
   * Days another surface already speaks for (a Plan B swap banner). The hint never names these, so
   * the two never show for the same day, whether or not that banner was dismissed.
   */
  skipDays?: ReadonlySet<string>;
}

const storageKey = (tripId: number) => `travel-life:rain-hint-dismissed:${tripId}`;

function loadDismissed(tripId: number): Set<string> {
  try {
    const raw = window.sessionStorage.getItem(storageKey(tripId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((d): d is string => typeof d === 'string') : []);
  } catch {
    return new Set();
  }
}

/**
 * One dismissible hint in Plan: rain is likely on an upcoming day that has outdoor plans, and
 * another day looks dry. It only points at the dry day. Swapping the days' plans would be a
 * run of separate saves with no way to roll back half of them, so the move stays the user's.
 */
export default function ChronicleRainNotice({
  tripId,
  days,
  weatherByDay,
  todayKey,
  activities,
  resolveEntityTz,
  getDayLabel,
  onGoToDay,
  skipDays,
}: ChronicleRainNoticeProps) {
  const [dismissed, setDismissed] = useState(() => loadDismissed(tripId));
  const outdoorCounts = useMemo(
    () => outdoorActivityCounts(activities, resolveEntityTz),
    [activities, resolveEntityTz]
  );
  const hint = useMemo(
    () =>
      findRainHint({
        days,
        weatherByDay,
        todayKey,
        outdoorCounts,
        dismissed: skipDays && skipDays.size > 0 ? new Set([...dismissed, ...skipDays]) : dismissed,
      }),
    [days, weatherByDay, todayKey, outdoorCounts, dismissed, skipDays]
  );
  if (!hint) return null;

  const dismiss = () => {
    const next = new Set(dismissed).add(hint.rainDay);
    setDismissed(next);
    try {
      window.sessionStorage.setItem(storageKey(tripId), JSON.stringify([...next]));
    } catch {
      // Storage can be blocked; the hint then just comes back on the next visit.
    }
  };

  const rainLabel = getDayLabel(hint.rainDay);
  const dryLabel = hint.dryDay ? getDayLabel(hint.dryDay) : null;

  return (
    <Notice tone="info" role="status" className="items-center">
      <div data-testid="rain-notice" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="min-w-0">
          Rain likely on {rainLabel}.{dryLabel ? ` ${dryLabel} looks dry.` : ''}
        </p>
        <span className="flex shrink-0 items-center gap-3">
          {hint.dryDay && (
            <button type="button" onClick={() => onGoToDay(hint.dryDay as string)} className="btn-link-sm">
              Go to {dryLabel}
            </button>
          )}
          <button type="button" onClick={dismiss} className="btn-link-sm">
            Dismiss
          </button>
        </span>
      </div>
    </Notice>
  );
}
