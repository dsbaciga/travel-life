/**
 * TripCalendarWidget - Full calendar view showing trips as colored bars
 * Supports monthly and yearly views with navigation to past years and up to 3 years in future
 * Replaces the GitHub-style heatmap with a more detailed calendar visualization
 */

import Icon from '../ui/Icon';
import SegmentedControl from '../ui/SegmentedControl';
import { useState, useEffect, useMemo } from 'react';
import tripService from '../../services/trip.service';
import { Skeleton } from '../Skeleton';
import {
  assignTripColors,
  filterVisibleTrips,
  getMonthName,
  getTripsForMonth,
  getTripsForYear,
  canNavigateToYear,
  type TripWithColor,
} from './calendar/calendarUtils';
import MonthlyCalendarView from './calendar/MonthlyCalendarView';
import YearlyCalendarView from './calendar/YearlyCalendarView';

type ViewMode = 'monthly' | 'yearly';

export default function TripCalendarWidget() {
  const [isLoading, setIsLoading] = useState(true);
  const [trips, setTrips] = useState<TripWithColor[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('monthly');

  const today = new Date();
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());

  useEffect(() => {
    loadTrips();
  }, []);

  const loadTrips = async () => {
    try {
      // Fetch all trips (no pagination limit for calendar)
      const response = await tripService.getTrips({ limit: 1000 });
      const visibleTrips = filterVisibleTrips(response.trips);
      const tripsWithColors = assignTripColors(visibleTrips);
      setTrips(tripsWithColors);
    } catch (error) {
      console.error('Failed to load trips:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const legendTrips = useMemo(() => {
    return viewMode === 'monthly'
      ? getTripsForMonth(trips, currentYear, currentMonth)
      : getTripsForYear(trips, currentYear);
  }, [trips, viewMode, currentYear, currentMonth]);

  const maxYear = today.getFullYear() + 3;

  const canGoNext = useMemo(() => {
    if (viewMode === 'yearly') {
      return canNavigateToYear(currentYear + 1);
    }
    // Monthly: can go to next month if within year range
    if (currentMonth === 11) {
      return canNavigateToYear(currentYear + 1);
    }
    return true;
  }, [viewMode, currentYear, currentMonth]);

  const handlePrevious = () => {
    if (viewMode === 'yearly') {
      setCurrentYear((y) => y - 1);
    } else {
      if (currentMonth === 0) {
        setCurrentMonth(11);
        setCurrentYear((y) => y - 1);
      } else {
        setCurrentMonth((m) => m - 1);
      }
    }
  };

  const handleNext = () => {
    if (!canGoNext) return;

    if (viewMode === 'yearly') {
      setCurrentYear((y) => y + 1);
    } else {
      if (currentMonth === 11) {
        setCurrentMonth(0);
        setCurrentYear((y) => y + 1);
      } else {
        setCurrentMonth((m) => m + 1);
      }
    }
  };

  const handleToday = () => {
    setCurrentYear(today.getFullYear());
    setCurrentMonth(today.getMonth());
  };

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    // Reset to current date when switching views
    setCurrentYear(today.getFullYear());
    setCurrentMonth(today.getMonth());
  };

  if (isLoading) {
    return (
      <div className="panel">
        <div className="flex items-center gap-3 mb-6">
          <Skeleton className="w-10 h-10 rounded-xl" />
          <Skeleton className="h-6 w-48 rounded" />
        </div>
        <Skeleton className="h-64 w-full rounded" />
      </div>
    );
  }

  return (
    <div className="panel">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary-50 dark:bg-navy-900 flex items-center justify-center text-primary-700 dark:text-teal-300 flex-none">
            <Icon name="calendar" size={20} />
          </div>
          <h2 className="font-display text-lg font-semibold text-charcoal dark:text-white">
            Trip calendar
          </h2>
        </div>

        {/* View mode toggle */}
        <SegmentedControl
          ariaLabel="Calendar view"
          value={viewMode}
          onChange={handleViewModeChange}
          options={[
            { value: 'monthly', label: 'Monthly' },
            { value: 'yearly', label: 'Yearly' },
          ]}
        />
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={handlePrevious}
          className="btn-ghost-sm !px-2"
          aria-label="Previous"
        >
          <Icon name="chevronLeft" size={16} />
        </button>

        <div className="flex items-center gap-3">
          <h3 className="font-display text-lg font-semibold tabular-nums text-charcoal dark:text-white">
            {viewMode === 'monthly'
              ? `${getMonthName(currentMonth)} ${currentYear}`
              : currentYear}
          </h3>
          <button
            onClick={handleToday}
            className="btn-ghost-sm"
          >
            Today
          </button>
        </div>

        <button
          onClick={handleNext}
          disabled={!canGoNext}
          className="btn-ghost-sm !px-2"
          aria-label="Next"
          title={!canGoNext ? `Cannot navigate beyond ${maxYear}` : undefined}
        >
          <Icon name="chevronRight" size={16} />
        </button>
      </div>

      {/* Calendar view */}
      {viewMode === 'monthly' ? (
        <MonthlyCalendarView year={currentYear} month={currentMonth} trips={trips} />
      ) : (
        <YearlyCalendarView year={currentYear} trips={trips} />
      )}

      {/* Legend - only show trips visible in current view */}
      <div className="mt-4 pt-4 border-t border-gray-200 dark:border-dusk-700">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate dark:text-dusk-400">
          <span className="eyebrow">Trips</span>
          {legendTrips.slice(0, 6).map((trip) => (
            <div key={trip.id} className="flex items-center gap-1.5">
              <div
                className="w-3 h-3 rounded-sm"
                style={{ backgroundColor: trip.color }}
              />
              <span className="truncate max-w-[100px]">{trip.title}</span>
            </div>
          ))}
          {legendTrips.length > 6 && (
            <span className="tabular-nums">+{legendTrips.length - 6} more</span>
          )}
          {legendTrips.length === 0 && (
            <span className="italic">No trips to display</span>
          )}
        </div>
      </div>
    </div>
  );
}
