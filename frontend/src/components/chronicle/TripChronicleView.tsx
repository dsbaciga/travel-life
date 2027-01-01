import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import type { Trip } from '../../types/trip';
import type { Activity } from '../../types/activity';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';
import type { Location } from '../../types/location';
import type { JournalEntry } from '../../types/journalEntry';
import type { Checklist } from '../../types/checklist';
import type { Companion } from '../../types/companion';
import activityService from '../../services/activity.service';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { useAuthStore } from '../../store/authStore';
import { useShowBudget } from '../../hooks/useShowBudget';
import { useTripPhase, type TripPhase } from '../../hooks/useTripPhase';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import {
  buildDayChronicle,
  buildUnscheduledChronicle,
  chronicleBlockKey,
  chronicleBlocksToAgendaItems,
  filterChronicleBlocks,
  unscheduledTitle,
  type ChronicleBlock,
  type ChronicleLens,
} from '../../utils/dayChronicle';
import { tripDayKeys } from '../../utils/dayAgenda';
import {
  createTripDayResolver,
  tripDayAddLabel,
  tripDayCountLabel,
  tripDayLabel,
  tripDayShortLabel,
} from '../../utils/tripDayNumber';
import {
  applyChronicleUrlState,
  blockKeyToItem,
  findItemDay,
  formatItemParam,
  parseChronicleUrlState,
  removeChronicleParams,
  resolveItemBlockKey,
  type ChronicleUrlState,
  type EssentialsSection,
} from '../../utils/chronicleUrlState';
import {
  DndContext,
  DragOverlay,
  rectIntersection,
} from '@dnd-kit/core';
import { computeDayPacing } from '../../utils/chroniclePacing';
import { findWeatherSwapSuggestions, type WeatherSwapSuggestion } from '../../utils/chroniclePlanB';
import { buildDayRailSummaries } from '../../utils/chronicleDaySummary';
import { CHRONICLE_TYPES } from './chronicleTypes';
import ChronicleDraggable from './ChronicleDraggable';
import ChroniclePacingBar from './ChroniclePacingBar';
import ChronicleWeatherSwapBanner from './ChronicleWeatherSwapBanner';
import { type CityItemRef } from '../../utils/tripCities';
import { applySchedulePlan } from '../../lib/applySchedulePlan';
import { invalidateTripItems } from '../../lib/invalidateTripItems';
import { planScheduleOnDay } from '../../utils/chronicleSchedule';
import { formatCurrencyTotals, sumByCurrency } from '../../utils/chronicleSpend';
import { findOverlappingBlocks } from '../../utils/chronicleOverlaps';
import { dayKeyInTimezone, formatDateOnly } from '../../utils/timezone';
import { getApiErrorMessage } from '../../lib/errors';
import Modal from '../Modal';
import Icon from '../ui/Icon';
import EmptyState from '../EmptyState';
import LoadingSpinner from '../LoadingSpinner';
import ErrorBoundary from '../ErrorBoundary';
import ChronicleDayList from './ChronicleDayList';
import { useIsDesktop } from './useIsDesktop';
import ChronicleLensFilter from './ChronicleLensFilter';
import ChronicleInspector from './ChronicleInspector';
import { useChronicleLeaveGuard } from './useChronicleLeaveGuard';
import DayDraftPanel from './DayDraftPanel';
import { useAddAnythingStore } from '../../store/addAnythingStore';
import { useDayDraftStore, useHasUnsavedDayDraft } from '../../store/dayDraftStore';
import { useRegisterShortcuts } from '../../hooks/useKeyboardShortcuts';
import DayPhotoStrip from './DayPhotoStrip';
import ChroniclePhasePanel from './ChroniclePhasePanel';
import ChronicleAttentionCard from './ChronicleAttentionCard';
import ChronicleRainNotice from './ChronicleRainNotice';
import ChronicleBlockRow from './ChronicleBlockRow';
import { useGapRenderer } from './useGapRenderer';
import { useGapExtras } from './useGapExtras';
import { useTripEditAccess } from '../../hooks/useTripEditAccess';
import ChroniclePrintHost, { ChroniclePrintMount } from './ChroniclePrintable';
import type { ChroniclePrintScope } from './ChroniclePrintMenu';
import ChronicleTripStream from './ChronicleTripStream';
import ChronicleBoardView from './ChronicleBoardView';
import { boardCollisionDetection } from './boardCollision';
import type { ChronicleViewMode } from './ChronicleViewModeToggle';
import { useTripCommands } from '../../hooks/useTripCommands';
import { useTripWeather } from '../../hooks/useTripWeather';
import { useOpeningChecks } from '../../hooks/useOpeningChecks';
import { checkAfterSunset, resolveDayZone } from '../../utils/chronicleDaylight';
import { hasWeatherTemperature, nextUpcomingFlight, weatherForChronicleDays } from '../../utils/chronicleWeather';
import TripItemComposerModal, { type ComposerItemType } from './TripItemComposerModal';
import DayWeather from './DayWeather';
import { useShowHomeTime } from './useShowHomeTime';
import { useChronicleRecordedRoute } from './useChronicleRecordedRoute';
import { tripHasTimesAwayFromHome } from '../../utils/chronicleHomeTime';
import type { BookingRow } from '../../utils/nextBookings';
import {
  DayStreamWithTimeline,
  GoHeroCard,
} from './ChronicleStreamParts';
import {
  BROWSE_OPTIONS,
  SIDE_COLUMN_MAX_HEIGHT,
  SIDE_COLUMN_SCROLL,
  boardToDay,
  hideGapLines,
  scrollBehavior,
  scrollBoardDayIntoView,
  type BrowseView,
  type ChronicleUrlPatch,
  type ContextTab,
  type MapScope,
  type MobileSurface,
  type PhoneOption,
} from './chronicleStreamUtils';
import { useChronicleQueries } from './useChronicleQueries';
import { useChronicleDnd } from './useChronicleDnd';
import { useChronicleBulkSelect } from './useChronicleBulkSelect';
import { useChronicleReplay } from './useChronicleReplay';
import { ChronicleBulkBar } from './ChronicleBulkBar';
import { ChronicleMobileDayBar, ChronicleMobileViewSwitch } from './ChronicleMobileBar';
import { ChronicleToolbar } from './ChronicleToolbar';
import { ChronicleActiveMap } from './ChronicleActiveMap';
import { ChronicleContextPanel } from './ChronicleContextPanel';

const RoutePlanner = lazy(() => import('../route-planner/RoutePlanner'));
const TripCitiesView = lazy(() => import('../cities/TripCitiesView'));
const ChroniclePhotosView = lazy(() => import('./views/ChroniclePhotosView'));
const ChronicleBudgetView = lazy(() => import('./views/ChronicleBudgetView'));
const ChronicleEssentialsView = lazy(() => import('./views/ChronicleEssentialsView'));

interface BudgetSummarySlice {
  budget: number | null;
  spent: number;
  currency: string;
}

interface TripChronicleViewProps {
  trip: Trip;
  activities: Activity[];
  transportation: Transportation[];
  lodging: Lodging[];
  locations: Location[];
  journalEntries: JournalEntry[];
  checklists: Checklist[];
  companions: Companion[];
  totalPhotosCount: number;
  budgetData?: BudgetSummarySlice | null;
  onToggleChecklistItem: (checklistId: number, itemId: number, completed: boolean) => Promise<void>;
  onShare: () => void;
}

export default function TripChronicleView({
  trip,
  activities,
  transportation,
  lodging,
  locations,
  journalEntries,
  checklists,
  companions,
  totalPhotosCount,
  budgetData,
  onToggleChecklistItem,
  onShare,
}: TripChronicleViewProps) {
  const queryClient = useQueryClient();
  const resolveTz = useTimezoneResolver();
  const tripTimezone = resolveTz(trip.timezone);
  const baseCurrency = useAuthStore((state) => state.user?.baseCurrency) || 'USD';
  const displayCurrency = budgetData?.currency || baseCurrency;
  // What a new cost starts in. Totals, and costs saved with no currency, stay in displayCurrency.
  const entryCurrency = trip.defaultCurrency || displayCurrency;
  // "Home" is the viewer's own zone (their setting, then their browser's), as the countdown reads it.
  const homeTimezone = resolveTz();
  const userId = useAuthStore((state) => state.user?.id);
  const [showHomeTimePref, setShowHomeTimePref] = useShowHomeTime(userId);
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  // Day, open item, view, highlighted place and phase override live in the URL, so a link or a return
  // from another tab lands where you were. Writes replace the history entry and keep other params.
  const [searchParams, setSearchParams] = useSearchParams();
  const parsedUrl = useMemo(() => parseChronicleUrlState(searchParams), [searchParams]);
  const urlState = parsedUrl.state;
  const updateUrl = useCallback(
    (patch: ChronicleUrlPatch) =>
      setSearchParams(
        (prev) => {
          const next = applyChronicleUrlState(prev, patch);
          // The `?photo=` lightbox link belongs to the Photos view only.
          if (next.get('view') !== 'photos') next.delete('photo');
          return next;
        },
        { replace: true }
      ),
    [setSearchParams]
  );
  const { phase, defaultPhase, setPhase } = useTripPhase(trip, {
    value: urlState.phase,
    onChange: (next, defaultPhase) => updateUrl({ phase: next === defaultPhase ? null : next }),
  });

  // Off when this user hides costs in Settings: no budget, expenses or amounts anywhere on the trip.
  const showBudget = useShowBudget();
  const [selectedLens, setLens] = useState<ChronicleLens>('all');
  const lens: ChronicleLens = !showBudget && selectedLens === 'money' ? 'all' : selectedLens;
  const [rightTab, setRightTab] = useState<ContextTab>('map');
  const [mapScope, setMapScope] = useState<MapScope>('day');
  const [replayOpen, setReplayOpen] = useState(false);
  const [mapFullscreen, setMapFullscreen] = useState(false);

  useEffect(() => {
    if (mapScope !== 'trip') setReplayOpen(false);
  }, [mapScope]);
  const [routePlannerOpen, setRoutePlannerOpen] = useState(false);
  const [mobileSurface, setMobileSurface] = useState<MobileSurface>('stream');
  // Browse by day (the stream), or one of the other views in its place: Places, Photos, Budget or
  // Essentials. The browse switch on desktop and the surface switch on a phone both pick it.
  // An old `view=budget` link lands on the days.
  const activeView: BrowseView = (urlState.view === 'budget' && !showBudget ? null : urlState.view) ?? 'days';
  const isDaysView = activeView === 'days';
  const showPlaces = activeView === 'places';
  // Photos, Budget and Essentials have their own primary action and use the full width: no day list, no "Add to Day".
  const isFullWidthView = activeView === 'photos' || activeView === 'budget' || activeView === 'essentials';
  // The view switch in the toolbar carries the photo count the old Photos button showed.
  const browseOptions = BROWSE_OPTIONS.filter((option) => showBudget || option.value !== 'budget').map((option) =>
    option.value === 'photos' && totalPhotosCount > 0 ? { ...option, label: `Photos (${totalPhotosCount})` } : option
  );
  const openView = (view: BrowseView, section: EssentialsSection | null = null) =>
    updateUrl({ view: view === 'days' ? null : view, place: null, section: view === 'essentials' ? section : null });
  // An item opened from the Places view: select its block once the stream is on its day.
  const [pendingJump, setPendingJump] = useState<{ day: string; key: string } | null>(null);
  // The row to bring into view once it is on screen.
  const [scrollTarget, setScrollTarget] = useState<{ day: string; key: string } | null>(null);
  const [viewMode, setViewMode] = useState<ChronicleViewMode>('day');
  const [boardInspector, setBoardInspector] = useState<{ day: string | null; key: string } | null>(null);
  const [printRequest, setPrintRequest] = useState<{
    scope: ChroniclePrintScope;
    id: number;
    withMaps: boolean;
  } | null>(null);
  // Mobile has no side Inspector: the tapped block expands its Inspector inline.
  const [mobileInspectKey, setMobileInspectKey] = useState<string | null>(null);
  // Details opened on purpose: moves focus to its heading, and what screen readers are told.
  const [detailsFocusToken, setDetailsFocusToken] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const [dayPickerOpen, setDayPickerOpen] = useState(false);
  const isDesktop = useIsDesktop();
  // Below desktop there is no Board. While its details dialog is still open after the window narrowed,
  // the page shows the Day view behind it.
  const shownMode: ChronicleViewMode = viewMode === 'board' && !isDesktop ? 'day' : viewMode;
  // Where focus goes when the control that had it is removed (a delete, a schedule, a bulk action).
  const streamHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusStreamHeading = () => {
    requestAnimationFrame(() => streamHeadingRef.current?.focus());
  };
  // Closing Details: back to the row it was opened from, unless focus is already somewhere sensible.
  const focusRowAfterClose = (day: string, key: string | null) => {
    if (!key) return;
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && !active.closest?.('[data-chronicle-details]')) return;
      document.querySelector<HTMLElement>(`[data-block-id="${day}|${key}"]`)?.querySelector<HTMLElement>('button')?.focus();
    });
  };

  // Composer modal state (supports pre-fill from Saved Links and Quick Capture)
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<ComposerItemType>('activity');
  const [composerTitle, setComposerTitle] = useState('');
  const [composerNotes, setComposerNotes] = useState('');
  const [composerCost, setComposerCost] = useState<number | undefined>(undefined);
  const [composerCurrency, setComposerCurrency] = useState<string | undefined>(undefined);
  const [composerTime, setComposerTime] = useState<string | undefined>(undefined);
  const [composerTransportType, setComposerTransportType] = useState<Transportation['type'] | undefined>(undefined);
  const [composerNoDay, setComposerNoDay] = useState(false);
  // Opened from the whole-trip view with no day chosen: the form is not tied to the last day viewed.
  const [composerForTrip, setComposerForTrip] = useState(false);
  // Go and Relive tuck the items with no day yet behind a count; this is whether that disclosure is open.
  const [noDayOpen, setNoDayOpen] = useState(false);
  // Unsaved edits in Details or the composer: leaving the page asks first.
  // Details can be on screen twice (the side panel and, under a row, inline), so each reports for itself.
  const [sideDirty, setSideDirty] = useState(false);
  const [inlineDirty, setInlineDirty] = useState(false);
  const [boardDirty, setBoardDirty] = useState(false);
  const inspectorDirty = sideDirty || inlineDirty || boardDirty;
  const [composerDirty, setComposerDirty] = useState(false);
  const hasUnsavedDayDraft = useHasUnsavedDayDraft(trip.id);
  useChronicleLeaveGuard(inspectorDirty, composerDirty, confirm, {
    dirty: hasUnsavedDayDraft,
    // Leaving on purpose drops the drafts, so they don't ask again or linger.
    onDiscard: () => useDayDraftStore.getState().clearTripDrafts(trip.id),
  });

  // Below desktop there is no Board: go back to Day once its details dialog is closed. The dialog stays
  // mounted until then so unsaved edits are not lost to a narrowing window.
  useEffect(() => {
    if (!isDesktop && viewMode === 'board' && boardInspector === null) setViewMode('day');
  }, [isDesktop, viewMode, boardInspector]);

  const {
    locationLinks,
    activityLinks,
    foodLogs,
    expenses,
    savedLinks,
    customItems,
    deadlines,
    dataLoading,
    dataFailed,
    dataReady,
    retryFailedQueries,
  } = useChronicleQueries(trip.id, showBudget);
  const [dismissedWeatherSwaps, setDismissedWeatherSwaps] = useState<Set<string>>(() => new Set());
  const [isWeatherSwapping, setIsWeatherSwapping] = useState(false);
  const weatherByDisplayKey = useTripWeather(trip.id);
  const openingCheckFor = useOpeningChecks(trip.id);

  const resolveEntityTz = useMemo(
    () => (entityTz: string | null | undefined) => resolveTz(entityTz, trip.timezone),
    [resolveTz, trip.timezone]
  );

  // Build ordered list of calendar days covering the trip + any scheduled items
  const days = useMemo(() => {
    const keys = new Set(tripDayKeys(trip.startDate, trip.endDate));
    const addInstant = (iso: string | null, tz: string | null) => {
      const k = dayKeyInTimezone(iso, resolveEntityTz(tz));
      if (k) keys.add(k);
    };
    activities.forEach((a) => addInstant(a.startTime, a.timezone));
    transportation.forEach((t) => addInstant(t.departureTime, t.startTimezone));
    lodging.forEach((l) => {
      addInstant(l.checkInDate, l.timezone);
      addInstant(l.checkOutDate, l.timezone);
    });
    customItems.forEach((c) => addInstant(c.startTime, c.timezone));
    journalEntries.forEach((j) => {
      const m = j.date?.match(/^(\d{4}-\d{2}-\d{2})/);
      if (m) keys.add(m[1]);
    });
    return Array.from(keys).sort();
  }, [
    trip.startDate,
    trip.endDate,
    activities,
    transportation,
    lodging,
    customItems,
    journalEntries,
    resolveEntityTz,
  ]);

  const weatherByDay = useMemo(
    () => weatherForChronicleDays(weatherByDisplayKey, days),
    [weatherByDisplayKey, days]
  );

  // The "Show home time" toggle only appears when some time on this trip is not in the home zone.
  const showHomeTimeToggle = useMemo(
    () =>
      tripHasTimesAwayFromHome(homeTimezone, tripTimezone, [
        ...activities.map((a) => resolveEntityTz(a.timezone)),
        ...transportation.flatMap((t) => [resolveEntityTz(t.startTimezone), resolveEntityTz(t.endTimezone)]),
        ...lodging.map((l) => resolveEntityTz(l.timezone)),
        ...customItems.map((c) => resolveEntityTz(c.timezone)),
      ]),
    [homeTimezone, tripTimezone, activities, transportation, lodging, customItems, resolveEntityTz]
  );
  // Set only while it is on and worth having; rows and the stream add the home time when it is.
  const homeTimeZone = showHomeTimeToggle && showHomeTimePref ? homeTimezone : null;

  // Days are numbered from the trip's start date; a day before or after the trip gets a label, not a number.
  const dayInfo = useMemo(
    () => createTripDayResolver(trip.startDate, trip.endDate, days),
    [trip.startDate, trip.endDate, days]
  );
  const dayCountLabel = useMemo(() => {
    const inTrip = days.filter((d) => dayInfo(d).position === 'in-trip').length;
    const outside = days.length - inTrip;
    const base = `${inTrip} ${inTrip === 1 ? 'day' : 'days'}`;
    return outside > 0 ? `${base}, plus ${outside} outside the trip` : base;
  }, [days, dayInfo]);

  const todayKey = dayKeyInTimezone(new Date().toISOString(), tripTimezone);
  // The URL's day wins when it is one of the listed days; otherwise today, then the first day.
  const defaultDay = todayKey && days.includes(todayKey) ? todayKey : (days[0] ?? todayKey ?? '');
  const selectedDay = urlState.day && days.includes(urlState.day) ? urlState.day : defaultDay;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // The `?item=` value a close just removed. The router applies the removal a render later than the
  // selection state, and without this the `?item=` effect reads the old value as a link and reopens it
  // (and, on the Board, throws the user back to the Day view).
  const closedItemParam = useRef<string | null>(null);
  // Drops the selection for an action that also removes `?item=` from the URL.
  const clearSelectedKey = () => {
    if (urlState.item) closedItemParam.current = formatItemParam(urlState.item);
    setSelectedKey(null);
  };

  // Move to a day by hand: whatever was open on the old day closes.
  const setSelectedDay = (day: string) => {
    if (day === selectedDay && urlState.day === day) return;
    if (day !== selectedDay) clearSelectedKey();
    updateUrl(day !== selectedDay ? { day, item: null } : { day });
  };

  // Unusable values (a typo'd date, an unknown item type) are dropped. A well-formed value that
  // just is not on this trip yet stays: the trip's data may still be arriving.
  useEffect(() => {
    const remove = new Set(parsedUrl.invalid);
    if (urlState.place !== null && urlState.view !== 'places') remove.add('place');
    if (urlState.section !== null && urlState.view !== 'essentials') remove.add('section');
    // A lens narrows the Days stream, so it means nothing beside another view.
    if (urlState.lens !== null && urlState.view !== null) remove.add('lens');
    // Links to what this user hides: the page shows the days, so the URL says so too.
    if (!showBudget && urlState.view === 'budget') remove.add('view');
    if (!showBudget && urlState.lens === 'money') remove.add('lens');
    const hasLegacyView = searchParams.get('view') === 'cities';
    if (remove.size > 0 || hasLegacyView) {
      // Also rewrites an old `view=cities` to `view=places`.
      setSearchParams((prev) => applyChronicleUrlState(removeChronicleParams(prev, Array.from(remove)), {}), {
        replace: true,
      });
    }
  }, [parsedUrl, urlState, searchParams, setSearchParams, showBudget]);

  // Depend on the day keys' content, not the array identity: a background
  // refetch rebuilds `days` and must not wipe an in-progress bulk selection.
  const daysSignature = days.join(',');
  useEffect(() => {
    setMobileInspectKey(null);
  }, [selectedDay, trip.id, daysSignature]);

  // Runs after the day-change reset above, so the selection it makes is the one that stays.
  useEffect(() => {
    if (!pendingJump || pendingJump.day !== selectedDay) return;
    setSelectedKey(pendingJump.key);
    setRightTab('inspector');
    setMobileSurface('stream');
    setMobileInspectKey(pendingJump.key);
    setScrollTarget(pendingJump);
    setPendingJump(null);
  }, [pendingJump, selectedDay]);

  // Bring the opened row into view once it has rendered.
  useEffect(() => {
    if (!scrollTarget) return;
    const frame = requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`[data-block-id="${scrollTarget.day}|${scrollTarget.key}"]`)
        ?.scrollIntoView?.({ block: 'center', behavior: scrollBehavior() });
      setScrollTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [scrollTarget]);

  // Places: scroll to the place `?place=` names once its card is on the page.
  useEffect(() => {
    if (!showPlaces || urlState.place === null) return;
    const timer = window.setTimeout(() => {
      document.getElementById(`place-${urlState.place}`)?.scrollIntoView?.({ block: 'center' });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [showPlaces, urlState.place]);

  // Precompute blocks for the active day
  const dayBlocks = useMemo(
    () =>
      buildDayChronicle({
        activities,
        transportation,
        lodging,
        locations,
        locationLinks,
        journalEntries,
        foodLogs,
        expenses,
        customItems,
        dayKey: selectedDay,
        resolveTimezone: resolveEntityTz,
      }),
    [
      activities,
      transportation,
      lodging,
      locations,
      locationLinks,
      journalEntries,
      foodLogs,
      expenses,
      customItems,
      selectedDay,
      resolveEntityTz,
    ]
  );

  const {
    selectMode,
    selectedBulkKeys,
    bulkMoveDay,
    setBulkMoveDay,
    isBulkBusy,
    bulkTargets,
    toggleBulkKey,
    exitSelectMode,
    toggleSelectMode,
    handleBulkMove,
    handleBulkDelete,
  } = useChronicleBulkSelect({
    tripId: trip.id,
    phase,
    selectedDay,
    daysSignature,
    dayBlocks,
    activities,
    transportation,
    lodging,
    foodLogs,
    customItems,
    resolveEntityTz,
    confirm,
    focusStreamHeading,
  });

  // `?lens=` arrives (or changes): show the whole trip narrowed to that lens, as the Essentials quick
  // links do. Read once per value, so picking another lens by hand is not undone by the old URL.
  const appliedUrlLens = useRef<ChronicleUrlState['lens']>(null);
  useEffect(() => {
    if (urlState.lens === appliedUrlLens.current) return;
    appliedUrlLens.current = urlState.lens;
    if (urlState.lens === null || urlState.view !== null) return;
    if (urlState.lens === 'money' && !showBudget) return;
    setViewMode('trip');
    setLens(urlState.lens);
    exitSelectMode();
    setMobileSurface('stream');
  }, [urlState.lens, urlState.view, showBudget, exitSelectMode]);

  // ...and the other way: while a lens is on in the whole-trip stream it stays in the URL, and
  // choosing another lens or view mode updates or clears it. Only a change made here writes, so the
  // URL value that has not been applied yet is never cleared by the state it is about to replace.
  const lensInUrl = isDaysView && shownMode === 'trip' && lens !== 'all' ? lens : null;
  const lastLensInUrl = useRef<ChronicleUrlState['lens']>(lensInUrl);
  useEffect(() => {
    if (lensInUrl === lastLensInUrl.current) return;
    lastLensInUrl.current = lensInUrl;
    if (lensInUrl === urlState.lens) return;
    appliedUrlLens.current = lensInUrl;
    updateUrl({ lens: lensInUrl });
  }, [lensInUrl, urlState.lens, updateUrl]);

  const visibleBlocks = useMemo(() => filterChronicleBlocks(dayBlocks, lens), [dayBlocks, lens]);
  const selectedDayZone = useMemo(() => resolveDayZone(dayBlocks, tripTimezone), [dayBlocks, tripTimezone]);
  const dayOverlaps = useMemo(() => findOverlappingBlocks(dayBlocks), [dayBlocks]);
  const { canEdit: canEditTrip, isOwner: isTripOwner } = useTripEditAccess(trip.id);
  const dayGapExtras = useGapExtras(trip.id, selectedDay, canEditTrip, phase);
  // Selecting items is not the time for gap lines, Directions or ideas: no connectors, no requests.
  const renderGapLines = useGapRenderer(selectMode ? undefined : trip.id, dayBlocks, dayGapExtras);
  const renderDayGap = selectMode ? hideGapLines : renderGapLines;

  // Every day's blocks: the whole-trip view, the attention links and printing all read them. Built
  // once per data change (one pass per day), and only when one of those needs them.
  // An `?item=` link with no day needs every day's blocks to find the item's day.
  const itemNeedsDay = urlState.item !== null && (urlState.day === null || !days.includes(urlState.day));
  const isBoardView = isDaysView && shownMode === 'board' && isDesktop;
  // The whole-trip and Board views show every day, so adding there names none of them.
  const addsToWholeTrip = shownMode === 'trip' || shownMode === 'board';
  // The Board opens on, and follows, the selected day's column.
  useEffect(() => {
    if (isBoardView) scrollBoardDayIntoView(selectedDay);
  }, [isBoardView, selectedDay]);
  // The Board has no map panel: a replay or an expanded map left open would keep playing out of sight.
  useEffect(() => {
    if (!isBoardView) return;
    setReplayOpen(false);
    setMapFullscreen(false);
  }, [isBoardView]);
  const needAllDays =
    shownMode === 'trip' ||
    shownMode === 'board' ||
    mapScope === 'trip' ||
    replayOpen ||
    phase === 'plan' ||
    printRequest !== null ||
    // The Board's details dialog resolves its item from every day's blocks, and outlives the Board.
    boardInspector !== null ||
    itemNeedsDay ||
    (isDesktop && !isFullWidthView);
  const allDayBlocks = useMemo(() => {
    const byDay = new Map<string, ChronicleBlock[]>();
    if (!needAllDays) return byDay;
    for (const day of days) {
      byDay.set(
        day,
        buildDayChronicle({
          activities,
          transportation,
          lodging,
          locations,
          locationLinks,
          journalEntries,
          foodLogs,
          expenses,
          customItems,
          dayKey: day,
          resolveTimezone: resolveEntityTz,
        })
      );
    }
    return byDay;
  }, [
    needAllDays,
    days,
    activities,
    transportation,
    lodging,
    locations,
    locationLinks,
    journalEntries,
    foodLogs,
    expenses,
    customItems,
    resolveEntityTz,
  ]);
  const tripVisibleByDay = useMemo(() => {
    const byDay = new Map<string, ChronicleBlock[]>();
    if (shownMode !== 'trip' && shownMode !== 'board') return byDay;
    allDayBlocks.forEach((blocks, day) => byDay.set(day, filterChronicleBlocks(blocks, lens)));
    return byDay;
  }, [shownMode, allDayBlocks, lens]);
  const tripOverlapsByDay = useMemo(() => {
    const byDay = new Map<string, Map<string, string[]>>();
    if (shownMode !== 'trip' && shownMode !== 'board' && !(isDesktop && !isFullWidthView)) return byDay;
    allDayBlocks.forEach((blocks, day) => byDay.set(day, findOverlappingBlocks(blocks)));
    return byDay;
  }, [shownMode, allDayBlocks, isDesktop, isFullWidthView]);
  const allBlocksFlat = useMemo(() => Array.from(allDayBlocks.values()).flat(), [allDayBlocks]);
  // Which day a block sits on (a stay's repeating blocks map to the first day they appear).
  const blockDayByKey = useMemo(() => {
    const byKey = new Map<string, string>();
    allDayBlocks.forEach((blocks, day) => blocks.forEach((b) => !byKey.has(b.key) && byKey.set(b.key, day)));
    return byKey;
  }, [allDayBlocks]);
  const agendaItems = useMemo(() => chronicleBlocksToAgendaItems(visibleBlocks), [visibleBlocks]);

  // Items with no day yet: the Triage tray lists them and opens each in the Inspector.
  const unscheduledBlocks = useMemo(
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

  // The Board's lens counts and Triage column, rebuilt only when their inputs change.
  const boardLensBlocks = useMemo(
    () => (isBoardView ? [...allBlocksFlat, ...unscheduledBlocks] : shownMode === 'trip' ? allBlocksFlat : dayBlocks),
    [isBoardView, shownMode, allBlocksFlat, unscheduledBlocks, dayBlocks]
  );
  const boardUnscheduled = useMemo(() => filterChronicleBlocks(unscheduledBlocks, lens), [unscheduledBlocks, lens]);

  // The item the Board's details dialog shows. An edit can move it to another day or into or out of
  // Triage, so it is followed by key; the day it now sits on is what the dialog and the card use.
  const boardInspected = useMemo(() => {
    if (!boardInspector) return null;
    const { day, key } = boardInspector;
    const find = (blocks: ChronicleBlock[]) => blocks.find((b) => b.key === key) ?? null;
    const direct = day === null ? find(unscheduledBlocks) : find(allDayBlocks.get(day) ?? []);
    if (direct) return { block: direct, day };
    const movedDay = blockDayByKey.get(key) ?? null;
    if (movedDay) {
      const moved = find(allDayBlocks.get(movedDay) ?? []);
      return moved ? { block: moved, day: movedDay } : null;
    }
    const unscheduled = find(unscheduledBlocks);
    return unscheduled ? { block: unscheduled, day: null } : null;
  }, [boardInspector, unscheduledBlocks, allDayBlocks, blockDayByKey]);
  // The inspected item is gone (deleted elsewhere): let the dialog's state go, so the narrow-window reset
  // and the Escape shortcut work again. A refetch keeps the previous data and scheduling waits for the
  // refetch, so an item that still does not resolve a second after the data is ready is really gone.
  useEffect(() => {
    if (!boardInspector || boardInspected || !dataReady) return;
    const timer = window.setTimeout(() => {
      setBoardInspector(null);
      setBoardDirty(false);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [boardInspector, boardInspected, dataReady]);
  const boardSelected = useMemo(
    () => (boardInspected ? { day: boardInspected.day, key: boardInspected.block.key } : null),
    [boardInspected]
  );

  const selectedBlock = useMemo(
    () =>
      dayBlocks.find((b) => b.key === selectedKey) ??
      unscheduledBlocks.find((b) => b.key === selectedKey) ??
      visibleBlocks[0] ??
      null,
    [dayBlocks, unscheduledBlocks, visibleBlocks, selectedKey]
  );

  const dayPacing = useMemo(() => computeDayPacing(dayBlocks), [dayBlocks]);
  // Rain on a day has two surfaces: this Plan B swap banner (a rainy-day backup is linked to an
  // outdoor activity) and ChronicleRainNotice (rain is likely and another day looks dry). Only one
  // may speak for a day. THIS IS WHERE THAT IS DECIDED: when any swap suggestion exists for the
  // day on screen, `swapSuggestionDays` holds that day and the rain notice skips it. It is built
  // from every suggestion, dismissed or not, so dismissing the banner does not hand the day to the
  // rain notice. Swapping is an edit, so a view-only member gets no suggestions here and the rain
  // notice, which only points at a day, may speak.
  const daySwapSuggestions = useMemo<WeatherSwapSuggestion[]>(() => {
    if (!canEditTrip || shownMode !== 'day' || (phase !== 'plan' && phase !== 'go')) return [];
    return findWeatherSwapSuggestions({
      dayBlocks,
      unscheduledBlocks,
      entityLinks: activityLinks,
      weather: weatherByDay[selectedDay],
    });
  }, [canEditTrip, shownMode, phase, dayBlocks, unscheduledBlocks, activityLinks, weatherByDay, selectedDay]);
  const swapSuggestionDays = useMemo<ReadonlySet<string>>(
    () => (daySwapSuggestions.length > 0 ? new Set([selectedDay]) : new Set<string>()),
    [daySwapSuggestions, selectedDay]
  );
  const weatherSwapSuggestion = useMemo<WeatherSwapSuggestion | null>(
    () =>
      daySwapSuggestions.find(
        (s) => !dismissedWeatherSwaps.has(`${selectedDay}:${s.outdoor.entityId}:${s.backup.entityId}`)
      ) ?? null,
    [daySwapSuggestions, dismissedWeatherSwaps, selectedDay]
  );

  const handleWeatherSwap = useCallback(
    async (suggestion: WeatherSwapSuggestion) => {
      const outdoorAct = activities.find((a) => a.id === suggestion.outdoor.entityId);
      const backupAct = activities.find((a) => a.id === suggestion.backup.entityId);
      if (!outdoorAct || !backupAct) return;

      const prevOutdoorSlot = {
        startTime: outdoorAct.startTime,
        endTime: outdoorAct.endTime,
        timezone: outdoorAct.timezone,
        allDay: outdoorAct.allDay,
      };
      const prevBackupSlot = {
        startTime: backupAct.startTime,
        endTime: backupAct.endTime,
        timezone: backupAct.timezone,
        allDay: backupAct.allDay,
      };

      setIsWeatherSwapping(true);
      try {
        await Promise.all([
          activityService.updateActivity(backupAct.id, {
            startTime: prevOutdoorSlot.startTime,
            endTime: prevOutdoorSlot.endTime,
            timezone: prevOutdoorSlot.timezone,
            allDay: prevOutdoorSlot.allDay,
          }),
          activityService.updateActivity(outdoorAct.id, {
            startTime: null,
            endTime: null,
          }),
        ]);
        await invalidateTripItems(queryClient, trip.id);
        toast.success(
          (t) => (
            <span className="flex items-center gap-2">
              <span>
                Swapped in <strong>{backupAct.name}</strong>.
              </span>
              <button
                type="button"
                className="font-semibold underline text-primary-700 dark:text-gold"
                onClick={async () => {
                  toast.dismiss(t.id);
                  try {
                    await Promise.all([
                      activityService.updateActivity(outdoorAct.id, prevOutdoorSlot),
                      activityService.updateActivity(backupAct.id, prevBackupSlot),
                    ]);
                    await invalidateTripItems(queryClient, trip.id);
                    toast.success('Swap undone.');
                  } catch (err) {
                    toast.error(getApiErrorMessage(err, "Couldn't undo swap."));
                  }
                }}
              >
                Undo
              </button>
            </span>
          ),
          { duration: 8000 }
        );
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't swap activities. Try again."));
      } finally {
        setIsWeatherSwapping(false);
      }
    },
    [activities, queryClient, trip.id]
  );

  const activeDayInfo = dayInfo(selectedDay);
  const activeDayLabel = tripDayLabel(activeDayInfo);
  const activeDayShortLabel = tripDayShortLabel(activeDayInfo);
  const activeDayIndex = Math.max(0, days.indexOf(selectedDay));
  const getDayNumber = useCallback((day: string) => dayInfo(day).number, [dayInfo]);
  const getDayLabel = useCallback((day: string) => tripDayLabel(dayInfo(day)), [dayInfo]);

  const { replayPhotosReady, replayKeyframes } = useChronicleReplay({
    tripId: trip.id,
    tripTimezone,
    totalPhotosCount,
    replayOpen,
    days,
    allDayBlocks,
    getDayLabel,
  });

  // The Board's details dialog is covering the page and a link (the Links panel's, `?item=`, `?view=`)
  // has taken the URL somewhere else: take the dialog away. Returns true once it is gone. With unsaved
  // edits it asks first and keeps everything until the answer; "Keep editing" runs `onKeepEditing`,
  // which puts the URL back.
  const boardDirtyRef = useRef(boardDirty);
  boardDirtyRef.current = boardDirty;
  const askingAboutBoard = useRef(false);
  const releaseBoardDialog = useCallback(
    (onKeepEditing: () => void): boolean => {
      if (!boardDirtyRef.current) {
        setBoardInspector(null);
        return true;
      }
      if (!askingAboutBoard.current) {
        askingAboutBoard.current = true;
        void confirm({
          title: 'Discard unsaved changes?',
          message: 'Your edits to this item will be lost.',
          confirmLabel: 'Discard changes',
          cancelLabel: 'Keep editing',
          variant: 'warning',
        }).then((discard) => {
          askingAboutBoard.current = false;
          if (discard) {
            setBoardDirty(false);
            setBoardInspector(null);
          } else onKeepEditing();
        });
      }
      return false;
    },
    [confirm]
  );
  // Another view (Places, from a link in the dialog) takes the page: the dialog does not stay on top of it.
  useEffect(() => {
    if (isDaysView || boardInspector === null) return;
    releaseBoardDialog(() => updateUrl({ view: null, place: null, section: null }));
  }, [isDaysView, boardInspector, releaseBoardDialog, updateUrl]);

  // `?item=` opens that item: on its day (the check-in day for a stay) with the Inspector showing it.
  const urlItem = urlState.item;
  useEffect(() => {
    if (!urlItem) {
      closedItemParam.current = null;
      return;
    }
    if (closedItemParam.current === formatItemParam(urlItem)) return;
    if (!dataReady || pendingJump) return;
    const openItem = blockKeyToItem(selectedKey);
    if (openItem && formatItemParam(openItem) === formatItemParam(urlItem)) return;
    // A link followed from the Board's dialog: the dialog gives way to the item.
    const dialogGone = () =>
      boardInspector === null ||
      releaseBoardDialog(() => {
        closedItemParam.current = formatItemParam(urlItem);
        updateUrl({ item: null });
      });
    if (urlState.day === selectedDay) {
      const key = resolveItemBlockKey(urlItem, dayBlocks);
      if (key && dialogGone()) {
        setViewMode(boardToDay);
        setPendingJump({ day: selectedDay, key });
      }
      return;
    }
    const day = findItemDay(days, allDayBlocks, urlItem);
    if (day) {
      if (dialogGone()) {
        setViewMode(boardToDay);
        updateUrl({ day });
      }
      return;
    }
    const unscheduled = unscheduledBlocks.find((b) => b.entityType === urlItem.type && b.entityId === urlItem.id);
    if (unscheduled && dialogGone()) {
      setViewMode(boardToDay);
      setSelectedKey(unscheduled.key);
      setRightTab('inspector');
      setMobileInspectKey(unscheduled.key);
      setNoDayOpen(true);
    }
  }, [
    urlItem,
    urlState.day,
    dataReady,
    pendingJump,
    selectedKey,
    selectedDay,
    dayBlocks,
    days,
    allDayBlocks,
    unscheduledBlocks,
    updateUrl,
    boardInspector,
    releaseBoardDialog,
  ]);
  // The phase's side card, reached on a phone through its own surface.
  const phaseSurfaceLabel =
    phase === 'plan'
      ? `Triage${unscheduledBlocks.length > 0 ? ` (${unscheduledBlocks.length})` : ''}`
      : phase === 'go'
        ? 'Pocket'
        : 'Memories';
  // Amounts in different currencies are never added together.
  const daySpendLabel = useMemo(
    () => formatCurrencyTotals(sumByCurrency(dayBlocks, displayCurrency)),
    [dayBlocks, displayCurrency]
  );

  const openComposer = (
    type: ComposerItemType = 'activity',
    prefill?: {
      title?: string;
      notes?: string;
      noDay?: boolean;
      cost?: number;
      currency?: string;
      time?: string;
      transportType?: Transportation['type'];
      /** The user named the day ("Add to day 3"), so it stands even in the whole-trip view. */
      dayChosen?: boolean;
    }
  ) => {
    setComposerForTrip(addsToWholeTrip && !prefill?.dayChosen);
    setComposerType(type);
    setComposerNoDay(prefill?.noDay ?? false);
    setComposerTitle(prefill?.title ?? '');
    setComposerNotes(prefill?.notes ?? '');
    setComposerCost(prefill?.cost);
    setComposerCurrency(prefill?.currency);
    setComposerTime(prefill?.time);
    setComposerTransportType(prefill?.transportType);
    setComposerOpen(true);
  };

  // ⌘K palette commands: "Add to today", "Add to day N", "Go to day N", and Quick Capture.
  useTripCommands({
    tripId: trip.id,
    days,
    getDayNumber,
    todayKey,
    // From another view the day stream is not on screen: go back to Days first.
    onSelectDay: (day) => (isDaysView ? requestDay(day) : handleJumpToDay(day)),
    onCompose: (prefill) =>
      openComposer(prefill?.type ?? 'activity', {
        title: prefill?.title,
        notes: prefill?.notes,
        cost: prefill?.cost,
        currency: prefill?.currency,
        time: prefill?.time,
        transportType: prefill?.transportType,
        dayChosen: true,
      }),
  });

  // Select a block and record it in the URL.
  const selectKey = (key: string | null) => {
    if (key === null && urlItem) closedItemParam.current = formatItemParam(urlItem);
    setSelectedKey(key);
    updateUrl({ item: blockKeyToItem(key) });
  };

  // A map pin: select its block, and leave the map on screen.
  const handleSelectBlock = (key: string) => {
    if (selectMode) {
      toggleBulkKey(key);
      return;
    }
    selectKey(key);
  };

  // Details opened by a click: focus its heading and tell screen readers which item it shows.
  const announceDetails = (title: string) => {
    setDetailsFocusToken((token) => token + 1);
    setAnnouncement(`Showing details for ${title}`);
  };

  // A stream row: select its block and show Details.
  const openBlockInInspector = (key: string) => {
    if (selectMode) {
      toggleBulkKey(key);
      return;
    }
    selectKey(key);
    setRightTab('inspector');
    const opened = dayBlocks.find((b) => b.key === key) ?? unscheduledBlocks.find((b) => b.key === key);
    if (opened) announceDetails(opened.title);
  };

  // Go to a day and open one of its blocks (the Inspector, and inline under the row on a phone).
  const jumpTo = (day: string, key: string) => {
    setViewMode(boardToDay);
    updateUrl({ day, item: blockKeyToItem(key), view: null, place: null, section: null });
    setPendingJump({ day, key });
    setMobileSurface('stream');
  };

  // An item clicked in the Places view: jump to its day and select its block (which opens the
  // Inspector). An item with no day opens from the "No day yet" tray instead.
  const handleOpenCityItem = ({ type, id, dayKey }: CityItemRef & { dayKey: string | null }) => {
    const key = chronicleBlockKey(type, id);
    const noDayBlock = key ? unscheduledBlocks.find((b) => b.key === key) : undefined;
    if (noDayBlock) {
      // Back to Days, with the tray on screen (the phase surface on a phone) and the item in Details.
      void guardDetailsEdits(
        () => {
          setViewMode(boardToDay);
          setSelectedKey(noDayBlock.key);
          setRightTab('inspector');
          setMobileSurface('phase');
          setMobileInspectKey(noDayBlock.key);
          setNoDayOpen(true);
          announceDetails(unscheduledTitle(noDayBlock));
          // One URL write: the view and the open item together.
          updateUrl({ view: null, place: null, section: null, item: blockKeyToItem(noDayBlock.key) });
        },
        { closeInline: true, sidePanel: true }
      );
      return;
    }
    let day = dayKey;
    if (type === 'transportation') {
      // A leg's block sits on its departure day, even when the clicked row is where it arrives.
      const leg = transportation.find((t) => t.id === id);
      day = leg?.departureTime ? dayKeyInTimezone(leg.departureTime, resolveEntityTz(leg.startTimezone)) : null;
    }
    if (!key || !day || !days.includes(day)) {
      toast.error("Couldn't open that item. Reload the page and try again.");
      return;
    }
    setLens('all');
    jumpTo(day, key);
  };

  // Tapping a stream block. Below `lg` there is no side Inspector, so the
  // block also expands its Inspector in place (tap again to collapse it).
  const handleStreamBlockClick = (key: string) => {
    if (selectMode) {
      openBlockInInspector(key);
      return;
    }
    void guardDetailsEdits(() => {
      openBlockInInspector(key);
      setMobileInspectKey((prev) => (prev === key ? null : key));
    });
  };

  // A block clicked in the whole-trip view: select it and move the day to it.
  const handleTripBlockSelect = (day: string, key: string) => {
    if (day === selectedDay) {
      handleStreamBlockClick(key);
      return;
    }
    void guardDetailsEdits(() => jumpTo(day, key));
  };

  // Jump to a block from elsewhere (an attention link): show it whatever the lens, in the stream.
  const handleJumpToBlock = (day: string, key: string) => {
    void guardDetailsEdits(() => {
      setLens('all');
      jumpTo(day, key);
    });
  };

  const handleJumpToDay = (day: string) => {
    const go = () => {
      setMobileSurface('stream');
      if (isDaysView) {
        setSelectedDay(day);
      } else {
        // One URL write: two in a row would each start from the same params and the second would undo the first.
        clearSelectedKey();
        updateUrl({ day, item: null, view: null, place: null, section: null });
      }
      if (shownMode === 'trip') {
        document.querySelector<HTMLElement>(`[data-day="${day}"]`)?.scrollIntoView?.({ block: 'start' });
      }
      // A day change scrolls the Board by itself (below); the day already selected needs it here.
      if (isBoardView && day === selectedDay) scrollBoardDayIntoView(day);
    };
    if (day === selectedDay) go();
    else void guardDetailsEdits(go);
  };

  // One prompt for every action that would drop edits the user cannot see being dropped. The inline
  // Details panel under a row on a phone is unmounted by anything that moves the selection, the day,
  // the surface or the view, so its own "another item selected" prompt never runs; each such action
  // goes through here and asks first, with the same wording as the side panel's prompt. "Keep editing"
  // leaves everything as it was. The side panel on desktop asks for itself when the selection moves,
  // so it is only covered here (`sidePanel`) for the actions that unmount it without moving the
  // selection (another side tab, the Places view). `closeInline` also closes the inline panel once
  // the edits are discarded, for actions that would otherwise leave it mounted but out of sight.
  // The Board's details dialog is covered by every action: it stays open over whatever the action changes.
  const confirmDiscardEdits = () =>
    confirm({
      title: 'Discard unsaved changes?',
      message: 'Your edits to this item will be lost.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      variant: 'warning',
    });
  const guardDetailsEdits = async (
    action: () => void | Promise<void>,
    options: { closeInline?: boolean; sidePanel?: boolean } = {}
  ) => {
    const inlineAtRisk = inlineDirty && !sideDirty;
    const sideAtRisk = Boolean(options.sidePanel) && sideDirty;
    if (inlineAtRisk || sideAtRisk || boardDirty) {
      if (!(await confirmDiscardEdits())) return;
      if (options.closeInline) setMobileInspectKey(null);
      if (boardDirty) setBoardDirty(false);
    }
    // Whatever the action navigates to, the Board's dialog does not stay on top of it.
    setBoardInspector(null);
    await action();
  };

  // Closing Details drops what is open. The side panel asks about its own unsaved edits; the inline
  // one under a row goes away with the selection, so it is asked about here.
  const closeDetails = () =>
    guardDetailsEdits(() => {
      const closing = selectedKey ?? mobileInspectKey;
      selectKey(null);
      setMobileInspectKey(null);
      focusRowAfterClose(selectedDay, closing);
    });

  // The inline panel's own "Close details" button (the row takes focus back once the panel is gone).
  const closeInlineDetails = () => guardDetailsEdits(() => setMobileInspectKey(null));

  // Move to a day from a control (stepper, day list, command palette). The same day is not a change.
  const requestDay = (day: string) => {
    if (day === selectedDay) {
      setSelectedDay(day);
      if (isBoardView) scrollBoardDayIntoView(day);
    } else void guardDetailsEdits(() => setSelectedDay(day));
  };

  // Keys for moving around the trip. They stand down while typing or while a dialog is open (see
  // `useKeyboardShortcuts`). Esc closes Details; with unsaved edits the inspector asks first.
  const selectedDayIndex = days.indexOf(selectedDay);
  const todayInTrip = Boolean(todayKey && days.includes(todayKey));
  const detailsOpen = selectedKey !== null || mobileInspectKey !== null;
  useRegisterShortcuts([
    {
      key: '[',
      description: 'Previous day',
      category: 'Trip',
      when: () => selectedDayIndex > 0,
      action: () => handleJumpToDay(days[selectedDayIndex - 1]),
    },
    {
      key: ']',
      description: 'Next day',
      category: 'Trip',
      when: () => selectedDayIndex >= 0 && selectedDayIndex < days.length - 1,
      action: () => handleJumpToDay(days[selectedDayIndex + 1]),
    },
    {
      key: 't',
      description: 'Go to today',
      category: 'Trip',
      when: () => todayInTrip && (isBoardView || todayKey !== selectedDay),
      action: () => todayKey && handleJumpToDay(todayKey),
    },
    {
      key: 'a',
      description: 'Add to the day',
      category: 'Trip',
      when: () => !composerOpen,
      action: () => openComposer('activity'),
    },
    {
      key: 'Escape',
      description: 'Close Details',
      category: 'Trip',
      when: () => detailsOpen && !isBoardView && !boardInspector,
      action: () => {
        void closeDetails();
      },
    },
  ]);

  const closeBoardInspector = async () => {
    if (boardDirty && !(await confirmDiscardEdits())) return;
    setBoardDirty(false);
    setBoardInspector(null);
  };

  const handleChangeViewMode = (mode: ChronicleViewMode) => {
    if (mode === shownMode) return;
    void guardDetailsEdits(
      () => {
        setViewMode(mode);
        setBoardInspector(null);
        setBoardDirty(false);
        if (mode !== 'day') {
          exitSelectMode();
        }
      },
      { closeInline: true, sidePanel: mode === 'board' }
    );
  };

  // The phase switch re-lays the stream (heroes, notes), so it asks like the other view changes.
  const handleChangePhase = (next: TripPhase) => {
    if (next === phase) return;
    void guardDetailsEdits(() => setPhase(next), { closeInline: true });
  };

  // A lens only matters to the open row when it would hide it.
  const handleChangeLens = (next: ChronicleLens) => {
    const open = mobileInspectKey;
    const hidesOpenRow =
      open !== null &&
      next !== lens &&
      !filterChronicleBlocks(shownMode === 'trip' ? allBlocksFlat : dayBlocks, next).some((b) => b.key === open);
    if (hidesOpenRow) void guardDetailsEdits(() => setLens(next), { closeInline: true });
    else setLens(next);
  };

  // Whole trip, narrowed to one kind of item (Essentials "Quick access"). Works from any view and on a
  // phone, where the Day / Whole trip toggle can be out of sight: it sets the mode itself.
  const handleShowLens = (next: ChronicleLens) => {
    void guardDetailsEdits(
      () => {
        setMobileSurface('stream');
        if (!isDaysView) openView('days');
        setViewMode('trip');
        exitSelectMode();
        setLens(next);
      },
      { closeInline: true, sidePanel: true }
    );
  };

  // A "Next bookings" row: go to the booking's day and open it in Details. A stay opens on its check-in day.
  const handleOpenBooking = (booking: BookingRow) => {
    const key = chronicleBlockKey(booking.entityType, booking.entityId);
    const day = dayKeyInTimezone(booking.at, booking.timezone);
    if (key && day && days.includes(day)) handleJumpToBlock(day, key);
  };

  // Every view but Days replaces the stream and the side panel, so unsaved edits in either would be dropped.
  const handleChangeBrowse = (view: BrowseView, section: EssentialsSection | null = null) => {
    if (view === activeView && section === null) return;
    if (view !== 'days') {
      void guardDetailsEdits(
        () => {
          setMobileSurface('stream');
          openView(view, section);
        },
        { closeInline: true, sidePanel: true }
      );
    } else openView('days');
  };

  const printDays = useMemo(() => {
    if (!printRequest) return [];
    if (printRequest.scope === 'day') {
      return [{ day: selectedDay, dayNumber: activeDayInfo.number, dayLabel: activeDayLabel, blocks: dayBlocks }];
    }
    return days.map((day) => {
      const info = dayInfo(day);
      return { day, dayNumber: info.number, dayLabel: tripDayLabel(info), blocks: allDayBlocks.get(day) ?? [] };
    });
  }, [printRequest, selectedDay, activeDayInfo, activeDayLabel, dayBlocks, days, dayInfo, allDayBlocks]);

  // What a browser print (Ctrl+P, "Save as PDF") gets: the view on screen, the day or the whole trip.
  const screenPrintDays = useMemo(() => {
    if (shownMode === 'trip' || shownMode === 'board') {
      return days.map((day) => {
        const info = dayInfo(day);
        return { day, dayNumber: info.number, dayLabel: tripDayLabel(info), blocks: allDayBlocks.get(day) ?? [] };
      });
    }
    return [{ day: selectedDay, dayNumber: activeDayInfo.number, dayLabel: activeDayLabel, blocks: dayBlocks }];
  }, [shownMode, days, dayInfo, allDayBlocks, selectedDay, activeDayInfo, activeDayLabel, dayBlocks]);

  // Open an item with no day yet in Details (the side panel, or inline under its row on a phone).
  const handleInspectUnscheduled = (block: ChronicleBlock) =>
    guardDetailsEdits(() => {
      selectKey(block.key);
      setRightTab('inspector');
      announceDetails(unscheduledTitle(block));
      setMobileInspectKey((prev) => (prev === block.key ? null : block.key));
    });

  // Put an item with no day yet on a day: the one on screen (the tray's one-tap default) or any other.
  // Activities and custom items go on as all-day; transport has no all-day, so it starts at midnight
  // and the toast says so. `planScheduleOnDay` decides what is saved for each type.
  const handleQuickSchedule = (block: ChronicleBlock) => guardDetailsEdits(() => scheduleOnDay(block, selectedDay));
  const handleScheduleOnDay = (block: ChronicleBlock, day: string) =>
    guardDetailsEdits(() => scheduleOnDay(block, day));
  const scheduleOnDay = async (block: ChronicleBlock, day: string) => {
    const plan = planScheduleOnDay(block, day);
    if (!plan) return;
    const title = unscheduledTitle(block);
    const dayShortLabel = tripDayShortLabel(dayInfo(day));
    try {
      await applySchedulePlan(trip.id, plan);
      await invalidateTripItems(queryClient, trip.id);
      if (plan.needsTime) {
        // The item now sits on the day: open it so its time can be set.
        if (isBoardView) {
          setBoardInspector({ day, key: block.key });
        } else {
          if (day === selectedDay) selectKey(block.key);
          else jumpTo(day, block.key);
          setRightTab('inspector');
        }
        toast.success(`Scheduled "${title}" on ${dayShortLabel}. Set its time in Details.`);
      } else {
        toast.success(`Scheduled "${title}" on ${dayShortLabel} as all-day.`);
      }
      setMobileInspectKey(null);
      // The Schedule button left the tray with the item; avoid popping sr-only heading on Board.
      if (!isBoardView) focusStreamHeading();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't schedule that item. Try again."));
    }
  };

  const {
    activeDrag,
    moveBusy,
    dndSensors,
    dragAnnouncements,
    handleChronicleDragStart,
    handleChronicleDragEnd,
  } = useChronicleDnd({
    tripId: trip.id,
    activities,
    transportation,
    lodging,
    foodLogs,
    customItems,
    days,
    allDayBlocks,
    unscheduledBlocks,
    resolveEntityTz,
    getDayLabel,
    onScheduleOnDay: handleScheduleOnDay,
  });

  // Drag-to-day (desktop) + per-day Day Rail telemetry. Deliberate: the Day view allows dragging only in
  // the Plan phase, while the Board allows it in every phase.
  const dragToDayEnabled =
    canEditTrip && isDesktop && (phase === 'plan' || isBoardView) && !selectMode && !inspectorDirty && !moveBusy;

  const dayRailSummaries = useMemo(
    () =>
      buildDayRailSummaries({
        days,
        blocksByDay: allDayBlocks,
        overlapsByDay: tripOverlapsByDay,
        weatherByDay,
      }),
    [days, allDayBlocks, tripOverlapsByDay, weatherByDay]
  );

  // "Show details" under the map: the Details tab on desktop; on a phone, back to the stream with the
  // item's inline details open and in view.
  const handleInspectFromMap = (block: ChronicleBlock) => {
    setRightTab('inspector');
    announceDetails(block.title);
    setMobileSurface('stream');
    setMobileInspectKey(block.key);
    setScrollTarget({ day: selectedDay, key: block.key });
  };

  const recordedRoute = useChronicleRecordedRoute({
    tripId: trip.id,
    userId,
    mapScope,
    selectedDay,
    tripTimezone,
    hasPins: agendaItems.some((item) => (item.point !== null || item.endPoint !== null) && item.number > 0),
  });

  const renderActiveMap = (heightClass: string, slot: 'panel' | 'modal' = 'panel') => (
    <ChronicleActiveMap
      tripId={trip.id}
      mapScope={mapScope}
      heightClass={heightClass}
      slot={slot}
      mapFullscreen={mapFullscreen}
      replayOpen={replayOpen}
      replayPhotosReady={replayPhotosReady}
      replayKeyframes={replayKeyframes}
      onCloseReplay={() => setReplayOpen(false)}
      transportation={transportation}
      agendaItems={agendaItems}
      activeKey={selectedBlock?.key ?? null}
      onSelectBlock={handleSelectBlock}
      recordedRouteLayer={recordedRoute.layer}
    />
  );

  // The "After sunset" note for a block on the day it is filed under, with that day's weather and
  // zone. The Board's dialog can show an item from any day, so the day is passed, not assumed.
  const afterSunsetFor = (block: ChronicleBlock, day: string) =>
    checkAfterSunset(
      block,
      weatherByDay[day],
      tripTimezone,
      day,
      resolveDayZone(allDayBlocks.get(day) ?? (day === selectedDay ? dayBlocks : []), tripTimezone)
    );

  const renderInspector = (
    block: ChronicleBlock | null,
    slot: 'side' | 'inline' = 'side',
    inlineHeadingLevel: 3 | 4 = 3
  ) => (
    <ChronicleInspector
      tripId={trip.id}
      block={block}
      dayKey={selectedDay}
      defaultCurrency={displayCurrency}
      entryCurrency={entryCurrency}
      tripTimezone={tripTimezone}
      openingCheck={block ? openingCheckFor(block) : undefined}
      afterSunsetWarning={block ? afterSunsetFor(block, selectedDay) : undefined}
      focusToken={detailsFocusToken}
      onDirtyChange={slot === 'inline' ? setInlineDirty : setSideDirty}
      headingLevel={slot === 'side' ? 2 : inlineHeadingLevel}
      onDeleted={() => {
        selectKey(null);
        setMobileInspectKey(null);
        focusStreamHeading();
      }}
      // "Keep editing": the selection (or the day) already moved on, so point the URL back at the
      // edited item with no day and let the `?item=` effect return to that item's day.
      onRevertSelection={(key) => {
        setSelectedKey(key);
        setRightTab('inspector');
        setMobileInspectKey(key);
        updateUrl({ item: blockKeyToItem(key), day: null });
      }}
    />
  );

  // Under a row in the day stream Details sits below the stream's h2; in the whole-trip stream it sits below a day's h3.
  const renderInlineInspector = (block: ChronicleBlock) => renderInspector(block, 'inline', 3);
  const renderTripInlineInspector = (block: ChronicleBlock) => renderInspector(block, 'inline', 4);

  const phasePanel = (
    <ChroniclePhasePanel
      phase={phase}
      dragEnabled={dragToDayEnabled}
      tripId={trip.id}
      tripTimezone={tripTimezone}
      tripStartDate={trip.startDate}
      tripStatus={trip.status}
      transportation={transportation}
      lodging={lodging}
      onOpenBooking={handleOpenBooking}
      todayWeather={todayKey ? weatherByDay[todayKey] : undefined}
      dayWeather={weatherByDay[selectedDay]}
      nextFlight={phase === 'go' ? nextUpcomingFlight(transportation, new Date()) : null}
      dayLabel={activeDayShortLabel}
      unscheduled={unscheduledBlocks}
      savedLinks={savedLinks}
      deadlines={deadlines}
      totalPhotosCount={totalPhotosCount}
      journalCount={journalEntries.length}
      inspectedKey={selectedKey}
      inlineInspectKey={mobileInspectKey}
      renderInspector={renderInlineInspector}
      onInspect={handleInspectUnscheduled}
      onSchedule={handleQuickSchedule}
      days={days}
      getDayLabel={getDayLabel}
      onScheduleOnDay={handleScheduleOnDay}
      onAddNoDay={() => openComposer('activity', { noDay: true })}
      noDayOpen={noDayOpen}
      onNoDayOpenChange={setNoDayOpen}
      onUseSavedLink={(link) =>
        openComposer('activity', {
          title: link.title || '',
          notes: [link.url, link.notes].filter(Boolean).join('\n'),
        })
      }
      onImportBooking={() => useAddAnythingStore.getState().open({ tripId: trip.id })}
      canImportBooking={isTripOwner}
      onOpenView={(section) => handleChangeBrowse('essentials', section)}
      onShare={onShare}
      dayKey={selectedDay}
      attention={
        <ChronicleAttentionCard
          tripId={trip.id}
          days={days}
          blockDay={(key) => blockDayByKey.get(key) ?? null}
          onSelectBlock={handleJumpToBlock}
          onSelectDay={handleJumpToDay}
          onShowLens={handleShowLens}
          onOpenView={(view, section) => handleChangeBrowse(view, section ?? null)}
        />
      }
    />
  );

  const addLabel = addsToWholeTrip ? 'Add to trip' : selectedDay ? tripDayAddLabel(activeDayInfo) : 'Add item';
  // The day the form starts on when it was opened for the whole trip: today during the trip, else its first day.
  const wholeTripAddDay =
    (todayInTrip ? todayKey : days.find((d) => dayInfo(d).position === 'in-trip')) ?? selectedDay;
  // Adding is an edit: a view-only member does not get the button.
  const addButton = canEditTrip ? (
    <button type="button" onClick={() => openComposer('activity')} className="btn btn-primary btn-sm">
      <Icon name="add" size={16} />
      <span>{addLabel}</span>
    </button>
  ) : null;
  // The side panel's tab on screen: on a phone the Map surface shows the map, on desktop the tabs pick.
  const activeContextTab: ContextTab =
    mobileSurface === 'map' ? 'map' : !showBudget && rightTab === 'spend' ? 'map' : rightTab;
  const canJumpToToday = Boolean(todayKey && days.includes(todayKey) && todayKey !== selectedDay);

  const handleSelectPhoneOption = (option: PhoneOption) => {
    if (option === 'days' || option === 'places' || option === 'photos' || option === 'budget' || option === 'essentials') {
      if (option === activeView && (option !== 'days' || mobileSurface === 'stream')) return;
      if (option === 'days') {
        void guardDetailsEdits(
          () => {
            openView('days');
            setMobileSurface('stream');
          },
          { closeInline: true, sidePanel: true }
        );
      } else {
        handleChangeBrowse(option);
      }
      return;
    }
    // The phase panel and the map are surfaces of the Days view.
    if (option === mobileSurface && isDaysView) return;
    void guardDetailsEdits(
      () => {
        openView('days');
        setMobileSurface(option);
      },
      { closeInline: true, sidePanel: true }
    );
  };

  return (
    <div className="space-y-4">
      {/* Phone: the page's view switch comes first, as it does on desktop */}
      <ChronicleMobileViewSwitch
        isDaysView={isDaysView}
        activeView={activeView}
        mobileSurface={mobileSurface}
        phaseSurfaceLabel={phaseSurfaceLabel}
        showBudget={showBudget}
        onSelectOption={handleSelectPhoneOption}
      />

      {/* Toolbar: the page's view switch (desktop), Day / Board / Whole trip, then the phase menu and the actions. "Add to Day N" is the one solid-gold control. */}
      <ChronicleToolbar
        isFullWidthView={isFullWidthView}
        isDaysView={isDaysView}
        isDesktop={isDesktop}
        activeView={activeView}
        browseOptions={browseOptions}
        onChangeBrowse={(value) => handleChangeBrowse(value)}
        shownMode={shownMode}
        onChangeViewMode={handleChangeViewMode}
        daysCount={days.length}
        phase={phase}
        defaultPhase={defaultPhase}
        onChangePhase={handleChangePhase}
        canShowSelect={isDaysView && phase === 'plan' && shownMode === 'day' && visibleBlocks.length > 0}
        selectMode={selectMode}
        onToggleSelectMode={() => {
          void guardDetailsEdits(() => toggleSelectMode(), { closeInline: true });
        }}
        showHomeTimeToggle={showHomeTimeToggle}
        showHomeTimePref={showHomeTimePref}
        onToggleHomeTime={() => setShowHomeTimePref(!showHomeTimePref)}
        homeTimezone={homeTimezone}
        activeDayShortLabel={activeDayShortLabel}
        onPrint={(scope, withMaps = false) => setPrintRequest({ scope, id: Date.now(), withMaps })}
        addButton={addButton}
      />

      {/* Bulk action bar: stays in view while Select is on */}
      {selectMode && (
        <ChronicleBulkBar
          selectedCount={bulkTargets.length}
          days={days}
          bulkMoveDay={bulkMoveDay}
          onBulkMoveDayChange={setBulkMoveDay}
          getDayLabel={getDayLabel}
          isBulkBusy={isBulkBusy}
          onBulkMove={handleBulkMove}
          onBulkDelete={handleBulkDelete}
        />
      )}

      {/* Phone: the day stepper and Add stay under the app header while the day scrolls */}
      <ChronicleMobileDayBar
        isFullWidthView={isFullWidthView}
        isDaysView={isDaysView}
        isDesktop={isDesktop}
        shownMode={shownMode}
        days={days}
        activeDayIndex={activeDayIndex}
        selectedDay={selectedDay}
        dayCountLabel={tripDayCountLabel(activeDayInfo)}
        canJumpToToday={canJumpToToday}
        todayKey={todayKey}
        onRequestDay={requestDay}
        onOpenDayPicker={() => setDayPickerOpen(true)}
        onJumpToToday={handleJumpToDay}
        addButton={addButton}
      />

      {/* Main 3-pane workspace */}
      <DndContext
        sensors={dndSensors}
        collisionDetection={isBoardView ? boardCollisionDetection : rectIntersection}
        accessibility={{ announcements: dragAnnouncements }}
        onDragStart={handleChronicleDragStart}
        onDragEnd={handleChronicleDragEnd}
      >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* LEFT PANE: the day list + the phase's card (desktop). Hidden in full-width and Board views. */}
        {!isFullWidthView && !isBoardView && (
          <aside
            aria-label="Days and trip essentials"
            className={`sticky top-[calc(6rem+var(--trip-floating-header-h,0px))] hidden space-y-4 lg:col-span-3 lg:block ${SIDE_COLUMN_MAX_HEIGHT} ${SIDE_COLUMN_SCROLL}`}
          >
            <div className="panel space-y-3">
              <h2 className="eyebrow text-slate dark:text-dusk-400">Days</h2>
              {days.length === 0 ? (
                <p className="py-2 text-sm text-slate dark:text-dusk-400">
                  Add trip dates or put an item on a day to build your day list.
                </p>
              ) : (
                <ChronicleDayList
                  days={days}
                  selectedDay={selectedDay}
                  todayKey={todayKey}
                  getDayLabel={getDayLabel}
                  scrollable
                  summaries={dayRailSummaries}
                  dropTargetEnabled={dragToDayEnabled}
                  onSelect={(d) => {
                    if (!isDaysView) {
                      updateUrl({ day: d, item: null, view: null, place: null, section: null });
                      clearSelectedKey();
                    } else {
                      requestDay(d);
                    }
                  }}
                />
              )}
            </div>

            {/* The phase's card */}
            {phasePanel}
          </aside>
        )}

        {/* Phase surface on a phone: the left aside's essentials, which the desktop aside hides below lg */}
        {isDaysView && mobileSurface === 'phase' && (
          <section className="space-y-3 lg:hidden" aria-labelledby="chronicle-essentials-heading">
            <h2 id="chronicle-essentials-heading" className="sr-only">
              Trip essentials
            </h2>
            {phasePanel}
          </section>
        )}

        {/* Places: the trip browsed by city, in place of the day stream and its side panel */}
        {showPlaces && (
          <section className="panel min-w-0 lg:col-span-9" aria-label="Places">
            <Suspense fallback={<LoadingSpinner label="Loading places…" className="py-12" />}>
              <TripCitiesView
                tripId={trip.id}
                tripTimezone={tripTimezone}
                onOpenItem={handleOpenCityItem}
                onOpenPhotos={() => handleChangeBrowse('photos')}
                highlightPlaceId={urlState.place}
              />
            </Suspense>
          </section>
        )}

        {/* Photos, Budget and Essentials: also in place of the day stream and its side panel */}
        {activeView === 'photos' && (
          <section className="min-w-0 lg:col-span-12" aria-label="Photos">
            <ErrorBoundary>
              <Suspense fallback={<LoadingSpinner label="Loading photos…" className="py-12" />}>
                <ChroniclePhotosView trip={trip} totalPhotosCount={totalPhotosCount} />
              </Suspense>
            </ErrorBoundary>
          </section>
        )}
        {activeView === 'budget' && (
          <section className="min-w-0 lg:col-span-12" aria-label="Budget">
            <ErrorBoundary>
              <Suspense fallback={<LoadingSpinner label="Loading budget…" className="py-12" />}>
                <ChronicleBudgetView trip={trip} />
              </Suspense>
            </ErrorBoundary>
          </section>
        )}
        {activeView === 'essentials' && (
          <section className="min-w-0 lg:col-span-12" aria-label="Essentials">
            <ErrorBoundary>
              <Suspense fallback={<LoadingSpinner label="Loading essentials…" className="py-12" />}>
                <ChronicleEssentialsView
                  trip={trip}
                  locations={locations}
                  checklists={checklists}
                  onToggleChecklistItem={onToggleChecklistItem}
                  section={urlState.section}
                  onSectionChange={(section) => updateUrl({ section })}
                />
              </Suspense>
            </ErrorBoundary>
          </section>
        )}

        {/* CENTER PANE: the stream or full-width Board */}
        {isDaysView && (
          <section
            aria-labelledby="chronicle-stream-heading"
            className={`min-w-0 space-y-3.5 ${isBoardView ? 'lg:col-span-12' : 'lg:col-span-5'} ${
              mobileSurface !== 'stream' ? 'hidden lg:block' : ''
            }`}
          >
            <h2
              id="chronicle-stream-heading"
              ref={streamHeadingRef}
              tabIndex={-1}
              className="sr-only" // never shown on focus: that moves the page under the next press
            >
              {isBoardView
                ? 'Trip board'
                : shownMode === 'trip'
                  ? 'Whole trip'
                  : `${activeDayLabel}, ${formatDateOnly(selectedDay)}`}
            </h2>
            {/* Phase hero */}
            {shownMode === 'day' && phase === 'go' && (
              <GoHeroCard
                eyebrow={`${selectedDay === todayKey ? 'Today' : activeDayLabel} · ${formatDateOnly(selectedDay)}`}
                isToday={selectedDay === todayKey}
                blocks={visibleBlocks}
                weather={weatherByDay[selectedDay]}
                onCompose={openComposer}
              />
            )}

            {shownMode === 'day' && phase === 'relive' && (
              <>
                <DayDraftPanel tripId={trip.id} dayKey={selectedDay}>
                  <span className="eyebrow text-primary-700 dark:text-gold">
                    {activeDayLabel} · {formatDateOnly(selectedDay)}
                  </span>
                  <DayWeather tripId={trip.id} weather={weatherByDay[selectedDay]} />
                </DayDraftPanel>

                <DayPhotoStrip
                  tripId={trip.id}
                  dayKey={selectedDay}
                  tripTimezone={tripTimezone}
                  onOpenPhotos={() => handleChangeBrowse('photos')}
                />
              </>
            )}

            {/* Plan has no hero card: the day's weather gets its own slim header */}
            {shownMode === 'day' && phase === 'plan' && hasWeatherTemperature(weatherByDay[selectedDay]) && (
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="eyebrow min-w-0 truncate text-primary-700 dark:text-gold">
                  {activeDayLabel} · {formatDateOnly(selectedDay)}
                </span>
                <DayWeather tripId={trip.id} weather={weatherByDay[selectedDay]} />
              </div>
            )}

            {/* Day pacing meter in Plan phase */}
            {shownMode === 'day' && phase === 'plan' && <ChroniclePacingBar pacing={dayPacing} />}

            {/* Weather-aware Plan B swap suggestion. See daySwapSuggestions for how it and the rain notice share a day. */}
            {weatherSwapSuggestion && (
              <ChronicleWeatherSwapBanner
                dayLabel={activeDayShortLabel}
                conditions={weatherByDay[selectedDay]?.conditions}
                suggestion={weatherSwapSuggestion}
                isSwapping={isWeatherSwapping}
                onSwap={handleWeatherSwap}
                onDismiss={() =>
                  setDismissedWeatherSwaps((prev) => {
                    const next = new Set(prev);
                    next.add(
                      `${selectedDay}:${weatherSwapSuggestion.outdoor.entityId}:${weatherSwapSuggestion.backup.entityId}`
                    );
                    return next;
                  })
                }
              />
            )}

            {isDaysView && phase === 'plan' && (
              <ChronicleRainNotice
                tripId={trip.id}
                days={days}
                weatherByDay={weatherByDay}
                todayKey={todayKey}
                activities={activities}
                resolveEntityTz={resolveEntityTz}
                getDayLabel={getDayLabel}
                skipDays={swapSuggestionDays}
                onGoToDay={requestDay}
              />
            )}

            {/* Lens filter */}
            <ChronicleLensFilter
              blocks={boardLensBlocks}
              activeLens={lens}
              onChange={handleChangeLens}
            />

            {/* A query still loading or failed must not read as an empty day */}
            {dataLoading && <LoadingSpinner label="Loading this trip's details…" className="py-3" />}
            {dataFailed && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200"
              >
                Couldn&apos;t load all of this trip&apos;s details, so some items may be missing.{' '}
                <button type="button" onClick={retryFailedQueries} className="focus-ring rounded font-semibold underline">
                  Try again
                </button>
              </div>
            )}

            {/* Stream / Board */}
            {isBoardView ? (
              <ChronicleBoardView
                days={days}
                blocksByDay={tripVisibleByDay}
                allBlocksByDay={allDayBlocks}
                overlapsByDay={tripOverlapsByDay}
                unscheduled={boardUnscheduled}
                totalUnscheduledCount={unscheduledBlocks.length}
                summaries={dayRailSummaries}
                weatherByDay={weatherByDay}
                todayKey={todayKey}
                selectedBlock={boardSelected}
                displayCurrency={displayCurrency}
                canEdit={canEditTrip}
                dragEnabled={dragToDayEnabled}
                activeDrag={activeDrag}
                tripTimezone={tripTimezone}
                homeTimezone={homeTimeZone}
                dataPending={!dataReady}
                getDayLabel={getDayLabel}
                getDayAddLabel={(day) => tripDayAddLabel(dayInfo(day))}
                onInspectBlock={(day, block) => setBoardInspector({ day, key: block.key })}
                onOpenDay={(day) => {
                  setViewMode('day');
                  requestDay(day);
                }}
                onAddToDay={(day) => {
                  setSelectedDay(day);
                  openComposer('activity', { dayChosen: true });
                }}
                onAddNoDay={() => openComposer('activity', { noDay: true, dayChosen: true })}
              />
            ) : shownMode === 'trip' ? (
              <ChronicleTripStream
                days={days}
                blocksByDay={tripVisibleByDay}
                gapBlocksByDay={allDayBlocks}
                tripId={trip.id}
                canEdit={canEditTrip}
                phase={phase}
                openingCheckFor={openingCheckFor}
                overlapsByDay={tripOverlapsByDay}
                todayKey={todayKey}
                weatherByDay={weatherByDay}
                selectedDay={selectedDay}
                selectedKey={selectedBlock?.key ?? null}
                displayCurrency={displayCurrency}
                tripTimezone={tripTimezone}
                homeTimezone={homeTimeZone}
                inlineInspectKey={mobileInspectKey}
                renderInspector={renderTripInlineInspector}
                onSelectBlock={handleTripBlockSelect}
                onCloseInline={closeInlineDetails}
                showNotes={phase === 'relive'}
                getDayLabel={getDayLabel}
                dayCountLabel={dayCountLabel}
                dataPending={!dataReady}
              />
            ) : visibleBlocks.length === 0 ? (
              dataReady &&
              (dayBlocks.length === 0 ? (
                <div className="panel">
                  <EmptyState.Compact
                    icon="calendar"
                    message={`Nothing planned${formatDateOnly(selectedDay) ? ` for ${formatDateOnly(selectedDay)}` : ''}. Enjoy the free time, or add something.`}
                  />
                </div>
              ) : (
                <div className="panel flex flex-col items-center gap-2">
                  <EmptyState.Compact icon="search" message="Nothing matches this filter on this day." />
                  <button type="button" onClick={() => setLens('all')} className="btn-ghost-sm">
                    Show everything
                  </button>
                </div>
              ))
            ) : (
              <DayStreamWithTimeline
                blocks={visibleBlocks}
                renderGap={renderDayGap}
                isGoToday={phase === 'go' && selectedDay === todayKey}
                selectMode={selectMode}
                canEdit={canEditTrip}
                tripTimezone={tripTimezone}
                dayKey={selectedDay}
                dayWeather={weatherByDay[selectedDay]}
                onCompose={openComposer}
                renderRow={(block, dimmed) => (
                  <ChronicleDraggable
                    key={block.key}
                    id={`stream:${selectedDay}:${block.key}`}
                    data={{ source: 'stream', block, fromDay: selectedDay }}
                    disabled={!dragToDayEnabled || block.stayRole === 'staying'}
                  >
                    <ChronicleBlockRow
                      block={block}
                      dayKey={selectedDay}
                      isSelected={selectMode ? selectedBulkKeys.has(block.key) : selectedBlock?.key === block.key}
                      showNotes={phase === 'relive'}
                      displayCurrency={displayCurrency}
                      tripTimezone={tripTimezone}
                      homeTimezone={homeTimeZone}
                      overlapsWith={dayOverlaps.get(block.key)}
                      openingCheck={openingCheckFor(block)}
                      afterSunsetWarning={
                        selectMode
                          ? undefined
                          : checkAfterSunset(block, weatherByDay[selectedDay], tripTimezone, selectedDay, selectedDayZone)
                      }
                      selectMode={selectMode}
                      onToggleSelect={toggleBulkKey}
                      dimmed={dimmed}
                      onClick={() => handleStreamBlockClick(block.key)}
                      inlineInspector={!selectMode && mobileInspectKey === block.key ? renderInlineInspector(block) : undefined}
                      onCloseInline={closeInlineDetails}
                    />
                  </ChronicleDraggable>
                )}
              />
            )}
          </section>
        )}

        {/* RIGHT PANE: the side panel (desktop) and the phone's map surface */}
        {isDaysView && !isBoardView && (
          <ChronicleContextPanel
            isDesktop={isDesktop}
            showBudget={showBudget}
            mobileSurface={mobileSurface}
            activeContextTab={activeContextTab}
            onSelectContextTab={(tab) => {
              if (tab === activeContextTab) return;
              // Leaving the Details tab unmounts the form, so unsaved edits there are asked about.
              void guardDetailsEdits(
                () => {
                  setRightTab(tab);
                  setMobileSurface('stream');
                },
                { sidePanel: activeContextTab === 'inspector' }
              );
            }}
            mapScope={mapScope}
            onChangeMapScope={setMapScope}
            replayOpen={replayOpen}
            replayKeyframesCount={replayKeyframes.length}
            onToggleReplay={() => setReplayOpen((open) => !open)}
            onOpenRoutePlanner={() => setRoutePlannerOpen(true)}
            onOpenMapFullscreen={() => setMapFullscreen(true)}
            activeMap={renderActiveMap('h-full')}
            recordedRouteControls={recordedRoute.controls}
            selectedDay={selectedDay}
            selectedBlock={selectedBlock}
            onInspectFromMap={handleInspectFromMap}
            inspectorContent={renderInspector(selectedBlock)}
            budgetData={budgetData}
            displayCurrency={displayCurrency}
            daySpendLabel={daySpendLabel}
            onLogExpense={() => openComposer('expense')}
            onChangeBrowse={handleChangeBrowse}
            checklists={checklists}
            onToggleChecklistItem={onToggleChecklistItem}
            savedLinks={savedLinks}
            companions={companions}
            onShowLens={handleShowLens}
          />
        )}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeDrag && (
          <div className="pointer-events-none flex max-w-xs items-center gap-2 rounded-xl border border-primary-500 bg-white px-3 py-2 text-sm font-semibold text-charcoal shadow-xl dark:border-gold dark:bg-navy-800 dark:text-white">
            <Icon
              name={CHRONICLE_TYPES[activeDrag.block.entityType].icon}
              size={16}
              className="shrink-0 text-primary-600 dark:text-gold"
            />
            <span className="truncate">{activeDrag.block.title}</span>
          </div>
        )}
      </DragOverlay>
      </DndContext>

      {/* Board view item details. Stays mounted until closed, whatever the window width, so unsaved edits are never dropped. */}
      {boardInspected && (
        <Modal
          isOpen
          onClose={() => void closeBoardInspector()}
          title={boardInspected.day === null ? unscheduledTitle(boardInspected.block) : boardInspected.block.title}
          icon={CHRONICLE_TYPES[boardInspected.block.entityType].icon}
          maxWidth="lg"
        >
          <ChronicleInspector
            tripId={trip.id}
            block={boardInspected.block}
            dayKey={boardInspected.day ?? selectedDay}
            defaultCurrency={displayCurrency}
            entryCurrency={entryCurrency}
            tripTimezone={tripTimezone}
            openingCheck={openingCheckFor(boardInspected.block)}
            afterSunsetWarning={boardInspected.day === null ? undefined : afterSunsetFor(boardInspected.block, boardInspected.day)}
            onDirtyChange={setBoardDirty}
            headingLevel={3}
            onDeleted={() => {
              setBoardDirty(false);
              setBoardInspector(null);
            }}
          />
        </Modal>
      )}

      {/* Tells screen readers which item Details now shows */}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Phone day picker */}
      <Modal isOpen={dayPickerOpen} onClose={() => setDayPickerOpen(false)} title="Days" icon="calendar" maxWidth="sm">
        <ChronicleDayList
          days={days}
          selectedDay={selectedDay}
          todayKey={todayKey}
          getDayLabel={getDayLabel}
          summaries={dayRailSummaries}
          onSelect={(day) => {
            handleJumpToDay(day);
            setDayPickerOpen(false);
          }}
        />
      </Modal>

      {/* Unified Add-to-Day Modal */}
      <TripItemComposerModal
        isOpen={composerOpen}
        onClose={() => setComposerOpen(false)}
        onDirtyChange={setComposerDirty}
        tripId={trip.id}
        tripTimezone={tripTimezone}
        dayKey={composerForTrip ? wholeTripAddDay : selectedDay}
        dayLabel={composerForTrip ? 'trip' : activeDayShortLabel}
        initialType={composerType}
        initialTitle={composerTitle}
        initialNotes={composerNotes}
        initialCost={composerCost}
        initialCurrency={composerCurrency}
        initialTime={composerTime}
        initialTransportType={composerTransportType}
        initialNoDay={composerNoDay}
        defaultCurrency={entryCurrency}
      />

      {/* Fullscreen Map Modal */}
      <Modal
        isOpen={mapFullscreen}
        onClose={() => setMapFullscreen(false)}
        title={mapScope === 'day' ? `${activeDayShortLabel} map` : mapScope === 'trip' ? 'Whole trip map' : 'Photo map'}
        icon="map"
        maxWidth="6xl"
      >
        {mapScope === 'trip' && replayKeyframes.length >= 2 && (
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate dark:text-dusk-300">
              {replayOpen
                ? `Replaying ${replayKeyframes.length} stops`
                : `${replayKeyframes.length} mapped route stops`}
            </span>
            <button
              type="button"
              onClick={() => setReplayOpen((open) => !open)}
              aria-pressed={replayOpen}
              className="btn-ghost-sm"
            >
              <Icon name={replayOpen ? 'map' : 'play'} size={16} />
              {replayOpen ? 'Static map' : 'Replay'}
            </button>
          </div>
        )}
        <div className="h-[72vh] rounded-xl overflow-hidden border border-gray-200 dark:border-dusk-700">
          {renderActiveMap('h-full', 'modal')}
        </div>
      </Modal>

      {/* Route Planner Modal */}
      <Modal
        isOpen={routePlannerOpen}
        onClose={() => setRoutePlannerOpen(false)}
        title="Multi-city route planner"
        icon="directions"
        maxWidth="6xl"
      >
        <Suspense fallback={<LoadingSpinner label="Loading the route planner…" className="py-12" />}>
          <RoutePlanner
            tripId={trip.id}
            tripStartDate={trip.startDate}
            tripEndDate={trip.endDate}
            locations={locations}
          />
        </Suspense>
      </Modal>

      <ConfirmDialogComponent />
      {/* Browser print (Ctrl+P): the print stylesheet hides everything but a print wrapper, so the
          paper version of the view on screen stays mounted. A Print menu choice swaps in the host. */}
      {!printRequest && (
        <ChroniclePrintMount
          tripTitle={trip.title}
          tripTimezone={tripTimezone}
          days={screenPrintDays}
          unscheduled={shownMode === 'trip' || shownMode === 'board' ? unscheduledBlocks : undefined}
          defaultCurrency={displayCurrency}
        />
      )}
      {printRequest && (
        <ChroniclePrintHost
          key={printRequest.id}
          tripTitle={trip.title}
          tripTimezone={tripTimezone}
          days={printDays}
          unscheduled={printRequest.scope === 'trip' ? unscheduledBlocks : undefined}
          defaultCurrency={displayCurrency}
          showMaps={printRequest.withMaps}
          onDone={() => setPrintRequest(null)}
        />
      )}
    </div>
  );
}
