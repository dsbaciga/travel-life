import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../lib/queryKeys';
import { useUser } from '../store/authStore';
import Icon from '../components/ui/Icon';
import OnThisDayWidget from '../components/widgets/OnThisDayWidget';
import DeadlinesWidget from '../components/widgets/DeadlinesWidget';
import YearInReviewWidget from '../components/widgets/YearInReviewWidget';
import RecentlyViewedWidget from '../components/widgets/RecentlyViewedWidget';
import PendingInvitations from '../components/PendingInvitations';
import AgendaList from '../components/agenda/AgendaList';
import TodayMap from '../components/today/TodayMap';
import PlanningTripCard from '../components/home/PlanningTripCard';
import HeroTripSwitcher, { type HeroTripSwitcherProps } from '../components/home/HeroTripSwitcher';
import HomeStatsStrip from '../components/home/HomeStatsStrip';
import TripPipelineSection from '../components/home/TripPipelineSection';
import RecentCompletedTripsSection from '../components/home/RecentCompletedTripsSection';
import DocumentAlertsCard from '../components/home/DocumentAlertsCard';
import TripWrapUpDashboardCard from '../components/trip-wrap-up/TripWrapUpDashboardCard';
import GettingStartedCard from '../components/home/GettingStartedCard';
import { usePullToRefresh, PullToRefreshIndicator } from '../hooks/usePullToRefresh';
import { useActiveTrip, getDayOfTrip, getTripLength } from '../hooks/useActiveTrip';
import { useTripAgendaData } from '../hooks/useTripAgendaData';
import { useTimezoneResolver } from '../hooks/useTimezoneResolver';
import { buildDayAgenda, type AgendaItem } from '../utils/dayAgenda';
import { dayKeyInTimezone } from '../utils/timezone';
import { tripLinks } from '../utils/tripLinks';
import tripService from '../services/trip.service';
import pdfImportService from '../services/pdfImport.service';
import savedLinkService from '../services/savedLink.service';
import { TripStatus, type Trip } from '../types/trip';

/**
 * Whole days from today until a date-only trip start. Today is the calendar day in the trip's
 * zone; both days are read as calendar dates, so the difference is whole days.
 */
function daysUntil(startDate: string | null | undefined, todayKey: string): number | null {
  if (!startDate || !todayKey) return null;
  const start = Date.parse(`${startDate.split('T')[0]}T00:00:00Z`);
  const today = Date.parse(`${todayKey}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(today)) return null;
  return Math.round((start - today) / 86_400_000);
}

/**
 * Home: an adaptive travel hub.
 *
 * The primary hero adapts to the user's current phase:
 * - On a trip: "Today" with the day's agenda synced to numbered pins on the map.
 * - Planning / upcoming / dream placeholder: a planning workbench showing what is
 *   already in place and what still needs attention, with direct jump-ins.
 * - Between trips: a clean prompt to start a trip or revisit past travels.
 *
 * Always-present hub elements (inbox, deadlines, document alerts, travel stats,
 * all-trips map fallback, other upcoming & dream trips, recent completed trips,
 * and memories) keep the page useful regardless of travel phase.
 */
export default function DashboardPage() {
  const user = useUser();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const resolveTz = useTimezoneResolver();
  const [refreshKey, setRefreshKey] = useState(0);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [selectedTripId, setSelectedTripId] = useState<number | null>(null);

  const { trip: activeTrip } = useActiveTrip();

  // Shares the exact query key and fetch as useActiveTrip and RecentlyViewedWidget.
  const { data: allTrips = [], isSuccess: tripsLoaded } = useQuery<Trip[]>({
    queryKey: queryKeys.trips.activeCandidates(),
    queryFn: async () => {
      const response = await tripService.getTrips({ limit: 50, sort: 'startDate-asc' });
      return response.trips;
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!user,
  });

  // Cycleable hero trips: In Progress, Planned, and Planning, ordered by status then earliest start date.
  const heroCandidates = useMemo<Trip[]>(() => {
    const rank: Partial<Record<Trip['status'], number>> = {
      [TripStatus.IN_PROGRESS]: 0,
      [TripStatus.PLANNED]: 1,
      [TripStatus.PLANNING]: 2,
    };
    return allTrips
      .filter((t) => !t.archived && rank[t.status] !== undefined)
      .sort((a, b) => {
        const rankDiff = (rank[a.status] ?? 99) - (rank[b.status] ?? 99);
        if (rankDiff !== 0) return rankDiff;
        const startA = a.startDate ? Date.parse(a.startDate) : Number.MAX_SAFE_INTEGER;
        const startB = b.startDate ? Date.parse(b.startDate) : Number.MAX_SAFE_INTEGER;
        return startA - startB;
      });
  }, [allTrips]);

  const featuredIndex = useMemo(() => {
    if (heroCandidates.length === 0) return -1;
    if (selectedTripId != null) {
      const idx = heroCandidates.findIndex((t) => t.id === selectedTripId);
      if (idx !== -1) return idx;
    }
    return 0;
  }, [heroCandidates, selectedTripId]);

  // Fall back to the first Dream trip placeholder when there is no In Progress / Planned / Planning trip.
  const featuredTrip = useMemo<Trip | null>(() => {
    if (featuredIndex >= 0) return heroCandidates[featuredIndex];
    if (activeTrip) return activeTrip;
    return allTrips.find((t) => !t.archived && t.status === TripStatus.DREAM) ?? null;
  }, [featuredIndex, heroCandidates, activeTrip, allTrips]);

  const heroSwitcher = useMemo<HeroTripSwitcherProps | undefined>(() => {
    if (heroCandidates.length <= 1 || featuredIndex < 0) return undefined;
    const total = heroCandidates.length;
    return {
      current: featuredIndex + 1,
      total,
      onPrevious: () => {
        const nextIndex = (featuredIndex - 1 + total) % total;
        setSelectedTripId(heroCandidates[nextIndex].id);
        setActiveKey(null);
      },
      onNext: () => {
        const nextIndex = (featuredIndex + 1) % total;
        setSelectedTripId(heroCandidates[nextIndex].id);
        setActiveKey(null);
      },
    };
  }, [heroCandidates, featuredIndex]);

  // Today is the calendar day in the featured trip's zone (then the user's), the same zone the agenda uses.
  const tripTimezone = resolveTz(featuredTrip?.timezone);
  const todayKey = dayKeyInTimezone(new Date().toISOString(), tripTimezone) ?? '';
  const dayOfTrip = getDayOfTrip(featuredTrip, new Date(), tripTimezone);
  const tripLength = getTripLength(featuredTrip);
  // Under way: started, and not past its last day (when it has one).
  const inProgress =
    featuredTrip != null && featuredTrip.status !== TripStatus.DREAM && dayOfTrip != null;

  const tripData = useTripAgendaData(featuredTrip?.id);

  const agenda = useMemo<AgendaItem[]>(() => {
    if (!inProgress || !todayKey) return [];
    return buildDayAgenda({
      activities: tripData.activities,
      transportation: tripData.transportation,
      lodging: tripData.lodging,
      locations: tripData.locations,
      locationLinks: tripData.locationLinks,
      customItems: tripData.customItems,
      foodLogs: tripData.foodLogs,
      journalEntries: tripData.journalEntries,
      expenses: tripData.expenses,
      dayKey: todayKey,
      resolveTimezone: (entityTimezone) => resolveTz(entityTimezone, featuredTrip?.timezone),
    });
  }, [
    inProgress,
    todayKey,
    tripData.activities,
    tripData.transportation,
    tripData.lodging,
    tripData.locations,
    tripData.locationLinks,
    tripData.customItems,
    tripData.foodLogs,
    tripData.journalEntries,
    tripData.expenses,
    resolveTz,
    featuredTrip?.timezone,
  ]);

  // Same keys as the navigation bars, so these cost no extra request.
  const { data: inboxLinks } = useQuery({
    queryKey: queryKeys.savedLinks.inboxCount(),
    queryFn: () => savedLinkService.getInboxCount(),
    enabled: !!user,
  });
  const { data: pendingImports } = useQuery({
    queryKey: queryKeys.pdfImport.pendingCount(),
    queryFn: () => pdfImportService.getPendingCount(),
    enabled: !!user,
  });
  const linkCount = inboxLinks?.count ?? 0;
  const importCount = pendingImports?.count ?? 0;

  const hasCompletedTrips = useMemo(
    () => allTrips.some((trip) => !trip.archived && trip.status === TripStatus.COMPLETED),
    [allTrips]
  );

  const handleRefresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries(),
      // Minimum refresh time so the indicator does not flash.
      new Promise((resolve) => setTimeout(resolve, 500)),
    ]);
    // Remount widgets that keep local state or side effects.
    setRefreshKey((prev) => prev + 1);
  };

  const [containerRef, { pullDistance, isRefreshing }] = usePullToRefresh<HTMLDivElement>({
    onRefresh: handleRefresh,
    threshold: 80,
  });

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: tripTimezone,
  });

  const countdown = daysUntil(featuredTrip?.startDate, todayKey);
  const openItem = (item: AgendaItem) => {
    if (!featuredTrip) return;
    // The agenda is built for today, so the row's day is today in the trip's zone.
    navigate(tripLinks.itemUrl(featuredTrip.id, { type: item.type, id: item.entityId, day: todayKey || null }));
  };

  return (
    <div
      ref={containerRef}
      className="min-h-screen bg-gradient-to-br from-cream to-parchment dark:from-navy-900 dark:to-navy-800 overflow-y-auto"
    >
      <PullToRefreshIndicator pullDistance={pullDistance} isRefreshing={isRefreshing} />
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-6">
        {/* Header, map and primary column are three grid children so that below
            `lg` they stack as header, map, primary, and at `lg` the map sits
            beside the other two. */}
        <div className="grid gap-4 lg:gap-x-6 lg:grid-cols-[minmax(0,540px)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
          <header className="lg:col-start-1 flex flex-col gap-3">
            <div>
              <p className="eyebrow text-slate dark:text-dusk-400">{todayLabel}</p>
              <h1 className="text-3xl md:text-4xl font-display font-bold text-charcoal dark:text-white tracking-tight">
                Home
              </h1>
            </div>

            {/* Always-available quick actions */}
            <nav aria-label="Quick actions" className="flex flex-wrap items-center gap-2">
              <Link
                to="/trips/new"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-sm font-medium bg-primary-600 hover:bg-primary-700 dark:bg-gold dark:hover:bg-accent-300 text-white dark:text-navy-950 transition-colors"
              >
                <Icon name="add" size={16} />
                New trip
              </Link>
              <Link
                to="/checklists"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-sm font-medium bg-white dark:bg-navy-800 border border-primary-500/15 dark:border-navy-700 text-charcoal dark:text-warm-gray hover:border-primary-300 dark:hover:border-gold/40 transition-colors"
              >
                <Icon name="checklist" size={16} />
                Checklists
              </Link>
              <Link
                to="/places-visited"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-sm font-medium bg-white dark:bg-navy-800 border border-primary-500/15 dark:border-navy-700 text-charcoal dark:text-warm-gray hover:border-primary-300 dark:hover:border-gold/40 transition-colors"
              >
                <Icon name="globe" size={16} />
                Places
              </Link>
            </nav>
          </header>

          <section
            aria-label="Map"
            className={`lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-24 lg:self-start lg:h-[calc(100vh-7.5rem)] ${
              mapExpanded ? 'h-[70vh]' : 'h-80'
            } flex flex-col`}
          >
            <div className="flex-1 min-h-0">
              <TodayMap
                agenda={agenda}
                activeKey={activeKey}
                onSelect={setActiveKey}
                hasToday={inProgress}
                hasTrip={featuredTrip != null}
                tripId={featuredTrip?.id ?? null}
                tripLocations={tripData.locations}
                tripTransportation={tripData.transportation}
                placesStatus={tripData.placesStatus}
              />
            </div>
            <button
              type="button"
              onClick={() => setMapExpanded((value) => !value)}
              aria-expanded={mapExpanded}
              className="lg:hidden flex-none mt-1 min-h-[44px] text-sm font-medium text-primary-600 dark:text-gold"
            >
              {mapExpanded ? 'Smaller map' : 'Larger map'}
            </button>
          </section>

          <div className="lg:col-start-1 flex flex-col gap-4 min-w-0">
            {/* Needs a decision, so it stays first. Renders nothing when empty. */}
            <PendingInvitations />

            {/* A trip that ended in the last 30 days and is not wrapped up. Renders nothing otherwise. */}
            <TripWrapUpDashboardCard />
            {/* First-run checklist. Renders nothing for an established or finished user. */}
            <GettingStartedCard trips={tripsLoaded ? allTrips : null} />

            {/* Phase A: Currently traveling -> Today agenda */}
            {featuredTrip && inProgress && (
              <section className="card" aria-labelledby="today-agenda-heading">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="eyebrow text-primary-700 dark:text-gold">Today</p>
                  {heroSwitcher && <HeroTripSwitcher {...heroSwitcher} />}
                </div>
                <div className="flex items-baseline justify-between gap-3 mb-2">
                  <h2
                    id="today-agenda-heading"
                    className="text-lg font-display font-bold text-charcoal dark:text-white min-w-0 truncate tabular-nums"
                  >
                    Day {dayOfTrip}
                    {tripLength ? ` of ${tripLength}` : ''}
                    <span className="font-normal text-slate dark:text-dusk-400"> · {featuredTrip.title}</span>
                  </h2>
                  <Link
                    to={`/trips/${featuredTrip.id}`}
                    className="flex-none inline-flex items-center min-h-[44px] -my-2 text-sm font-medium text-primary-600 dark:text-gold hover:underline"
                  >
                    Open trip
                  </Link>
                </div>
                {tripData.isLoading ? (
                  <p className="py-6 text-sm text-slate dark:text-dusk-400">Loading today…</p>
                ) : tripData.isError ? (
                  <p className="py-6 text-sm text-red-700 dark:text-red-300">
                    Today's plan couldn't be loaded. Pull down to try again.
                  </p>
                ) : (
                  <AgendaList
                    items={agenda}
                    activeKey={activeKey}
                    onActiveChange={setActiveKey}
                    onOpen={openItem}
                    emptyMessage="Nothing planned today. Enjoy the free time."
                    alsoLabel="Also today"
                  />
                )}
              </section>
            )}

            {/* Phase B: Planning, Planned, or Dream placeholder -> Planning workbench */}
            {featuredTrip && !inProgress && (
              <PlanningTripCard
                trip={featuredTrip}
                countdown={countdown}
                switcher={heroSwitcher}
              />
            )}

            {/* Phase C: Between trips (no active, upcoming, or dream trip) */}
            {!featuredTrip && (
              <section className="card" aria-labelledby="between-trips-heading">
                <p className="eyebrow text-slate dark:text-dusk-400">Next trip</p>
                <h2
                  id="between-trips-heading"
                  className="mt-0.5 text-xl font-display font-bold text-charcoal dark:text-white"
                >
                  Where to next?
                </h2>
                <p className="mt-1 text-sm text-slate dark:text-dusk-300">
                  Start planning a trip or jot down a dream destination and it will show up here.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <Link to="/trips/new" className="btn btn-primary inline-flex items-center gap-1.5">
                    <Icon name="add" size={16} />
                    Plan a trip
                  </Link>
                  {hasCompletedTrips && (
                    <Link to="/trips" className="btn btn-secondary inline-flex">
                      Browse past trips
                    </Link>
                  )}
                </div>
              </section>
            )}

            {/* Always-present attention items grouped together (collapses cleanly when empty) */}
            <div className="space-y-3 empty:hidden">
              {linkCount + importCount > 0 && (
                <Link
                  to="/inbox"
                  className="card-interactive flex items-center justify-between gap-4 py-4"
                >
                  <span className="min-w-0">
                    <span className="block eyebrow text-primary-700 dark:text-gold mb-0.5">
                      Needs attention
                    </span>
                    <span className="block font-display font-bold text-charcoal dark:text-white">
                      Inbox
                    </span>
                    <span className="block text-sm text-slate dark:text-dusk-400 tabular-nums">
                      {[
                        linkCount > 0 && `${linkCount} saved ${linkCount === 1 ? 'link' : 'links'} to file`,
                        importCount > 0 &&
                          `${importCount} imported ${importCount === 1 ? 'booking' : 'bookings'} to review`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span className="flex-none text-sm font-medium text-primary-600 dark:text-gold">
                    Open
                  </span>
                </Link>
              )}

              {/* Renders nothing when there are no deadlines. */}
              <DeadlinesWidget />

              {/* Renders nothing when there are no expiring documents. */}
              <DocumentAlertsCard />
            </div>
          </div>
        </div>

        {/* Always-present Travel Hub below the fold */}
        <section
          aria-labelledby="travel-hub-heading"
          className="mt-10 pt-8 border-t border-charcoal/10 dark:border-dusk-700 space-y-6"
        >
          <div>
            <p className="eyebrow text-slate dark:text-dusk-400">Overview</p>
            <h2
              id="travel-hub-heading"
              className="text-xl sm:text-2xl font-display font-bold text-charcoal dark:text-white tracking-tight"
            >
              Your travel hub
            </h2>
          </div>

          {/* Nothing to count yet: an all-zero strip says nothing. */}
          {allTrips.length > 0 && <HomeStatsStrip trips={allTrips} />}

          <div
            className={`grid grid-cols-1 gap-6 ${
              hasCompletedTrips ? 'lg:grid-cols-2' : ''
            }`}
          >
            <TripPipelineSection
              trips={allTrips}
              featuredTripId={featuredTrip?.id ?? null}
            />
            <RecentCompletedTripsSection trips={allTrips} />
          </div>

          <RecentlyViewedWidget />

          {/* Memories. Both render nothing when they have no content, and the
              wrapper collapses with them. */}
          <div key={refreshKey} className="grid grid-cols-1 lg:grid-cols-2 gap-6 empty:hidden">
            <OnThisDayWidget />
            <YearInReviewWidget />
          </div>
        </section>
      </div>
    </div>
  );
}
