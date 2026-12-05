import { useState } from "react";
import { Link } from "react-router";
import Icon from "../ui/Icon";
import type { Trip } from "../../types/trip";
import type { TripTag } from "../../types/tag";
import type { Checklist } from "../../types/checklist";
import { useTripTint, withAlpha } from "../../hooks/useTripTint";
import { useTripCoverPhotoUrl } from "../../hooks/useTripCoverPhotoUrl";
import TripSeriesBadge from "../TripSeriesBadge";
import TripHeaderActions from "../TripHeaderActions";
import MarkdownRenderer from "../MarkdownRenderer";
import JetLagCalculator from "../JetLagCalculator";
import OfflineStatusBadge from "../pwa/OfflineStatusBadge";
import SyncStatus from "../pwa/SyncStatus";
import DataFreshnessIndicator from "../pwa/DataFreshnessIndicator";
import {
  formatTripDates,
  formatTripDuration,
  getTripDateStatus,
} from "../../utils/dateFormat";

/** Remembers, per device, whether the "Trip details" disclosure is open. */
export const TRIP_DETAILS_OPEN_KEY = "travel-life:trip-details-open";

function readDetailsOpen(): boolean {
  try {
    return localStorage.getItem(TRIP_DETAILS_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

interface TripCompactHeaderProps {
  trip: Trip;
  tags: TripTag[];
  checklists: Checklist[];
  userTimezone: string;
  headerRef: React.RefObject<HTMLDivElement | null>;
  onManageTags: () => void;
  onShare: () => void;
  onDuplicate: () => void;
}

/**
 * The trip header for the Chronicle: title, status, dates and actions
 * in one block. The description, tags, checklists and jet lag calculator sit
 * behind a "Trip details" disclosure so the itinerary starts near the top of
 * the page. The cover photo shows as a small thumbnail beside the title and in full at the top of the disclosure. A full-editor visit (`?tab=`) keeps the full `TripHeroHeader`, which uses it as the background.
 */
export default function TripCompactHeader({
  trip,
  tags,
  checklists,
  userTimezone,
  headerRef,
  onManageTags,
  onShare,
  onDuplicate,
}: TripCompactHeaderProps) {
  const [detailsOpen, setDetailsOpen] = useState(readDetailsOpen);
  const { accent } = useTripTint(trip.coverColor);
  const coverPhotoUrl = useTripCoverPhotoUrl(trip);

  const toggleDetails = () => {
    const next = !detailsOpen;
    setDetailsOpen(next);
    try {
      localStorage.setItem(TRIP_DETAILS_OPEN_KEY, next ? "1" : "0");
    } catch {
      // Storage can be blocked; the disclosure still works for this visit.
    }
  };

  const duration = formatTripDuration(trip.startDate, trip.endDate);
  const dateStatus = getTripDateStatus(trip.startDate, trip.endDate);
  const isActive = !!dateStatus && (dateStatus.includes("progress") || dateStatus.includes("today"));
  const showJetLag = !!trip.timezone && !!userTimezone && trip.timezone !== userTimezone;
  const hasDetails =
    !!coverPhotoUrl || !!trip.description || tags.length > 0 || checklists.length > 0 || showJetLag || !!trip.series || !!trip.tripType;

  return (
    <div
      ref={headerRef}
      className="mb-3 sm:mb-4 rounded-2xl border border-l-4 border-primary-100 dark:border-gold/20 bg-white dark:bg-navy-800 shadow-sm"
      style={accent ? { borderColor: withAlpha(accent.ring, 0.55), borderLeftColor: accent.ring } : undefined}
    >
      <div className="flex items-center justify-between gap-3 px-3 py-2.5 sm:px-5 sm:py-3">
        {/* The cover as a small thumbnail, no taller than the title block, so it adds no height */}
        {coverPhotoUrl && (
          <img
            src={coverPhotoUrl}
            alt=""
            data-testid="trip-cover-thumbnail"
            className="h-10 w-10 flex-none rounded-lg object-cover sm:h-12 sm:w-12"
          />
        )}
        <div className="min-w-0 flex-1">
          <h1
            title={trip.title}
            className="font-display font-semibold tracking-tight text-xl sm:text-2xl leading-tight text-charcoal dark:text-warm-gray truncate"
          >
            {trip.title}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-slate dark:text-dusk-400">
            <span className="inline-flex items-center rounded px-2 py-0.5 text-xs font-medium bg-primary-50 text-primary-800 dark:bg-navy-700 dark:text-warm-gray">
              {trip.status}
            </span>
            <span className="eyebrow tabular-nums">{formatTripDates(trip.startDate, trip.endDate)}</span>
            {duration && <span className="eyebrow tabular-nums">· {duration}</span>}
            {dateStatus && dateStatus.toLowerCase() !== trip.status.toLowerCase() && (
              <span className={`eyebrow tabular-nums ${isActive ? "text-green-600 dark:text-green-400 font-medium" : ""}`}>
                · {dateStatus}
              </span>
            )}
            <OfflineStatusBadge tripId={trip.id} size="sm" showLabel />
            <SyncStatus tripId={String(trip.id)} compact />
            <DataFreshnessIndicator tripId={String(trip.id)} showRefreshButton={false} />
            {hasDetails && (
              <button
                type="button"
                onClick={toggleDetails}
                aria-expanded={detailsOpen}
                aria-controls="trip-details-panel"
                className="inline-flex items-center gap-1 rounded font-medium text-primary-600 dark:text-teal-300 hover:underline min-h-[28px] [@media(pointer:coarse)]:min-h-[44px]"
              >
                <Icon
                  name="chevronRight"
                  size={16}
                  className={`transition-transform ${detailsOpen ? "rotate-90" : ""}`}
                />
                Trip details
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-none items-center gap-2">
          <TripHeaderActions
            tripId={trip.id}
            tripTitle={trip.title}
            tagsCount={tags.length}
            onManageTags={onManageTags}
            onShare={onShare}
            onDuplicate={onDuplicate}
            archived={trip.archived}
            variant="compact"
          />
        </div>
      </div>

      {hasDetails && detailsOpen && (
        <div
          id="trip-details-panel"
          className="border-t border-primary-100 dark:border-gold/20 px-3 py-3 sm:px-5 space-y-3"
        >
          {coverPhotoUrl && (
            <img
              src={coverPhotoUrl}
              alt=""
              data-testid="trip-cover-full"
              className="max-h-64 w-full rounded-xl object-cover"
            />
          )}

          {(trip.tripType || trip.series) && (
            <div className="flex flex-wrap items-center gap-2">
              {trip.tripType && (
                <span className="px-3 py-1 text-sm font-medium rounded bg-primary-100 text-primary-800 dark:bg-primary-900/30 dark:text-primary-300">
                  {trip.tripTypeEmoji && <span className="mr-1">{trip.tripTypeEmoji}</span>}
                  {trip.tripType}
                </span>
              )}
              {trip.series && (
                <TripSeriesBadge
                  seriesId={trip.series.id}
                  seriesName={trip.series.name}
                  seriesOrder={trip.seriesOrder}
                />
              )}
            </div>
          )}

          {trip.description && (
            <div className="text-gray-700 dark:text-dusk-300 break-words [overflow-wrap:anywhere]">
              <MarkdownRenderer content={trip.description} />
            </div>
          )}

          {tags.length > 0 && (
            <div className="flex flex-wrap gap-2 max-w-full">
              {tags.map((tag) => (
                // Dynamic tag colors require CSS variables - cannot be moved to static CSS
                <span
                  key={tag.id}
                  className="px-2 sm:px-3 py-1 rounded-full text-xs sm:text-sm font-medium tag-colored break-words"
                  style={{
                    "--tag-bg-color": tag.color || "#3B82F6",
                    "--tag-text-color": tag.textColor || "#FFFFFF",
                  }}
                >
                  {tag.name}
                </span>
              ))}
            </div>
          )}

          {checklists.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {checklists.map((checklist) => (
                <Link
                  key={checklist.id}
                  to={`/checklists/${checklist.id}`}
                  className="px-3 py-1 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/20 dark:hover:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-lg text-sm font-medium text-blue-700 dark:text-blue-300 transition-colors"
                >
                  📋 {checklist.name}
                  {checklist.stats && (
                    <span className="ml-2 opacity-70">
                      {checklist.stats.checked}/{checklist.stats.total}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          )}

          {showJetLag && trip.timezone && (
            <JetLagCalculator
              homeTimezone={userTimezone}
              tripTimezone={trip.timezone}
              className="md:w-1/2"
            />
          )}
        </div>
      )}
    </div>
  );
}
