import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router';
import { formatTripDates, getTripDateStatus } from '../utils/dateFormat';
import type { Trip } from '../types/trip';
import Icon from './ui/Icon';

interface FloatingTripHeaderProps {
  trip: Trip;
  observeRef: React.RefObject<HTMLElement | null>;
  /** Set while a full-editor visit is open; shows a way back to the Chronicle. */
  onBackToChronicle?: () => void;
}

/**
 * Floating context bar that appears when the main trip header scrolls out of view.
 * Shows trip name, dates, and countdown status.
 */
/**
 * CSS variable holding the height the floating header currently occupies (0px when it is
 * hidden or not rendered). Sticky elements below the navbar offset themselves by it.
 */
export const FLOATING_HEADER_HEIGHT_VAR = '--trip-floating-header-h';

export default function FloatingTripHeader({ trip, observeRef, onBackToChronicle }: FloatingTripHeaderProps) {
  const [isVisible, setIsVisible] = useState(false);
  const barRef = useRef<HTMLDivElement | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const observedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    // Create intersection observer
    observerRef.current = new IntersectionObserver(
      ([entry]) => {
        // Show floating header when the main header is NOT visible
        setIsVisible(!entry.isIntersecting);
      },
      {
        // Trigger when header completely leaves viewport
        threshold: 0,
        // Use mobile navbar height (64px/h-16) as minimum to ensure no gap
        // On desktop (80px/h-20), floating header appears 16px early which is preferable
        rootMargin: '-64px 0px 0px 0px',
      }
    );

    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      observedRef.current = null;
    };
  }, []);

  // Follow the header element. Each trip layout renders its own header, so the element behind
  // the ref changes when the layout does; an observer left on the removed element reports
  // "not intersecting" forever and the bar would sit on top of the new header.
  useEffect(() => {
    const observer = observerRef.current;
    const element = observeRef.current;
    if (!observer || element === observedRef.current) return;
    observer.disconnect();
    observedRef.current = element;
    if (element) observer.observe(element);
  });

  // Publish the rendered height (0 when display:none on phones / short screens).
  useEffect(() => {
    const root = document.documentElement;
    const bar = barRef.current;
    if (!isVisible || !bar) {
      root.style.removeProperty(FLOATING_HEADER_HEIGHT_VAR);
      return;
    }
    const publish = () => root.style.setProperty(FLOATING_HEADER_HEIGHT_VAR, `${bar.offsetHeight}px`);
    publish();
    window.addEventListener('resize', publish);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(publish) : null;
    ro?.observe(bar);
    return () => {
      window.removeEventListener('resize', publish);
      ro?.disconnect();
      root.style.removeProperty(FLOATING_HEADER_HEIGHT_VAR);
    };
  }, [isVisible]);

  // Don't render if not visible
  if (!isVisible) return null;

  const dateStatus = getTripDateStatus(trip.startDate, trip.endDate);
  const isActive = dateStatus?.includes('progress') || dateStatus?.includes('today');

  return (
    <div
      ref={barRef}
      className="max-sm:hidden [@media(max-height:600px)]:hidden fixed top-16 sm:top-20 left-0 right-0 z-30 bg-white/95 dark:bg-dusk-800/95 backdrop-blur-sm border-b border-gray-200 dark:border-dusk-700 shadow-md transform animate-slide-in-down"
      role="banner"
      aria-label="Trip quick info"
    >
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-2 sm:py-3">
        <div className="flex items-center justify-between gap-4">
          {/* Left: Trip info */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <p className="text-sm sm:text-base font-semibold text-charcoal dark:text-white truncate">
              {trip.title}
            </p>
            {trip.tripType && (
              <span className="hidden sm:inline text-xs px-2 py-0.5 rounded bg-primary-100/80 dark:bg-primary-900/30 text-primary-800 dark:text-primary-300 whitespace-nowrap">
                {trip.tripTypeEmoji && <span className="mr-1">{trip.tripTypeEmoji}</span>}
                {trip.tripType}
              </span>
            )}
            <span className="hidden sm:inline-block h-4 w-px bg-gray-300 dark:bg-dusk-600" />
            <span className="hidden sm:inline text-xs sm:text-sm text-gray-600 dark:text-dusk-400">
              {formatTripDates(trip.startDate, trip.endDate)}
            </span>
            {dateStatus && (
              <>
                <span className="hidden md:inline-block h-4 w-px bg-gray-300 dark:bg-dusk-600" />
                <span
                  className={`hidden md:inline text-xs sm:text-sm ${
                    isActive
                      ? 'text-green-600 dark:text-green-400 font-medium'
                      : 'text-gray-500 dark:text-dusk-400'
                  }`}
                >
                  {dateStatus}
                </span>
              </>
            )}
          </div>

          {/* Right: Back to Chronicle (full-editor visits) and Edit */}
          {onBackToChronicle && (
            <button
              type="button"
              onClick={onBackToChronicle}
              className="flex-shrink-0 inline-flex items-center gap-1 min-h-[44px] px-3 text-xs sm:text-sm font-semibold text-primary-600 dark:text-teal-300 hover:bg-primary-50 dark:hover:bg-navy-800 rounded-lg transition-colors"
            >
              <Icon name="chevronLeft" size={16} />
              Back to Chronicle
            </button>
          )}
          <Link
            to={`/trips/${trip.id}/edit`}
            className="flex-shrink-0 inline-flex items-center min-h-[44px] px-3 text-xs sm:text-sm font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors"
          >
            Edit
          </Link>
        </div>
      </div>
    </div>
  );
}
