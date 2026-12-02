import { Fragment, lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import type { Trip } from '../../types/trip';
import type { Activity } from '../../types/activity';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';
import type { Location } from '../../types/location';
import type { JournalEntry } from '../../types/journalEntry';
import type { Checklist } from '../../types/checklist';
import type { Companion } from '../../types/companion';
import type { TabId } from '../trip-detail/tripDetailTabs';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import lodgingService from '../../services/lodging.service';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import entityLinkService from '../../services/entityLink.service';
import savedLinkService from '../../services/savedLink.service';
import customItemService from '../../services/customItem.service';
import bookingDeadlineService from '../../services/bookingDeadline.service';
import journalEntryService, { type JournalDayDraft } from '../../services/journalEntry.service';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { useAuthStore } from '../../store/authStore';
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
import { CITY_ITEM_TABS, type CityItemRef } from '../../utils/tripCities';
import { planBulkMove } from '../../utils/chronicleBulkMove';
import { planScheduleOnDay } from '../../utils/chronicleSchedule';
import { formatCurrencyTotals, sumByCurrency } from '../../utils/chronicleSpend';
import { findOverlappingBlocks } from '../../utils/chronicleOverlaps';
import {
  dayKeyInTimezone,
  formatDateOnly,
  formatTimeInTimezone,
} from '../../utils/timezone';
import { getApiErrorMessage } from '../../lib/errors';
import formatCurrency from '../../utils/formatCurrency';
import AgendaMap from '../agenda/AgendaMap';
import Modal from '../Modal';
import PdfUploadModal from '../PdfUploadModal';
import Icon from '../ui/Icon';
import ChronicleLensFilter from './ChronicleLensFilter';
import ChronicleInspector from './ChronicleInspector';
import DayPhotoStrip from './DayPhotoStrip';
import ChroniclePlaceChip from './ChroniclePlaceChip';
import ChroniclePhasePanel from './ChroniclePhasePanel';
import ChronicleAttentionCard from './ChronicleAttentionCard';
import ChronicleOverlapChip from './ChronicleOverlapChip';
import ChroniclePrintHost from './ChroniclePrintable';
import ChroniclePrintMenu, { type ChroniclePrintScope } from './ChroniclePrintMenu';
import ChronicleTripStream from './ChronicleTripStream';
import ChronicleViewModeToggle, { type ChronicleViewMode } from './ChronicleViewModeToggle';
import { useTripCommands } from '../../hooks/useTripCommands';
import { useTripWeather } from '../../hooks/useTripWeather';
import ChronicleWeatherChip from './ChronicleWeatherChip';
import FlightStatusBadge from '../FlightStatusBadge';
import { hasWeatherTemperature, nextUpcomingFlight, weatherForChronicleDays } from '../../utils/chronicleWeather';
import TripItemComposerModal, { type ComposerItemType } from './TripItemComposerModal';

const TripMap = lazy(() => import('../TripMap'));
const PhotosMapView = lazy(() => import('../PhotosMapView'));
const RoutePlanner = lazy(() => import('../route-planner/RoutePlanner'));
const TripCitiesView = lazy(() => import('../cities/TripCitiesView'));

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
  /** Escape hatch to open any specialized legacy view (e.g. full Photos/Immich, Budget, Edit). */
  onOpenLegacyTab: (tab: TabId, editId?: number) => void;
  onShare: () => void;
}

type ContextTab = 'map' | 'inspector' | 'budget' | 'essentials';
type MobileSurface = 'stream' | 'cities' | 'phase' | 'map' | 'budget' | 'essentials';
type MapScope = 'day' | 'trip' | 'photos';

const PHASE_OPTIONS: Array<{ id: TripPhase; label: string }> = [
  { id: 'plan', label: '1. Plan' },
  { id: 'go', label: '2. Go' },
  { id: 'relive', label: '3. Relive' },
];

const TYPE_LABELS: Record<ChronicleBlock['entityType'], string> = {
  activity: 'Activity',
  transportation: 'Transport',
  lodging: 'Stay',
  food: 'Food',
  journal: 'Journal',
  expense: 'Expense',
  custom: 'Custom',
};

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
  onOpenLegacyTab,
  onShare,
}: TripChronicleViewProps) {
  const queryClient = useQueryClient();
  const resolveTz = useTimezoneResolver();
  const tripTimezone = resolveTz(trip.timezone);
  const baseCurrency = useAuthStore((state) => state.user?.baseCurrency) || 'USD';
  const displayCurrency = budgetData?.currency || baseCurrency;
  const { phase, setPhase } = useTripPhase(trip);
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  const [lens, setLens] = useState<ChronicleLens>('all');
  const [rightTab, setRightTab] = useState<ContextTab>('map');
  const [mapScope, setMapScope] = useState<MapScope>('day');
  const [mapFullscreen, setMapFullscreen] = useState(false);
  const [routePlannerOpen, setRoutePlannerOpen] = useState(false);
  const [pdfUploadOpen, setPdfUploadOpen] = useState(false);
  const [mobileSurface, setMobileSurface] = useState<MobileSurface>('stream');
  // Browse by city instead of by day: the Cities switch on desktop, the Cities surface on mobile.
  const [showCities, setShowCities] = useState(false);
  // An item opened from the city view: select its block once the stream is on its day.
  const [pendingJump, setPendingJump] = useState<{ day: string; key: string } | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ChronicleViewMode>('day');
  const [printRequest, setPrintRequest] = useState<{ scope: ChroniclePrintScope; id: number } | null>(null);
  // Mobile has no side Inspector: the tapped block expands its Inspector inline.
  const [mobileInspectKey, setMobileInspectKey] = useState<string | null>(null);

  // Composer modal state (supports pre-fill from Saved Links)
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<ComposerItemType>('activity');
  const [composerTitle, setComposerTitle] = useState('');
  const [composerNotes, setComposerNotes] = useState('');

  // Bulk select state in Plan mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedBulkKeys, setSelectedBulkKeys] = useState<Set<string>>(new Set());
  const [bulkMoveDay, setBulkMoveDay] = useState<string>('');
  const [isBulkBusy, setIsBulkBusy] = useState(false);

  // AI day draft state
  const [aiDraft, setAiDraft] = useState<JournalDayDraft | null>(null);
  const [isDraftingAi, setIsDraftingAi] = useState(false);

  // Shared TanStack Query keys — zero duplicate fetches when switching layouts
  const { data: locationLinks = [] } = useQuery({
    queryKey: ['locationLinks', trip.id],
    queryFn: () => entityLinkService.getLinksByTargetType(trip.id, 'LOCATION'),
  });
  const { data: foodLogs = [] } = useQuery({
    queryKey: ['food-log', 'trip', trip.id],
    queryFn: () => foodLogService.getEntriesByTrip(trip.id),
  });
  const { data: expenses = [] } = useQuery({
    queryKey: ['expenses', trip.id],
    queryFn: () => expenseService.getExpensesByTrip(trip.id),
  });
  const { data: savedLinks = [] } = useQuery({
    queryKey: ['savedLinks', trip.id],
    queryFn: () => savedLinkService.getSavedLinksByTrip(trip.id),
  });
  // Same keys as the trip page and the Deadlines tab, so nothing is fetched twice.
  const { data: customItems = [] } = useQuery({
    queryKey: ['customItems', trip.id],
    queryFn: () => customItemService.getCustomItemsByTrip(trip.id),
  });
  const { data: deadlines = [] } = useQuery({
    queryKey: ['deadlines', 'trip', trip.id],
    queryFn: () => bookingDeadlineService.getDeadlinesByTrip(trip.id),
  });

  const weatherByDisplayKey = useTripWeather(trip.id);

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

  const todayKey = dayKeyInTimezone(new Date().toISOString(), tripTimezone);
  const [selectedDay, setSelectedDay] = useState<string>(() => {
    if (todayKey && days.includes(todayKey)) return todayKey;
    return days[0] ?? todayKey ?? '';
  });

  useEffect(() => {
    if (days.length > 0 && !days.includes(selectedDay)) {
      setSelectedDay(todayKey && days.includes(todayKey) ? todayKey : days[0]);
    }
  }, [days, selectedDay, todayKey]);

  // Depend on the day keys' content, not the array identity: a background
  // refetch rebuilds `days` and must not wipe an in-progress bulk selection.
  const daysSignature = days.join(',');
  useEffect(() => {
    setAiDraft(null);
    setSelectedBulkKeys(new Set());
    setMobileInspectKey(null);
    setBulkMoveDay(daysSignature.split(',').find((d) => d && d !== selectedDay) ?? selectedDay);
  }, [selectedDay, trip.id, daysSignature]);

  useEffect(() => {
    if (phase !== 'plan') {
      setSelectMode(false);
      setSelectedBulkKeys(new Set());
    }
  }, [phase]);

  // Runs after the day-change reset above, so the selection it makes is the one that stays.
  useEffect(() => {
    if (!pendingJump || pendingJump.day !== selectedDay) return;
    setSelectedKey(pendingJump.key);
    setRightTab('inspector');
    setMobileInspectKey(pendingJump.key);
    setPendingJump(null);
  }, [pendingJump, selectedDay]);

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

  const visibleBlocks = useMemo(() => filterChronicleBlocks(dayBlocks, lens), [dayBlocks, lens]);
  const dayOverlaps = useMemo(() => findOverlappingBlocks(dayBlocks), [dayBlocks]);

  // Every day's blocks: the whole-trip view, the attention links and printing all read them. Built
  // once per data change (one pass per day), and only when one of those needs them.
  const needAllDays = viewMode === 'trip' || phase === 'plan' || printRequest !== null;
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
    if (viewMode !== 'trip') return byDay;
    allDayBlocks.forEach((blocks, day) => byDay.set(day, filterChronicleBlocks(blocks, lens)));
    return byDay;
  }, [viewMode, allDayBlocks, lens]);
  const tripOverlapsByDay = useMemo(() => {
    const byDay = new Map<string, Map<string, string[]>>();
    if (viewMode !== 'trip') return byDay;
    allDayBlocks.forEach((blocks, day) => byDay.set(day, findOverlappingBlocks(blocks)));
    return byDay;
  }, [viewMode, allDayBlocks]);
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

  const selectedBlock = useMemo(
    () =>
      dayBlocks.find((b) => b.key === selectedKey) ??
      unscheduledBlocks.find((b) => b.key === selectedKey) ??
      visibleBlocks[0] ??
      null,
    [dayBlocks, unscheduledBlocks, visibleBlocks, selectedKey]
  );

  const activeDayIndex = Math.max(0, days.indexOf(selectedDay));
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
  const bulkTargets = useMemo(
    () => dayBlocks.filter((b) => selectedBulkKeys.has(b.key)),
    [dayBlocks, selectedBulkKeys]
  );

  const openComposer = (type: ComposerItemType = 'activity', prefill?: { title?: string; notes?: string }) => {
    setComposerType(type);
    setComposerTitle(prefill?.title ?? '');
    setComposerNotes(prefill?.notes ?? '');
    setComposerOpen(true);
  };

  // ⌘K palette commands: "Add to today", "Add to day N", "Go to day N".
  useTripCommands({
    tripId: trip.id,
    days,
    todayKey,
    onSelectDay: setSelectedDay,
    onCompose: () => openComposer('activity'),
  });

  const toggleBulkKey = (key: string) => {
    setSelectedBulkKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSelectBlock = (key: string) => {
    if (selectMode) {
      toggleBulkKey(key);
      return;
    }
    setSelectedKey(key);
    if (rightTab !== 'map') setRightTab('inspector');
  };

  // An item clicked in the city view: jump to its day and select its block (which opens the
  // Inspector). Items with no day or no block (custom items) open their full form instead.
  const handleOpenCityItem = ({ type, id, dayKey }: CityItemRef & { dayKey: string | null }) => {
    const key = chronicleBlockKey(type, id);
    let day = dayKey;
    if (type === 'transportation') {
      // A leg's block sits on its departure day, even when the clicked row is where it arrives.
      const leg = transportation.find((t) => t.id === id);
      day = leg?.departureTime ? dayKeyInTimezone(leg.departureTime, resolveEntityTz(leg.startTimezone)) : null;
    }
    if (!key || !day || !days.includes(day)) {
      onOpenLegacyTab(CITY_ITEM_TABS[type], id);
      return;
    }
    setShowCities(false);
    setMobileSurface('stream');
    setLens('all');
    setSelectedDay(day);
    setPendingJump({ day, key });
  };

  // Tapping a stream block. Below `lg` there is no side Inspector, so the
  // block also expands its Inspector in place (tap again to collapse it).
  const handleStreamBlockClick = (key: string) => {
    handleSelectBlock(key);
    if (!selectMode) setMobileInspectKey((prev) => (prev === key ? null : key));
  };

  // A block clicked in the whole-trip view: select it and move the day to it.
  const handleTripBlockSelect = (day: string, key: string) => {
    if (day === selectedDay) {
      handleStreamBlockClick(key);
      return;
    }
    setSelectedDay(day);
    setPendingJump({ day, key });
  };

  // Jump to a block from elsewhere (an attention link): show it whatever the lens, in the stream.
  const handleJumpToBlock = (day: string, key: string) => {
    setShowCities(false);
    setMobileSurface('stream');
    setLens('all');
    setSelectedDay(day);
    setPendingJump({ day, key });
  };

  const handleJumpToDay = (day: string) => {
    setShowCities(false);
    setMobileSurface('stream');
    setSelectedDay(day);
    if (viewMode === 'trip') {
      document.querySelector<HTMLElement>(`[data-day="${day}"]`)?.scrollIntoView?.({ block: 'start' });
    }
  };

  const handleChangeViewMode = (mode: ChronicleViewMode) => {
    setViewMode(mode);
    if (mode === 'trip') {
      setSelectMode(false);
      setSelectedBulkKeys(new Set());
    }
  };

  const printDays = useMemo(() => {
    if (!printRequest) return [];
    if (printRequest.scope === 'day') {
      return [{ day: selectedDay, dayNumber: activeDayIndex + 1, blocks: dayBlocks }];
    }
    return days.map((day, index) => ({ day, dayNumber: index + 1, blocks: allDayBlocks.get(day) ?? [] }));
  }, [printRequest, selectedDay, activeDayIndex, dayBlocks, days, allDayBlocks]);

  // Open an unscheduled item in the Inspector (the side panel, or inline under its row on a phone).
  const handleInspectUnscheduled = (block: ChronicleBlock) => {
    setSelectedKey(block.key);
    setRightTab('inspector');
    setMobileInspectKey((prev) => (prev === block.key ? null : block.key));
  };

  // 1-click schedule an unscheduled item onto the active day. Activities and custom items go on as
  // all-day; transport has no all-day, so it starts at midnight and the toast says so.
  const handleQuickSchedule = async (block: ChronicleBlock) => {
    const plan = planScheduleOnDay(block, selectedDay);
    if (!plan) return;
    const title = unscheduledTitle(block);
    try {
      if (plan.kind === 'activity') {
        await activityService.updateActivity(plan.id, plan.data);
        await queryClient.invalidateQueries({ queryKey: ['activities', trip.id] });
      } else if (plan.kind === 'custom') {
        await customItemService.updateCustomItem(plan.id, plan.data);
        await queryClient.invalidateQueries({ queryKey: ['customItems', trip.id] });
      } else if (plan.kind === 'transportation') {
        await transportationService.updateTransportation(plan.id, plan.data);
        await queryClient.invalidateQueries({ queryKey: ['transportation', trip.id] });
      } else if (plan.kind === 'food') {
        await foodLogService.updateEntry(trip.id, plan.id, plan.data);
        await queryClient.invalidateQueries({ queryKey: ['food-log'] });
      } else if (plan.kind === 'journal') {
        await journalEntryService.updateJournalEntry(plan.id, plan.data);
        await queryClient.invalidateQueries({ queryKey: ['journal', trip.id] });
      } else if (plan.kind === 'expense') {
        await expenseService.updateExpense(trip.id, plan.id, plan.data);
        await queryClient.invalidateQueries({ queryKey: ['expenses', trip.id] });
      }
      if (plan.needsTime) {
        // The item now sits on the day: open it so its time can be set.
        setSelectedKey(block.key);
        setRightTab('inspector');
        toast.success(`Scheduled "${title}" on Day ${activeDayIndex + 1}. Set its time in the Inspector.`);
      } else {
        toast.success(`Scheduled "${title}" on Day ${activeDayIndex + 1} as all-day`);
      }
      setMobileInspectKey(null);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not schedule item'));
    }
  };

  // Bulk reschedule selected blocks of this day to another day. Acts on every
  // selected block, including ones a lens change has hidden from the stream.
  const handleBulkMove = async () => {
    if (!bulkMoveDay || bulkTargets.length === 0 || isBulkBusy) return;
    if (bulkMoveDay === selectedDay) {
      toast.error('Pick a different day to move these to');
      return;
    }
    const { patches, skipped } = planBulkMove(
      bulkTargets,
      { activities, transportation, lodging, foodLogs, customItems },
      selectedDay,
      bulkMoveDay,
      resolveEntityTz
    );
    if (patches.length === 0) {
      toast.error(
        skipped.length > 0
          ? `${skipped.length === 1 ? 'That meal has' : 'Those meals have'} no day set, so ${skipped.length === 1 ? 'it' : 'they'} can't move. Open ${skipped.length === 1 ? 'it' : 'each'} and pick a day.`
          : 'Nothing to move'
      );
      return;
    }

    setIsBulkBusy(true);
    let moved = 0;
    try {
      for (const patch of patches) {
        if (patch.kind === 'activity') await activityService.updateActivity(patch.id, patch.data);
        else if (patch.kind === 'transportation') await transportationService.updateTransportation(patch.id, patch.data);
        else if (patch.kind === 'lodging') await lodgingService.updateLodging(patch.id, patch.data);
        else if (patch.kind === 'custom') await customItemService.updateCustomItem(patch.id, patch.data);
        else if (patch.kind === 'journal') await journalEntryService.updateJournalEntry(patch.id, patch.data);
        else if (patch.kind === 'food') await foodLogService.updateEntry(trip.id, patch.id, patch.data);
        else await expenseService.updateExpense(trip.id, patch.id, patch.data);
        moved += 1;
      }
      const skippedNote =
        skipped.length > 0
          ? ` ${skipped.length} meal${skipped.length === 1 ? ' has' : 's have'} no day set, so ${skipped.length === 1 ? 'it' : 'they'} stayed put.`
          : '';
      toast.success(
        `Moved ${moved} item${moved === 1 ? '' : 's'} to ${formatDateOnly(bulkMoveDay)}.${skippedNote}`
      );
      setSelectedBulkKeys(new Set());
      setSelectMode(false);
    } catch (err) {
      toast.error(
        getApiErrorMessage(
          err,
          moved > 0
            ? `Moved ${moved} of ${patches.length} items before something went wrong`
            : 'Could not move selected items'
        )
      );
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['activities', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['transportation', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['lodging', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['customItems', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['journal', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['expenses', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['budget-summary', trip.id] }),
      ]);
      setIsBulkBusy(false);
    }
  };

  // Bulk delete selected stream blocks
  const handleBulkDelete = async () => {
    if (bulkTargets.length === 0 || isBulkBusy) return;
    const targets = bulkTargets;
    const count = targets.length;
    const confirmed = await confirm({
      title: `Delete ${count} selected item${count === 1 ? '' : 's'}?`,
      message: 'This permanently removes the selected items from this trip.',
      confirmLabel: 'Delete',
      variant: 'danger',
    });
    if (!confirmed) return;

    setIsBulkBusy(true);
    try {
      for (const b of targets) {
        if (b.entityType === 'activity') await activityService.deleteActivity(b.entityId);
        else if (b.entityType === 'transportation') await transportationService.deleteTransportation(b.entityId);
        else if (b.entityType === 'lodging') await lodgingService.deleteLodging(b.entityId);
        else if (b.entityType === 'food') await foodLogService.deleteEntry(trip.id, b.entityId);
        else if (b.entityType === 'journal') await journalEntryService.deleteJournalEntry(b.entityId);
        else if (b.entityType === 'expense') await expenseService.deleteExpense(trip.id, b.entityId);
        else if (b.entityType === 'custom') await customItemService.deleteCustomItem(b.entityId);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['activities', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['transportation', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['lodging', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['customItems', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['food-log'] }),
        queryClient.invalidateQueries({ queryKey: ['journal', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['expenses', trip.id] }),
        queryClient.invalidateQueries({ queryKey: ['budget-summary', trip.id] }),
      ]);
      toast.success(`Deleted ${targets.length} item${targets.length === 1 ? '' : 's'}`);
      setSelectedBulkKeys(new Set());
      setSelectMode(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete selected items'));
    } finally {
      setIsBulkBusy(false);
    }
  };

  const handleGenerateAiDraft = async () => {
    if (isDraftingAi) return;
    setIsDraftingAi(true);
    try {
      const draft = await journalEntryService.generateDayDraft(trip.id, selectedDay);
      setAiDraft(draft);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not generate AI day summary'));
    } finally {
      setIsDraftingAi(false);
    }
  };

  const handleSaveAiDraft = async () => {
    if (!aiDraft) return;
    try {
      await journalEntryService.createJournalEntry({
        tripId: trip.id,
        title: aiDraft.title,
        content: aiDraft.body,
        entryDate: aiDraft.date,
        entryType: 'daily',
      });
      await queryClient.invalidateQueries({ queryKey: ['journal', trip.id] });
      toast.success('Saved AI draft to your journal');
      setAiDraft(null);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not save draft'));
    }
  };

  const renderActiveMap = (heightClass: string) => {
    if (mapScope === 'trip') {
      return (
        <Suspense fallback={<div className={`${heightClass} flex items-center justify-center text-xs text-slate dark:text-dusk-400`}>Loading trip map…</div>}>
          <TripMap transportations={transportation} height="100%" />
        </Suspense>
      );
    }
    if (mapScope === 'photos') {
      return (
        <Suspense fallback={<div className={`${heightClass} flex items-center justify-center text-xs text-slate dark:text-dusk-400`}>Loading photo map…</div>}>
          <PhotosMapView tripId={trip.id} fetchAllPhotos fill />
        </Suspense>
      );
    }
    return (
      <AgendaMap
        items={agendaItems}
        activeKey={selectedBlock?.key ?? null}
        onSelect={handleSelectBlock}
        className="h-full"
      />
    );
  };

  const renderInspector = (block: ChronicleBlock | null) => (
    <ChronicleInspector
      tripId={trip.id}
      block={block}
      dayKey={selectedDay}
      defaultCurrency={displayCurrency}
      tripTimezone={tripTimezone}
      onOpenLegacyTab={onOpenLegacyTab}
      onDeleted={() => {
        setSelectedKey(null);
        setMobileInspectKey(null);
      }}
    />
  );

  const renderContextBody = (tab: ContextTab) => {
    if (tab === 'map') {
      return (
        <div className="space-y-3">
          {/* Map Scope Switcher + Route Planner + Expand */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="inline-flex p-0.5 rounded-lg border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 text-xs">
              {(
                [
                  { id: 'day', label: 'Day' },
                  { id: 'trip', label: 'Trip' },
                  { id: 'photos', label: 'Photos' },
                ] as Array<{ id: MapScope; label: string }>
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setMapScope(s.id)}
                  aria-pressed={mapScope === s.id}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    mapScope === s.id
                      ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900'
                      : 'text-slate dark:text-dusk-300 hover:text-charcoal dark:hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRoutePlannerOpen(true)}
                className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 text-xs font-semibold text-charcoal dark:text-warm-gray hover:border-primary-400 dark:hover:border-gold/50"
              >
                Route planner
              </button>
              <button
                type="button"
                onClick={() => setMapFullscreen(true)}
                className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 text-xs font-semibold text-charcoal dark:text-warm-gray hover:border-primary-400 dark:hover:border-gold/50"
                title="Expand map"
              >
                Expand
              </button>
            </div>
          </div>

          <div className="h-[340px] lg:h-[400px] rounded-xl overflow-hidden border border-gray-200 dark:border-dusk-700">
            {renderActiveMap('h-full')}
          </div>

          {mapScope === 'day' && selectedBlock && (
            <div className="p-3 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 text-xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-primary-600 dark:text-gold truncate">
                  #{selectedBlock.number} · {selectedBlock.title}
                </div>
                <p className="text-slate dark:text-dusk-400 mt-0.5">
                  {selectedBlock.point
                    ? 'Synced with numbered map pin.'
                    : 'No map coordinates for this item yet.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRightTab('inspector')}
                className="shrink-0 font-semibold text-primary-600 dark:text-teal-300 hover:underline"
              >
                Inspect →
              </button>
            </div>
          )}
        </div>
      );
    }

    if (tab === 'inspector') {
      return renderInspector(selectedBlock);
    }

    if (tab === 'budget') {
      const totalSpent = budgetData?.spent ?? 0;
      const totalBudget = budgetData?.budget ?? null;
      const currency = displayCurrency;
      const pct = totalBudget && totalBudget > 0 ? Math.min(100, Math.round((totalSpent / totalBudget) * 100)) : 0;

      return (
        <div className="p-4 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 space-y-3 text-xs">
          <div className="flex items-baseline justify-between">
            <span className="font-semibold text-slate dark:text-dusk-400">Day spend</span>
            <span className="text-base font-bold text-charcoal dark:text-white tabular-nums">
              {daySpendLabel || formatCurrency(0, currency)}
            </span>
          </div>
          {totalBudget != null && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-slate dark:text-dusk-400">
                <span>Trip total</span>
                <span className="tabular-nums font-semibold text-charcoal dark:text-white">
                  {formatCurrency(totalSpent, currency)} / {formatCurrency(totalBudget, currency)}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-cream dark:bg-navy-900 overflow-hidden">
                <div
                  className="h-full bg-primary-600 dark:bg-gold transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}
          <div className="pt-2 border-t border-gray-100 dark:border-dusk-700 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => openComposer('expense')}
              className="btn btn-primary text-xs py-1.5 px-3"
            >
              + Log expense
            </button>
            <button
              type="button"
              onClick={() => onOpenLegacyTab('budget')}
              className="font-semibold text-primary-600 dark:text-teal-300 hover:underline"
            >
              Full budget and settle-up →
            </button>
          </div>
        </div>
      );
    }

    // Essentials tab
    return (
      <div className="space-y-3 text-xs">
        <div className="p-4 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 space-y-2.5">
          <div className="font-semibold text-charcoal dark:text-white">Trip checklists</div>
          {checklists.length === 0 ? (
            <p className="text-slate dark:text-dusk-400">No checklists attached to this trip yet.</p>
          ) : (
            checklists.slice(0, 2).map((cl) => (
              <div key={cl.id} className="space-y-1.5">
                <div className="font-medium text-primary-600 dark:text-gold">{cl.name}</div>
                {(cl.items ?? []).slice(0, 5).map((item) => (
                  <label key={item.id} className="flex items-center gap-2 cursor-pointer py-0.5">
                    <input
                      type="checkbox"
                      checked={item.isChecked}
                      onChange={(e) => onToggleChecklistItem(cl.id, item.id, e.target.checked)}
                      className="rounded accent-primary-600 dark:accent-gold"
                    />
                    <span
                      className={
                        item.isChecked
                          ? 'line-through text-slate dark:text-dusk-400'
                          : 'text-charcoal dark:text-warm-gray'
                      }
                    >
                      {item.name}
                    </span>
                  </label>
                ))}
              </div>
            ))
          )}
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 space-y-2">
          <div className="font-semibold text-charcoal dark:text-white">Quick access</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { tab: 'deadlines', label: 'Deadlines' },
                { tab: 'links', label: `Links (${savedLinks.length})` },
                { tab: 'companions', label: `People (${companions.length})` },
                { tab: 'emergency', label: 'Emergency' },
                { tab: 'local-norms', label: 'Local norms' },
              ] as Array<{ tab: TabId; label: string }>
            ).map((link) => (
              <button
                key={link.tab}
                type="button"
                onClick={() => onOpenLegacyTab(link.tab)}
                className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 font-semibold text-charcoal dark:text-warm-gray hover:border-primary-400 dark:hover:border-gold/50 text-left"
              >
                {link.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const phasePanel = (
    <ChroniclePhasePanel
      phase={phase}
      tripId={trip.id}
      tripTimezone={tripTimezone}
      todayWeather={todayKey ? weatherByDay[todayKey] : undefined}
      nextFlight={phase === 'go' ? nextUpcomingFlight(transportation, new Date()) : null}
      activeDayIndex={activeDayIndex}
      unscheduled={unscheduledBlocks}
      savedLinks={savedLinks}
      deadlines={deadlines}
      totalPhotosCount={totalPhotosCount}
      journalCount={journalEntries.length}
      inspectedKey={selectedKey}
      inlineInspectKey={mobileInspectKey}
      renderInspector={renderInspector}
      onInspect={handleInspectUnscheduled}
      onSchedule={handleQuickSchedule}
      onUseSavedLink={(link) =>
        openComposer('activity', {
          title: link.title || '',
          notes: [link.url, link.notes].filter(Boolean).join('\n'),
        })
      }
      onImportPdf={() => setPdfUploadOpen(true)}
      onOpenLegacyTab={onOpenLegacyTab}
      onShare={onShare}
      attention={
        <ChronicleAttentionCard
          tripId={trip.id}
          days={days}
          blockDay={(key) => blockDayByKey.get(key) ?? null}
          onSelectBlock={handleJumpToBlock}
          onSelectDay={handleJumpToDay}
          onOpenLegacyTab={onOpenLegacyTab}
        />
      }
    />
  );

  return (
    <div className="space-y-4">
      {/* Chronicle Top Bar: Phase Switcher + Photos + Select + Add */}
      <div className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div
          role="group"
          aria-label="Trip lifecycle phase"
          className="inline-flex items-center p-1 rounded-xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900"
        >
          {PHASE_OPTIONS.map((opt) => {
            const active = phase === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPhase(opt.id)}
                aria-pressed={active}
                className={`px-3 py-1.5 min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900 shadow-sm'
                    : 'text-slate dark:text-dusk-300 hover:text-charcoal dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {phase === 'plan' && viewMode === 'day' && visibleBlocks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectMode((v) => !v);
                setSelectedBulkKeys(new Set());
              }}
              aria-pressed={selectMode}
              className={`btn text-xs py-2 px-3 ${selectMode ? 'btn-primary' : 'btn-secondary'}`}
            >
              {selectMode ? 'Done' : 'Select'}
            </button>
          )}
          <ChroniclePrintMenu
            dayLabel={`Day ${activeDayIndex + 1}`}
            onPrint={(scope) => setPrintRequest({ scope, id: Date.now() })}
          />
          <button
            type="button"
            onClick={() => onOpenLegacyTab('photos')}
            className="btn btn-secondary text-xs py-2 px-3 inline-flex items-center gap-1.5"
          >
            <Icon name="photos" size={16} />
            <span>Photos ({totalPhotosCount})</span>
          </button>
          <button
            type="button"
            onClick={() => openComposer('activity')}
            className="btn btn-primary text-xs py-2 px-3.5 inline-flex items-center gap-1.5"
          >
            <Icon name="add" size={16} />
            <span>Add to Day {days.length > 0 ? activeDayIndex + 1 : ''}</span>
          </button>
        </div>
      </div>

      {/* Bulk Action Bar (when Select mode is active in Plan) */}
      {selectMode && bulkTargets.length > 0 && (
        <div className="rounded-xl border border-primary-500/40 dark:border-gold/40 bg-primary-50 dark:bg-navy-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-charcoal dark:text-white">
            {bulkTargets.length} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {days.length > 1 && (
              <>
                <select
                  aria-label="Move selected items to day"
                  value={bulkMoveDay}
                  onChange={(e) => setBulkMoveDay(e.target.value)}
                  className="input py-1 text-xs"
                >
                  {days.map((d, idx) => (
                    <option key={d} value={d}>
                      Day {idx + 1} · {formatDateOnly(d)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleBulkMove}
                  disabled={isBulkBusy}
                  className="btn btn-primary text-xs py-1.5 px-3"
                >
                  Move
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleBulkDelete}
              disabled={isBulkBusy}
              className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-700 bg-white dark:bg-navy-900 font-semibold text-red-700 dark:text-red-300"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Mobile Day Stepper + Surface Switcher */}
      <div className="lg:hidden space-y-2.5">
        {days.length > 0 && !showCities && (
          <ChronicleViewModeToggle value={viewMode} onChange={handleChangeViewMode} />
        )}
        {days.length > 0 && !showCities && viewMode === 'day' && (
          <div className="flex items-center justify-between gap-2 p-2 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800">
            <button
              type="button"
              disabled={activeDayIndex <= 0}
              onClick={() => setSelectedDay(days[Math.max(0, activeDayIndex - 1)])}
              className="min-w-[44px] min-h-[40px] rounded-lg border border-gray-200 dark:border-dusk-700 flex items-center justify-center disabled:opacity-40"
              aria-label="Previous day"
            >
              ‹
            </button>
            <div className="text-center min-w-0">
              <div className="text-xs font-bold text-charcoal dark:text-white">
                Day {activeDayIndex + 1} of {days.length}
              </div>
              <div className="text-xs text-slate dark:text-dusk-400">
                {formatDateOnly(selectedDay)}
              </div>
            </div>
            <button
              type="button"
              disabled={activeDayIndex >= days.length - 1}
              onClick={() => setSelectedDay(days[Math.min(days.length - 1, activeDayIndex + 1)])}
              className="min-w-[44px] min-h-[40px] rounded-lg border border-gray-200 dark:border-dusk-700 flex items-center justify-center disabled:opacity-40"
              aria-label="Next day"
            >
              ›
            </button>
          </div>
        )}

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {(
            [
              { id: 'stream', label: 'Stream' },
              { id: 'cities', label: 'Cities' },
              { id: 'phase', label: phaseSurfaceLabel },
              { id: 'map', label: 'Map' },
              { id: 'budget', label: 'Budget' },
              { id: 'essentials', label: 'Essentials' },
            ] as Array<{ id: MobileSurface; label: string }>
          ).map((s) => {
            const pressed = s.id === 'cities' ? showCities : !showCities && mobileSurface === s.id;
            return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setShowCities(s.id === 'cities');
                if (s.id !== 'cities') setMobileSurface(s.id);
              }}
              aria-pressed={pressed}
              className={`min-h-[40px] rounded-lg border text-xs font-semibold transition-colors ${
                pressed
                  ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900 border-primary-600 dark:border-gold'
                  : 'bg-white dark:bg-navy-800 text-slate dark:text-dusk-300 border-gray-200 dark:border-dusk-700'
              }`}
            >
              {s.label}
            </button>
            );
          })}
        </div>
      </div>

      {/* Main 3-Pane Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: Outline + Phase Companion (Desktop) */}
        <aside className="hidden lg:block lg:col-span-3 space-y-4 sticky top-24">
          <div className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-3.5 space-y-2">
            <div
              role="group"
              aria-label="Browse the trip by"
              className="grid grid-cols-2 gap-1 p-0.5 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-xs"
            >
              {(
                [
                  { id: false, label: 'Days' },
                  { id: true, label: 'Cities' },
                ] as Array<{ id: boolean; label: string }>
              ).map((option) => (
                <button
                  key={option.label}
                  type="button"
                  onClick={() => setShowCities(option.id)}
                  aria-pressed={showCities === option.id}
                  className={`py-1.5 rounded-md font-semibold transition-colors ${
                    showCities === option.id
                      ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900'
                      : 'text-slate dark:text-dusk-300 hover:text-charcoal dark:hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate dark:text-dusk-400">
                {phase === 'relive' ? 'Story chapters' : 'Trip days'}
              </h2>
              <button
                type="button"
                onClick={() => onOpenLegacyTab('dashboard')}
                className="text-xs font-medium text-primary-600 dark:text-teal-300 hover:underline"
              >
                Overview
              </button>
            </div>
            {days.length === 0 ? (
              <p className="text-xs text-slate dark:text-dusk-400 py-2">
                Add trip dates or schedule an item to build your day outline.
              </p>
            ) : (
              <div className="space-y-1 max-h-[260px] overflow-y-auto pr-1">
                {days.map((d, idx) => {
                  const active = d === selectedDay;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setSelectedDay(d);
                        setShowCities(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition-colors ${
                        active
                          ? 'bg-primary-50 dark:bg-gold/15 text-primary-700 dark:text-gold font-semibold border border-primary-200 dark:border-gold/30'
                          : 'text-slate dark:text-dusk-300 hover:bg-cream dark:hover:bg-navy-900'
                      }`}
                    >
                      <span className="truncate">
                        Day {idx + 1} · {formatDateOnly(d)}
                      </span>
                      {d === todayKey && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-primary-600 dark:bg-gold text-white dark:text-navy-900">
                          Today
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Phase-Specific Left Card */}
          {phasePanel}
        </aside>

        {/* Phase surface on a phone: the left aside's essentials, which the desktop aside hides below lg */}
        {!showCities && mobileSurface === 'phase' && (
          <section className="lg:hidden space-y-3" aria-label="Trip essentials">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onOpenLegacyTab('dashboard')}
                className="min-h-[36px] px-3 text-xs font-semibold text-primary-600 dark:text-teal-300 hover:underline"
              >
                Overview
              </button>
            </div>
            {phasePanel}
          </section>
        )}

        {/* Cities: the trip browsed by city, in place of the day stream and its side panel */}
        {showCities && (
          <section className="lg:col-span-9 min-w-0 rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-4">
            <Suspense fallback={<div className="py-12 text-center text-sm text-slate dark:text-dusk-400">Loading cities…</div>}>
              <TripCitiesView
                tripId={trip.id}
                tripTimezone={tripTimezone}
                onOpenItem={handleOpenCityItem}
                onOpenPhotos={() => onOpenLegacyTab('photos')}
              />
            </Suspense>
          </section>
        )}

        {/* CENTER PANE: Chronological Stream */}
        {!showCities && (
        <section
          className={`lg:col-span-5 space-y-3.5 min-w-0 ${
            mobileSurface !== 'stream' ? 'hidden lg:block' : ''
          }`}
        >
          <div className="hidden lg:block">
            <ChronicleViewModeToggle value={viewMode} onChange={handleChangeViewMode} />
          </div>

          {/* Phase Hero */}
          {viewMode === 'day' && phase === 'go' && (
            <div className="rounded-2xl border-2 border-primary-500/40 dark:border-gold/40 bg-white dark:bg-navy-800 p-4 space-y-3 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-primary-600 dark:text-gold">
                    Live companion · {formatDateOnly(selectedDay)}
                  </div>
                  <div className="text-base font-display font-bold text-charcoal dark:text-white mt-0.5">
                    {visibleBlocks[0] ? `Next up: ${visibleBlocks[0].title}` : 'Open schedule today'}
                  </div>
                </div>
                <ChronicleWeatherChip weather={weatherByDay[selectedDay]} />
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-gray-100 dark:border-dusk-700">
                <button
                  type="button"
                  onClick={() => openComposer('expense')}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-xs font-semibold text-charcoal dark:text-white"
                >
                  + Expense
                </button>
                <button
                  type="button"
                  onClick={() => openComposer('food')}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-xs font-semibold text-charcoal dark:text-white"
                >
                  + Meal
                </button>
                <button
                  type="button"
                  onClick={() => openComposer('journal')}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-xs font-semibold text-charcoal dark:text-white"
                >
                  + Quick note
                </button>
              </div>
            </div>
          )}

          {viewMode === 'day' && phase === 'relive' && (
            <>
              <div className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-4 space-y-2.5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-primary-600 dark:text-gold">
                    Chapter {activeDayIndex + 1} · {formatDateOnly(selectedDay)}
                  </span>
                  <ChronicleWeatherChip weather={weatherByDay[selectedDay]} />
                  <button
                    type="button"
                    onClick={handleGenerateAiDraft}
                    disabled={isDraftingAi}
                    className="px-3 py-1.5 rounded-lg border border-primary-500/40 dark:border-gold/40 text-xs font-semibold text-primary-600 dark:text-gold hover:bg-primary-50 dark:hover:bg-gold/10 disabled:opacity-50"
                  >
                    {isDraftingAi ? 'Drafting…' : 'AI draft day story'}
                  </button>
                </div>
                {aiDraft ? (
                  <div className="p-3 rounded-xl bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 space-y-2">
                    <div className="font-display font-bold text-charcoal dark:text-white">
                      {aiDraft.title}
                    </div>
                    <p className="text-xs text-slate dark:text-warm-gray whitespace-pre-wrap leading-relaxed">
                      {aiDraft.body}
                    </p>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setAiDraft(null)}
                        className="btn btn-secondary text-xs py-1 px-2.5"
                      >
                        Discard
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveAiDraft}
                        className="btn btn-primary text-xs py-1 px-3"
                      >
                        Save to Journal
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate dark:text-dusk-400">
                    Review your day's timeline, meals, photos, and notes in editorial order, or generate an AI first draft for this day.
                  </p>
                )}
              </div>

              <DayPhotoStrip
                tripId={trip.id}
                dayKey={selectedDay}
                tripTimezone={tripTimezone}
                onOpenPhotos={() => onOpenLegacyTab('photos')}
              />
            </>
          )}

          {/* Plan has no hero card: the day's weather gets its own slim header */}
          {viewMode === 'day' && phase === 'plan' && hasWeatherTemperature(weatherByDay[selectedDay]) && (
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="min-w-0 truncate text-xs font-bold uppercase tracking-wider text-primary-600 dark:text-gold">
                Day {activeDayIndex + 1} · {formatDateOnly(selectedDay)}
              </span>
              <ChronicleWeatherChip weather={weatherByDay[selectedDay]} />
            </div>
          )}

          {/* Responsive Lens Filter */}
          <ChronicleLensFilter
            blocks={viewMode === 'trip' ? allBlocksFlat : dayBlocks}
            activeLens={lens}
            onChange={setLens}
          />

          {/* Stream Blocks */}
          {viewMode === 'trip' ? (
            <ChronicleTripStream
              days={days}
              blocksByDay={tripVisibleByDay}
              overlapsByDay={tripOverlapsByDay}
              todayKey={todayKey}
              weatherByDay={weatherByDay}
              selectedDay={selectedDay}
              selectedKey={selectedBlock?.key ?? null}
              displayCurrency={displayCurrency}
              inlineInspectKey={mobileInspectKey}
              renderInspector={renderInspector}
              onSelectBlock={handleTripBlockSelect}
            />
          ) : visibleBlocks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-300 dark:border-dusk-700 bg-white/70 dark:bg-navy-800/60 p-8 text-center space-y-3">
              <p className="text-sm font-medium text-charcoal dark:text-white">
                {dayBlocks.length === 0
                  ? `Nothing scheduled for ${formatDateOnly(selectedDay) || 'this day'} yet.`
                  : 'No blocks match this filter on this day.'}
              </p>
              <button
                type="button"
                onClick={() => (dayBlocks.length === 0 ? openComposer('activity') : setLens('all'))}
                className="btn btn-primary text-xs"
              >
                {dayBlocks.length === 0 ? '+ Add first item' : 'Show all blocks'}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleBlocks.map((block) => {
                const isSelected = selectMode
                  ? selectedBulkKeys.has(block.key)
                  : selectedBlock?.key === block.key;
                return (
                  <Fragment key={block.key}>
                    <div
                      className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all ${
                        isSelected
                          ? 'border-primary-500 dark:border-gold bg-white dark:bg-navy-800 shadow-md'
                          : 'border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 hover:border-primary-300 dark:hover:border-dusk-500'
                      }`}
                    >
                      {selectMode && (
                        <input
                          type="checkbox"
                          checked={selectedBulkKeys.has(block.key)}
                          onChange={() => toggleBulkKey(block.key)}
                          className="mt-1 h-4 w-4 shrink-0 rounded accent-primary-600 dark:accent-gold"
                          aria-label={`Select ${block.title}`}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => handleStreamBlockClick(block.key)}
                        aria-pressed={isSelected}
                        className="flex-1 min-w-0 text-left flex items-start gap-3"
                      >
                        <div className="flex flex-col items-center shrink-0 w-12">
                          <span className="text-xs font-mono font-semibold text-slate dark:text-dusk-300">
                            {block.time ? formatTimeInTimezone(block.time, block.timezone) : 'All day'}
                          </span>
                          <span
                            className={`mt-1.5 w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                              isSelected
                                ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900'
                                : 'bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 text-slate dark:text-dusk-300'
                            }`}
                          >
                            {block.number}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 text-slate dark:text-dusk-300 shrink-0">
                                {TYPE_LABELS[block.entityType]}
                              </span>
                              <span className="text-sm font-bold text-charcoal dark:text-white truncate">
                                {block.title}
                              </span>
                            </div>
                            {block.cost != null && block.cost > 0 && (
                              <span className="text-xs font-mono font-semibold text-slate dark:text-dusk-300 shrink-0">
                                {formatCurrency(block.cost, block.currency || displayCurrency)}
                              </span>
                            )}
                          </div>

                          {block.subtitle && (
                            <p className="text-xs text-slate dark:text-dusk-400 truncate">
                              {block.subtitle}
                            </p>
                          )}

                          {phase === 'relive' && block.notes && (
                            <p className="text-xs text-charcoal dark:text-warm-gray pt-1 line-clamp-3 leading-relaxed">
                              {block.notes}
                            </p>
                          )}

                          <div className="pt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate dark:text-dusk-400">
                            {block.rating != null && (
                              <span className="text-primary-600 dark:text-gold font-semibold">
                                {'★'.repeat(block.rating)}
                              </span>
                            )}
                            {block.confirmationNumber && (
                              <span className="font-mono">Ref: {block.confirmationNumber}</span>
                            )}
                            {block.point && <span>Mapped</span>}
                            <ChronicleOverlapChip with={dayOverlaps.get(block.key)} />
                            <ChroniclePlaceChip place={block.place} endPlace={block.endPlace} />
                            <FlightStatusBadge flightTracking={block.flightTracking} compact />
                          </div>
                        </div>
                      </button>
                    </div>
                    {!selectMode && mobileInspectKey === block.key && (
                      <div className="lg:hidden rounded-2xl border border-primary-500/40 dark:border-gold/40 bg-cream dark:bg-navy-900 p-2 space-y-2">
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => setMobileInspectKey(null)}
                            className="min-h-[36px] px-3 text-xs font-semibold text-primary-600 dark:text-teal-300 hover:underline"
                          >
                            Close details
                          </button>
                        </div>
                        {renderInspector(block)}
                      </div>
                    )}
                  </Fragment>
                );
              })}
            </div>
          )}
        </section>
        )}

        {/* RIGHT PANE: Synced Context Panel (Desktop) + Mobile Surface */}
        {!showCities && (
        <aside
          className={`lg:col-span-4 space-y-3 lg:sticky lg:top-24 ${
            mobileSurface === 'stream' || mobileSurface === 'phase' ? 'hidden lg:block' : ''
          }`}
        >
          <div className="hidden lg:grid grid-cols-4 gap-1 p-1 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800">
            {(
              [
                { id: 'map', label: 'Map' },
                { id: 'inspector', label: 'Inspector' },
                { id: 'budget', label: 'Budget' },
                { id: 'essentials', label: 'Essentials' },
              ] as Array<{ id: ContextTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                aria-pressed={rightTab === t.id}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  rightTab === t.id
                    ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900'
                    : 'text-slate dark:text-dusk-300 hover:text-charcoal dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {renderContextBody(
            mobileSurface === 'stream' || mobileSurface === 'phase' ? rightTab : (mobileSurface as ContextTab)
          )}
        </aside>
        )}
      </div>

      {/* Unified Add-to-Day Modal */}
      <TripItemComposerModal
        isOpen={composerOpen}
        onClose={() => setComposerOpen(false)}
        tripId={trip.id}
        tripTimezone={tripTimezone}
        dayKey={selectedDay}
        initialType={composerType}
        initialTitle={composerTitle}
        initialNotes={composerNotes}
        defaultCurrency={displayCurrency}
      />

      {/* Fullscreen Map Modal */}
      <Modal
        isOpen={mapFullscreen}
        onClose={() => setMapFullscreen(false)}
        title={mapScope === 'day' ? `Day ${activeDayIndex + 1} Map` : mapScope === 'trip' ? 'Whole trip map' : 'Photo Map'}
        icon="map"
        maxWidth="6xl"
      >
        <div className="h-[72vh] rounded-xl overflow-hidden border border-gray-200 dark:border-dusk-700">
          {renderActiveMap('h-full')}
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
        <Suspense fallback={<div className="py-12 text-center text-sm text-slate dark:text-dusk-400">Loading route planner…</div>}>
          <RoutePlanner
            tripId={trip.id}
            tripStartDate={trip.startDate}
            tripEndDate={trip.endDate}
            locations={locations}
          />
        </Suspense>
      </Modal>

      {/* PDF Booking Import Modal */}
      <PdfUploadModal
        isOpen={pdfUploadOpen}
        onClose={() => setPdfUploadOpen(false)}
        tripId={trip.id}
      />

      <ConfirmDialogComponent />
      {printRequest && (
        <ChroniclePrintHost
          key={printRequest.id}
          tripTitle={trip.title}
          tripTimezone={tripTimezone}
          days={printDays}
          unscheduled={printRequest.scope === 'trip' ? unscheduledBlocks : undefined}
          defaultCurrency={displayCurrency}
          onDone={() => setPrintRequest(null)}
        />
      )}
    </div>
  );
}
