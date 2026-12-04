import { useEffect, useMemo, useRef, useState } from 'react';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { useTripAgendaData } from '../../hooks/useTripAgendaData';
import { buildDayAgenda, tripDayKeys, type AgendaItem } from '../../utils/dayAgenda';
import { buildUnscheduledChronicle, unscheduledTitle } from '../../utils/dayChronicle';
import { createTripDayResolver, tripDayLabel } from '../../utils/tripDayNumber';
import { dayKeyInTimezone, formatDateOnly } from '../../utils/timezone';
import type { TabId } from '../trip-detail/tripDetailTabs';
import type { Activity } from '../../types/activity';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';
import type { Location } from '../../types/location';
import AgendaList from './AgendaList';
import AgendaMap from './AgendaMap';

interface ItineraryDayViewProps {
  tripId: number;
  tripStartDate: string | null;
  tripEndDate: string | null;
  tripTimezone: string | null;
  activities: Activity[];
  transportation: Transportation[];
  lodging: Lodging[];
  locations: Location[];
  /** Day to open on (YYYY-MM-DD), e.g. when arriving from the Overview. */
  initialDay?: string | null;
  /** Open one of the trip's editing tabs. */
  onOpenTab: (tab: TabId) => void;
  /** Open one item for editing, which is where it is given a date and time. */
  onEditItem: (tab: TabId, id: number) => void;
}

const KIND_LABEL = {
  activity: 'Activity',
  transportation: 'Transport',
  lodging: 'Stay',
  custom: 'Custom',
  food: 'Meal',
  journal: 'Journal',
  expense: 'Expense',
} as const;

/**
 * One day of a trip as a numbered list beside a map. Pick a day, and the
 * list and the pins share numbers. Below `lg` the list and the map are
 * alternatives behind a List / Map switch rather than stacked, so neither
 * is squeezed.
 */
export default function ItineraryDayView({
  tripId,
  tripStartDate,
  tripEndDate,
  tripTimezone,
  activities,
  transportation,
  lodging,
  locations,
  initialDay,
  onOpenTab,
  onEditItem,
}: ItineraryDayViewProps) {
  const resolveTz = useTimezoneResolver();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'list' | 'map'>('list');

  // The rest of what the Chronicle puts on a day: custom items, meals, journal entries, expenses.
  const { locationLinks, customItems, foodLogs, journalEntries, expenses } = useTripAgendaData(tripId);

  const resolveEntityTz = useMemo(
    () => (entityTimezone: string | null | undefined) => resolveTz(entityTimezone, tripTimezone),
    [resolveTz, tripTimezone]
  );

  // The trip's own date range, widened by any item scheduled outside it so
  // nothing is unreachable. A trip with no dates still gets its item days.
  const days = useMemo(() => {
    const keys = new Set(tripDayKeys(tripStartDate, tripEndDate));
    const add = (iso: string | null, timezone: string | null) => {
      const key = dayKeyInTimezone(iso, resolveEntityTz(timezone));
      if (key) keys.add(key);
    };
    activities.forEach((item) => add(item.startTime, item.timezone));
    transportation.forEach((item) => add(item.departureTime, item.startTimezone));
    lodging.forEach((item) => {
      add(item.checkInDate, item.timezone);
      add(item.checkOutDate, item.timezone);
    });
    customItems.forEach((item) => add(item.startTime, item.timezone));
    // Meals, journal entries and expenses hold a calendar date, not an instant.
    const addDate = (value: string | null | undefined) => {
      const key = value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
      if (key) keys.add(key);
    };
    foodLogs.forEach((item) => addDate(item.date));
    journalEntries.forEach((item) => addDate(item.date));
    expenses.forEach((item) => addDate(item.date));
    return [...keys].sort();
  }, [
    tripStartDate,
    tripEndDate,
    activities,
    transportation,
    lodging,
    customItems,
    foodLogs,
    journalEntries,
    expenses,
    resolveEntityTz,
  ]);

  const todayKey = dayKeyInTimezone(new Date().toISOString(), resolveTz(tripTimezone));
  const [chosenDay, setChosenDay] = useState<string | null>(initialDay ?? null);
  useEffect(() => {
    if (initialDay) setChosenDay(initialDay);
  }, [initialDay]);

  const day =
    chosenDay && days.includes(chosenDay)
      ? chosenDay
      : todayKey && days.includes(todayKey)
        ? todayKey
        : (days[0] ?? null);

  const agenda = useMemo<AgendaItem[]>(
    () =>
      day
        ? buildDayAgenda({
            activities,
            transportation,
            lodging,
            locations,
            locationLinks,
            customItems,
            foodLogs,
            journalEntries,
            expenses,
            dayKey: day,
            resolveTimezone: resolveEntityTz,
          })
        : [],
    [
      day,
      activities,
      transportation,
      lodging,
      locations,
      locationLinks,
      customItems,
      foodLogs,
      journalEntries,
      expenses,
      resolveEntityTz,
    ]
  );

  // The same list as the No day yet tab and the Chronicle's Triage tray.
  const unscheduled = useMemo(
    () =>
      buildUnscheduledChronicle({
        activities,
        transportation,
        customItems,
        foodLogs,
        journalEntries,
        expenses,
        locations,
        locationLinks,
        resolveTimezone: resolveEntityTz,
      }),
    [
      activities,
      transportation,
      customItems,
      foodLogs,
      journalEntries,
      expenses,
      locations,
      locationLinks,
      resolveEntityTz,
    ]
  );

  // Keep the chosen day's chip in view when it changes from outside.
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    stripRef.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [day]);

  if (days.length === 0) {
    return (
      <p className="py-8 text-center text-slate dark:text-dusk-400">
        This trip has no dates and nothing scheduled yet. Set the trip dates, or give an
        activity a time, and its days will appear here.
      </p>
    );
  }

  const dayInfo = createTripDayResolver(tripStartDate, tripEndDate, days);

  return (
    <div>
      <div
        ref={stripRef}
        className="flex gap-2 overflow-x-auto scrollbar-hide pb-2 mb-4"
        role="group"
        aria-label="Choose a day"
      >
        {days.map((key) => {
          const selected = key === day;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                setChosenDay(key);
                setActiveKey(null);
              }}
              className={`flex-none min-h-[44px] min-w-[4.5rem] px-3 py-1.5 rounded-lg border text-left transition-colors ${
                selected
                  ? 'border-primary-500 dark:border-gold bg-primary-50 dark:bg-gold/10'
                  : 'border-primary-500/15 dark:border-navy-700 hover:bg-primary-50/60 dark:hover:bg-navy-700/60'
              }`}
            >
              <span
                className={`block text-xs font-semibold ${
                  selected ? 'text-primary-700 dark:text-gold' : 'text-slate dark:text-dusk-400'
                }`}
              >
                {tripDayLabel(dayInfo(key))}
                {key === todayKey && ' · today'}
              </span>
              <span className="block text-sm font-medium text-charcoal dark:text-white whitespace-nowrap">
                {formatDateOnly(key, { weekday: 'short', month: 'short', day: 'numeric' })}
              </span>
            </button>
          );
        })}
      </div>

      <div
        className="lg:hidden inline-flex rounded-lg border border-primary-500/15 dark:border-navy-700 p-0.5 mb-3"
        role="group"
        aria-label="Show"
      >
        {(['list', 'map'] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            aria-pressed={mobilePane === pane}
            onClick={() => setMobilePane(pane)}
            className={`min-h-[40px] px-4 text-sm font-medium rounded-md capitalize transition-colors ${
              mobilePane === pane
                ? 'bg-primary-50 dark:bg-navy-700 text-primary-700 dark:text-white'
                : 'text-slate dark:text-dusk-400'
            }`}
          >
            {pane}
          </button>
        ))}
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-6">
        <div className={mobilePane === 'list' ? '' : 'hidden lg:block'}>
          <AgendaList
            items={agenda}
            activeKey={activeKey}
            onActiveChange={setActiveKey}
            onOpen={(item) => onOpenTab(item.tab)}
            alsoLabel={day === todayKey ? 'Also today' : 'Also on this day'}
          />

          {unscheduled.length > 0 && (
            <section className="mt-6" aria-labelledby="itinerary-unscheduled-heading">
              <div className="flex items-baseline justify-between gap-3 mb-1">
                <h3
                  id="itinerary-unscheduled-heading"
                  className="text-sm font-semibold text-charcoal dark:text-warm-gray"
                >
                  No day yet ({unscheduled.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onOpenTab('unscheduled')}
                  className="min-h-[44px] px-2 text-sm font-medium text-primary-600 dark:text-teal-300 hover:underline"
                >
                  See all
                </button>
              </div>
              <ul className="text-sm divide-y divide-primary-500/10 dark:divide-navy-700">
                {unscheduled.slice(0, 6).map((row) => (
                  <li key={row.key} className="flex items-center gap-2 min-w-0">
                    <span className="flex-none w-16 text-slate dark:text-dusk-400">
                      {KIND_LABEL[row.entityType]}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-charcoal dark:text-warm-gray">
                      {unscheduledTitle(row)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onEditItem(row.legacyTab, row.entityId)}
                      aria-label={`Schedule ${unscheduledTitle(row)}`}
                      className="flex-none min-h-[44px] px-2 font-medium text-primary-600 dark:text-teal-300 hover:underline"
                    >
                      Schedule
                    </button>
                  </li>
                ))}
                {unscheduled.length > 6 && (
                  <li className="py-2 text-slate dark:text-dusk-400">and {unscheduled.length - 6} more</li>
                )}
              </ul>
            </section>
          )}
        </div>

        <div
          className={`${
            mobilePane === 'map' ? '' : 'hidden lg:block'
          } h-[60vh] lg:h-[calc(100vh-18rem)] lg:min-h-[420px] lg:sticky lg:top-48`}
        >
          <AgendaMap items={agenda} activeKey={activeKey} onSelect={setActiveKey} className="h-full" />
        </div>
      </div>
    </div>
  );
}
