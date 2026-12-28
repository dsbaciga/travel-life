import { useState, useMemo } from 'react';
import type { TripWithColor } from './calendarUtils';
import {
  getDaysInMonth,
  getFirstDayOfMonth,
  getMonthName,
  isTripActiveOnDate,
  getTripsForMonth,
} from './calendarUtils';
import TripPopup from './TripPopup';

interface YearlyCalendarViewProps {
  year: number;
  trips: TripWithColor[];
}

const DAY_ABBREVS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function YearlyCalendarView({ year, trips }: YearlyCalendarViewProps) {
  const [selectedTrip, setSelectedTrip] = useState<TripWithColor | null>(null);
  const [popupPosition, setPopupPosition] = useState({ x: 0, y: 0 });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const months = useMemo(() => {
    return Array.from({ length: 12 }, (_, monthIndex) => {
      const daysInMonth = getDaysInMonth(year, monthIndex);
      const firstDay = getFirstDayOfMonth(year, monthIndex);
      const monthTrips = getTripsForMonth(trips, year, monthIndex);

      // Build day cells for this month
      const dayCells: { day: number; trips: TripWithColor[] }[] = [];

      // Empty cells before first day
      for (let i = 0; i < firstDay; i++) {
        dayCells.push({ day: 0, trips: [] });
      }

      // Day cells
      for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(year, monthIndex, day);
        const activeTrips = monthTrips.filter((trip) => isTripActiveOnDate(trip, date));
        dayCells.push({ day, trips: activeTrips });
      }

      // Fill to complete last row
      while (dayCells.length % 7 !== 0) {
        dayCells.push({ day: 0, trips: [] });
      }

      return {
        name: getMonthName(monthIndex, 'short'),
        monthIndex,
        dayCells,
      };
    });
  }, [year, trips]);

  const handleDayClick = (
    dayTrips: TripWithColor[],
    event: React.MouseEvent<HTMLElement>,
    day: string | null = null
  ) => {
    if (dayTrips.length === 0) return;
    setSelectedDay(day);

    // If multiple trips, show the first one (user can navigate from popup)
    setSelectedTrip(dayTrips[0]);
    if (event.clientX === 0 && event.clientY === 0) {
      const rect = event.currentTarget.getBoundingClientRect();
      setPopupPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    } else {
      setPopupPosition({ x: event.clientX, y: event.clientY });
    }
  };

  const dayKeyFor = (monthIndex: number, day: number): string | null =>
    day === 0 ? null : `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const isToday = (monthIndex: number, day: number): boolean => {
    if (day === 0) return false;
    const today = new Date();
    return (
      today.getFullYear() === year &&
      today.getMonth() === monthIndex &&
      today.getDate() === day
    );
  };

  return (
    <div className="grid grid-cols-1 min-[480px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {months.map(({ name, monthIndex, dayCells }) => (
        <div
          key={monthIndex}
          className="rounded-xl border border-gray-200 bg-cream dark:border-dusk-700 dark:bg-navy-900 p-2 w-full max-w-xs min-[480px]:max-w-none mx-auto"
        >
          {/* Month name */}
          <h4 className="font-display text-base font-semibold text-charcoal dark:text-white mb-2 text-center">
            {name}
          </h4>

          {/* Day headers */}
          <div className="grid grid-cols-7 gap-px mb-1">
            {DAY_ABBREVS.map((abbrev, i) => (
              <div
                key={i}
                className="text-center text-[10px] text-slate dark:text-dusk-400"
              >
                {abbrev}
              </div>
            ))}
          </div>

          {/* Day cells */}
          <div className="grid grid-cols-7 gap-px">
            {dayCells.map((cell, cellIndex) => {
              const hasTrips = cell.trips.length > 0;
              const tripColor = hasTrips ? cell.trips[0].color : undefined;
              const multipleTrips = cell.trips.length > 1;

              if (cell.day === 0) {
                return <div key={cellIndex} className="aspect-square" aria-hidden="true" />;
              }

              if (!hasTrips) {
                return (
                  <div
                    key={cellIndex}
                    className={`relative aspect-square flex items-center justify-center text-[10px] tabular-nums rounded-sm ${
                      isToday(monthIndex, cell.day)
                        ? 'bg-primary-500 text-white font-bold'
                        : 'text-slate dark:text-dusk-400'
                    }`}
                  >
                    <span>{cell.day}</span>
                  </div>
                );
              }

              return (
                <button
                  key={cellIndex}
                  type="button"
                  className="focus-ring relative aspect-square flex items-center justify-center text-[10px] tabular-nums rounded-sm cursor-pointer hover:ring-1 hover:ring-white/50"
                  style={{
                    backgroundColor: tripColor,
                    color: 'white',
                  }}
                  aria-label={`${cell.day}: ${cell.trips.map(t => t.title).join(', ')}`}
                  onClick={(e) => handleDayClick(cell.trips, e, dayKeyFor(monthIndex, cell.day))}
                  title={cell.trips.map((t) => t.title).join(', ')}
                >
                  <span className={multipleTrips ? 'font-bold' : ''}>
                    {cell.day}
                  </span>
                  {multipleTrips && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-white dark:bg-navy-200 rounded-full text-[6px] text-charcoal dark:text-navy-900 flex items-center justify-center">
                      {cell.trips.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {/* Trip popup */}
      {selectedTrip && (
        <TripPopup
          trip={selectedTrip}
          position={popupPosition}
          day={selectedDay}
          onClose={() => setSelectedTrip(null)}
        />
      )}
    </div>
  );
}
