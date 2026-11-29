import { useEffect, useMemo, useState } from 'react';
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
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import entityLinkService from '../../services/entityLink.service';
import savedLinkService from '../../services/savedLink.service';
import journalEntryService, { type JournalDayDraft } from '../../services/journalEntry.service';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { useTripPhase, type TripPhase } from '../../hooks/useTripPhase';
import {
  buildDayChronicle,
  chronicleBlocksToAgendaItems,
  filterChronicleBlocks,
  type ChronicleBlock,
  type ChronicleLens,
} from '../../utils/dayChronicle';
import { tripDayKeys } from '../../utils/dayAgenda';
import { dayKeyInTimezone, formatDateOnly, formatTimeInTimezone } from '../../utils/timezone';
import { getApiErrorMessage } from '../../lib/errors';
import AgendaMap from '../agenda/AgendaMap';
import Icon from '../ui/Icon';
import ChronicleLensFilter from './ChronicleLensFilter';
import TripItemComposerModal, { type ComposerItemType } from './TripItemComposerModal';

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
type MobileSurface = 'stream' | 'map' | 'budget' | 'essentials';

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
  const { phase, setPhase } = useTripPhase(trip);

  const [lens, setLens] = useState<ChronicleLens>('all');
  const [rightTab, setRightTab] = useState<ContextTab>('map');
  const [mobileSurface, setMobileSurface] = useState<MobileSurface>('stream');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<ComposerItemType>('activity');
  const [aiDraft, setAiDraft] = useState<JournalDayDraft | null>(null);
  const [isDraftingAi, setIsDraftingAi] = useState(false);

  // Shared TanStack Query keys — zero duplicate fetches when switching layouts
  const { data: locationLinks = [] } = useQuery({
    queryKey: ['locationLinks', trip.id],
    queryFn: () => entityLinkService.getLinksByTargetType(trip.id, 'LOCATION'),
  });
  const { data: foodLogs = [] } = useQuery({
    queryKey: ['foodLog', trip.id],
    queryFn: () => foodLogService.getEntriesByTrip(trip.id),
  });
  const { data: expenses = [] } = useQuery({
    queryKey: ['expenses', trip.id],
    queryFn: () => expenseService.getExpensesByTrip(trip.id),
  });
  const { data: savedLinks = [] } = useQuery({
    queryKey: ['savedLinks', trip.id],
    queryFn: () => savedLinkService.getSavedLinks(trip.id),
  });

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
    journalEntries.forEach((j) => {
      const m = j.date?.match(/^(\d{4}-\d{2}-\d{2})/);
      if (m) keys.add(m[1]);
    });
    return Array.from(keys).sort();
  }, [trip.startDate, trip.endDate, activities, transportation, lodging, journalEntries, resolveEntityTz]);

  const todayKey = dayKeyInTimezone(new Date().toISOString(), tripTimezone);
  const [selectedDay, setSelectedDay] = useState<string>(() => {
    if (todayKey && days.includes(todayKey)) return todayKey;
    return days[0] ?? todayKey ?? new Date().toISOString().slice(0, 10);
  });

  useEffect(() => {
    if (days.length > 0 && !days.includes(selectedDay)) {
      setSelectedDay(todayKey && days.includes(todayKey) ? todayKey : days[0]);
    }
  }, [days, selectedDay, todayKey]);

  useEffect(() => {
    setAiDraft(null);
  }, [selectedDay, trip.id]);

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
      selectedDay,
      resolveEntityTz,
    ]
  );

  const visibleBlocks = useMemo(() => filterChronicleBlocks(dayBlocks, lens), [dayBlocks, lens]);
  const agendaItems = useMemo(() => chronicleBlocksToAgendaItems(visibleBlocks), [visibleBlocks]);

  const selectedBlock = useMemo(
    () => dayBlocks.find((b) => b.key === selectedKey) ?? visibleBlocks[0] ?? null,
    [dayBlocks, visibleBlocks, selectedKey]
  );

  // Unscheduled items for the Plan Triage Tray
  const unscheduledItems = useMemo(() => {
    const items: Array<{ id: number; key: string; title: string; kind: string; tab: TabId }> = [];
    activities
      .filter((a) => !a.startTime)
      .forEach((a) => items.push({ id: a.id, key: `u-act-${a.id}`, title: a.name, kind: 'Activity', tab: 'activities' }));
    transportation
      .filter((t) => !t.departureTime)
      .forEach((t) =>
        items.push({
          id: t.id,
          key: `u-tr-${t.id}`,
          title: t.fromLocationName && t.toLocationName ? `${t.fromLocationName} → ${t.toLocationName}` : t.type,
          kind: 'Transport',
          tab: 'transportation',
        })
      );
    lodging
      .filter((l) => !l.checkInDate)
      .forEach((l) => items.push({ id: l.id, key: `u-lo-${l.id}`, title: l.name, kind: 'Stay', tab: 'lodging' }));
    return items;
  }, [activities, transportation, lodging]);

  const activeDayIndex = Math.max(0, days.indexOf(selectedDay));
  const daySpend = useMemo(
    () => dayBlocks.reduce((sum, b) => sum + (b.cost ?? 0), 0),
    [dayBlocks]
  );

  const openComposer = (type: ComposerItemType = 'activity') => {
    setComposerType(type);
    setComposerOpen(true);
  };

  const handleSelectBlock = (key: string) => {
    setSelectedKey(key);
    if (rightTab !== 'map') setRightTab('inspector');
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

  const renderContextBody = (tab: ContextTab) => {
    if (tab === 'map') {
      return (
        <div className="space-y-3">
          <div className="h-[340px] lg:h-[420px] rounded-xl overflow-hidden border border-gray-200 dark:border-dusk-700">
            <AgendaMap
              items={agendaItems}
              activeKey={selectedBlock?.key ?? null}
              onSelect={handleSelectBlock}
              className="h-full"
            />
          </div>
          {selectedBlock && (
            <div className="p-3 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 text-xs">
              <div className="font-semibold text-primary-600 dark:text-gold">
                #{selectedBlock.number} · {selectedBlock.title}
              </div>
              <p className="text-slate dark:text-dusk-400 mt-0.5">
                {selectedBlock.point
                  ? 'Click any numbered pin or stream block to sync focus.'
                  : 'No map coordinates linked to this item yet.'}
              </p>
            </div>
          )}
        </div>
      );
    }

    if (tab === 'inspector') {
      if (!selectedBlock) {
        return (
          <div className="p-6 rounded-xl border border-dashed border-gray-300 dark:border-dusk-700 text-center text-xs text-slate dark:text-dusk-400">
            Select any block in the stream to inspect details and edit.
          </div>
        );
      }
      return (
        <div className="p-4 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 space-y-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 text-primary-600 dark:text-gold">
              {TYPE_LABELS[selectedBlock.entityType]}
            </span>
            <button
              type="button"
              onClick={() => onOpenLegacyTab(selectedBlock.legacyTab, selectedBlock.entityId)}
              className="text-xs font-semibold text-primary-600 dark:text-teal-300 hover:underline"
            >
              Edit full details →
            </button>
          </div>
          <div>
            <h3 className="font-display font-bold text-base text-charcoal dark:text-white">
              {selectedBlock.title}
            </h3>
            {selectedBlock.subtitle && (
              <p className="text-xs text-slate dark:text-dusk-400 mt-0.5">{selectedBlock.subtitle}</p>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-gray-100 dark:border-dusk-700">
            <div>
              <dt className="text-slate dark:text-dusk-400">Time</dt>
              <dd className="font-semibold text-charcoal dark:text-white mt-0.5">
                {selectedBlock.time
                  ? formatTimeInTimezone(selectedBlock.time, selectedBlock.timezone)
                  : 'All day'}
              </dd>
            </div>
            <div>
              <dt className="text-slate dark:text-dusk-400">Cost</dt>
              <dd className="font-semibold text-charcoal dark:text-white mt-0.5">
                {selectedBlock.cost != null
                  ? `${selectedBlock.currency ?? budgetData?.currency ?? ''} ${selectedBlock.cost.toLocaleString()}`.trim()
                  : '—'}
              </dd>
            </div>
            {selectedBlock.confirmationNumber && (
              <div className="col-span-2">
                <dt className="text-slate dark:text-dusk-400">Confirmation</dt>
                <dd className="font-mono font-semibold text-charcoal dark:text-white mt-0.5">
                  {selectedBlock.confirmationNumber}
                </dd>
              </div>
            )}
          </dl>
          {selectedBlock.notes && (
            <div className="pt-2 border-t border-gray-100 dark:border-dusk-700">
              <div className="text-xs font-semibold text-slate dark:text-dusk-400 mb-1">Notes</div>
              <p className="text-xs text-charcoal dark:text-warm-gray whitespace-pre-wrap leading-relaxed">
                {selectedBlock.notes}
              </p>
            </div>
          )}
        </div>
      );
    }

    if (tab === 'budget') {
      const totalSpent = budgetData?.spent ?? 0;
      const totalBudget = budgetData?.budget ?? null;
      const currency = budgetData?.currency ?? 'USD';
      const pct = totalBudget && totalBudget > 0 ? Math.min(100, Math.round((totalSpent / totalBudget) * 100)) : 0;

      return (
        <div className="p-4 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 space-y-3 text-xs">
          <div className="flex items-baseline justify-between">
            <span className="font-semibold text-slate dark:text-dusk-400">Day Spend</span>
            <span className="text-base font-bold text-charcoal dark:text-white tabular-nums">
              {currency} {daySpend.toLocaleString()}
            </span>
          </div>
          {totalBudget != null && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-slate dark:text-dusk-400">
                <span>Trip Total</span>
                <span className="tabular-nums font-semibold text-charcoal dark:text-white">
                  {currency} {totalSpent.toLocaleString()} / {totalBudget.toLocaleString()}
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
              + Log Expense
            </button>
            <button
              type="button"
              onClick={() => onOpenLegacyTab('budget')}
              className="font-semibold text-primary-600 dark:text-teal-300 hover:underline"
            >
              Full Budget &amp; Settle-Up →
            </button>
          </div>
        </div>
      );
    }

    // Essentials tab
    return (
      <div className="space-y-3 text-xs">
        <div className="p-4 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 space-y-2.5">
          <div className="font-semibold text-charcoal dark:text-white">Trip Checklists</div>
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
          <div className="font-semibold text-charcoal dark:text-white">Quick Access</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { tab: 'deadlines', label: 'Deadlines' },
                { tab: 'companions', label: `People (${companions.length})` },
                { tab: 'emergency', label: 'Emergency' },
                { tab: 'local-norms', label: 'Local Norms' },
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

  return (
    <div className="space-y-4">
      {/* Chronicle Top Bar: Phase Switcher + Photos + Add */}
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

      {/* Mobile Day Stepper + Surface Switcher */}
      <div className="lg:hidden space-y-2.5">
        {days.length > 0 && (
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

        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { id: 'stream', label: 'Stream' },
              { id: 'map', label: 'Map' },
              { id: 'budget', label: 'Budget' },
              { id: 'essentials', label: 'Essentials' },
            ] as Array<{ id: MobileSurface; label: string }>
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setMobileSurface(s.id)}
              className={`min-h-[40px] rounded-lg border text-xs font-semibold transition-colors ${
                mobileSurface === s.id
                  ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900 border-primary-600 dark:border-gold'
                  : 'bg-white dark:bg-navy-800 text-slate dark:text-dusk-300 border-gray-200 dark:border-dusk-700'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main 3-Pane Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: Outline + Phase Companion (Desktop) */}
        <aside className="hidden lg:block lg:col-span-3 space-y-4 sticky top-24">
          <div className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate dark:text-dusk-400">
                {phase === 'relive' ? 'Story Chapters' : 'Trip Days'}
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
                      onClick={() => setSelectedDay(d)}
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
          {phase === 'plan' && (
            <div className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-primary-600 dark:text-gold">
                  Triage Tray
                </h3>
                <span className="text-xs text-slate dark:text-dusk-400">
                  {unscheduledItems.length + savedLinks.length} waiting
                </span>
              </div>
              {unscheduledItems.length === 0 && savedLinks.length === 0 ? (
                <p className="text-xs text-slate dark:text-dusk-400 py-2">
                  All ideas and saved links are scheduled.
                </p>
              ) : (
                <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                  {unscheduledItems.slice(0, 6).map((item) => (
                    <div
                      key={item.key}
                      className="p-2.5 rounded-xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate dark:text-dusk-400">
                          {item.kind}
                        </div>
                        <div className="text-xs font-semibold text-charcoal dark:text-white truncate">
                          {item.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenLegacyTab(item.tab, item.id)}
                        className="shrink-0 px-2 py-1 rounded-lg text-xs font-semibold bg-primary-600 dark:bg-gold text-white dark:text-navy-900"
                      >
                        Schedule
                      </button>
                    </div>
                  ))}
                  {savedLinks.slice(0, 4).map((link) => (
                    <div
                      key={`sl-${link.id}`}
                      className="p-2.5 rounded-xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate dark:text-dusk-400">
                          Saved Link
                        </div>
                        <div className="text-xs font-semibold text-charcoal dark:text-white truncate">
                          {link.title || link.url}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenLegacyTab('links')}
                        className="shrink-0 text-xs font-semibold text-primary-600 dark:text-teal-300 hover:underline"
                      >
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {phase === 'go' && (
            <div className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-3.5 space-y-2 text-xs">
              <div className="font-semibold uppercase tracking-wider text-primary-600 dark:text-gold">
                Pocket Reference
              </div>
              <div className="flex justify-between">
                <span className="text-slate dark:text-dusk-400">Timezone</span>
                <span className="font-semibold text-charcoal dark:text-white">{tripTimezone}</span>
              </div>
              <div className="pt-2 flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenLegacyTab('emergency')}
                  className="w-full py-2 px-3 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-left font-semibold text-charcoal dark:text-white"
                >
                  Emergency Card →
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLegacyTab('local-norms')}
                  className="w-full py-2 px-3 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-left font-semibold text-charcoal dark:text-white"
                >
                  Local Norms &amp; Tips →
                </button>
              </div>
            </div>
          )}

          {phase === 'relive' && (
            <div className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-3.5 space-y-2.5 text-xs">
              <div className="font-semibold uppercase tracking-wider text-primary-600 dark:text-gold">
                Trip Memories
              </div>
              <div className="text-slate dark:text-dusk-400">
                <strong className="text-charcoal dark:text-white">{totalPhotosCount}</strong> photos ·{' '}
                <strong className="text-charcoal dark:text-white">{journalEntries.length}</strong> journal entries
              </div>
              <button
                type="button"
                onClick={onShare}
                className="btn btn-secondary w-full text-xs py-2"
              >
                Share Trip Story
              </button>
            </div>
          )}
        </aside>

        {/* CENTER PANE: Chronological Stream */}
        <section
          className={`lg:col-span-5 space-y-3.5 min-w-0 ${
            mobileSurface !== 'stream' ? 'hidden lg:block' : ''
          }`}
        >
          {/* Phase Hero */}
          {phase === 'go' && (
            <div className="rounded-2xl border-2 border-primary-500/40 dark:border-gold/40 bg-white dark:bg-navy-800 p-4 space-y-3 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-primary-600 dark:text-gold">
                    Live Companion · {formatDateOnly(selectedDay)}
                  </div>
                  <div className="text-base font-display font-bold text-charcoal dark:text-white mt-0.5">
                    {visibleBlocks[0] ? `Next up: ${visibleBlocks[0].title}` : 'Open schedule today'}
                  </div>
                </div>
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
                  + Quick Note
                </button>
              </div>
            </div>
          )}

          {phase === 'relive' && (
            <div className="rounded-2xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 p-4 space-y-2.5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-primary-600 dark:text-gold">
                  Chapter {activeDayIndex + 1} · {formatDateOnly(selectedDay)}
                </span>
                <button
                  type="button"
                  onClick={handleGenerateAiDraft}
                  disabled={isDraftingAi}
                  className="px-3 py-1.5 rounded-lg border border-primary-500/40 dark:border-gold/40 text-xs font-semibold text-primary-600 dark:text-gold hover:bg-primary-50 dark:hover:bg-gold/10 disabled:opacity-50"
                >
                  {isDraftingAi ? 'Drafting…' : 'AI Draft Day Story'}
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
                  Review your day's timeline, meals, and notes in editorial order—or generate an AI first draft for this day.
                </p>
              )}
            </div>
          )}

          {/* Responsive Lens Filter */}
          <ChronicleLensFilter
            blocks={dayBlocks}
            activeLens={lens}
            onChange={setLens}
          />

          {/* Stream Blocks */}
          {visibleBlocks.length === 0 ? (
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
                {dayBlocks.length === 0 ? '+ Add First Item' : 'Show All Blocks'}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleBlocks.map((block) => {
                const isSelected = selectedBlock?.key === block.key;
                return (
                  <button
                    key={block.key}
                    type="button"
                    onClick={() => handleSelectBlock(block.key)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all ${
                      isSelected
                        ? 'border-primary-500 dark:border-gold bg-white dark:bg-navy-800 shadow-md'
                        : 'border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 hover:border-primary-300 dark:hover:border-dusk-500'
                    }`}
                  >
                    <div className="flex items-start gap-3">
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
                              {block.currency ?? ''} {block.cost.toLocaleString()}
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
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT PANE: Synced Context Panel (Desktop) + Mobile Surface */}
        <aside
          className={`lg:col-span-4 space-y-3 lg:sticky lg:top-24 ${
            mobileSurface === 'stream' ? 'hidden lg:block' : ''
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

          {renderContextBody(mobileSurface === 'stream' ? rightTab : (mobileSurface as ContextTab))}
        </aside>
      </div>

      {/* Unified Add-to-Day Modal */}
      <TripItemComposerModal
        isOpen={composerOpen}
        onClose={() => setComposerOpen(false)}
        tripId={trip.id}
        tripTimezone={tripTimezone}
        dayKey={selectedDay}
        initialType={composerType}
        defaultCurrency={budgetData?.currency ?? 'USD'}
      />
    </div>
  );
}
