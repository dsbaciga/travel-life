import { useEffect, useRef, type ReactNode } from 'react';
import type { Checklist } from '../../types/checklist';
import type { Companion } from '../../types/companion';
import type { SavedLink } from '../../types/savedLink';
import type { ChronicleBlock, ChronicleLens } from '../../utils/dayChronicle';
import type { EssentialsSection } from '../../utils/chronicleUrlState';
import formatCurrency from '../../utils/formatCurrency';
import Icon from '../ui/Icon';
import SegmentedControl from '../ui/SegmentedControl';
import { segmentedPanelId, segmentedTabId } from '../ui/segmentedIds';
import {
  CONTEXT_TABS,
  MAP_SCOPES,
  QUICK_LENS_LINKS,
  SIDE_COLUMN_MAX_HEIGHT,
  SIDE_COLUMN_SCROLL,
  type BrowseView,
  type ContextTab,
  type MapScope,
  type MobileSurface,
} from './chronicleStreamUtils';

interface BudgetSummarySlice {
  budget: number | null;
  spent: number;
  currency: string;
}

interface ChronicleContextPanelProps {
  isDesktop: boolean;
  showBudget: boolean;
  mobileSurface: MobileSurface;
  activeContextTab: ContextTab;
  onSelectContextTab: (tab: ContextTab) => void;
  mapScope: MapScope;
  onChangeMapScope: (scope: MapScope) => void;
  replayOpen: boolean;
  replayKeyframesCount: number;
  onToggleReplay: () => void;
  onOpenRoutePlanner: () => void;
  onOpenMapFullscreen: () => void;
  activeMap: ReactNode;
  recordedRouteControls: ReactNode;
  selectedDay: string;
  selectedBlock: ChronicleBlock | null;
  onInspectFromMap: (block: ChronicleBlock) => void;
  inspectorContent: ReactNode;
  budgetData?: BudgetSummarySlice | null;
  displayCurrency: string;
  daySpendLabel: string;
  onLogExpense: () => void;
  onChangeBrowse: (view: BrowseView, section?: EssentialsSection | null) => void;
  checklists: Checklist[];
  onToggleChecklistItem: (checklistId: number, itemId: number, completed: boolean) => Promise<void>;
  savedLinks: SavedLink[];
  companions: Companion[];
  onShowLens: (lens: ChronicleLens) => void;
}

export function ChronicleContextPanel({
  isDesktop,
  showBudget,
  mobileSurface,
  activeContextTab,
  onSelectContextTab,
  mapScope,
  onChangeMapScope,
  replayOpen,
  replayKeyframesCount,
  onToggleReplay,
  onOpenRoutePlanner,
  onOpenMapFullscreen,
  activeMap,
  recordedRouteControls,
  selectedDay,
  selectedBlock,
  onInspectFromMap,
  inspectorContent,
  budgetData,
  displayCurrency,
  daySpendLabel,
  onLogExpense,
  onChangeBrowse,
  checklists,
  onToggleChecklistItem,
  savedLinks,
  companions,
  onShowLens,
}: ChronicleContextPanelProps) {
  // The panel scrolls by itself, so another tab, item or day would otherwise open part-way down.
  const bodyRef = useRef<HTMLDivElement>(null);
  const shownItemKey = selectedBlock?.key;
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [activeContextTab, shownItemKey, selectedDay]);

  const renderContextBody = (tab: ContextTab) => {
    if (tab === 'map') {
      return (
        <div className="space-y-3">
          {/* Map scope + Route planner + Expand */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl
              ariaLabel="Map shows"
              size="sm"
              value={mapScope}
              onChange={onChangeMapScope}
              options={MAP_SCOPES}
            />
            <div className="flex flex-wrap items-center gap-2">
              {mapScope === 'trip' && replayKeyframesCount >= 2 && (
                <button
                  type="button"
                  onClick={onToggleReplay}
                  aria-pressed={replayOpen}
                  className="btn-ghost-sm"
                  title={replayOpen ? 'Return to static map' : 'Play animated route replay'}
                >
                  <Icon name={replayOpen ? 'map' : 'play'} size={16} />
                  {replayOpen ? 'Static map' : 'Replay'}
                </button>
              )}
              <button type="button" onClick={onOpenRoutePlanner} className="btn-ghost-sm">
                <Icon name="route" size={16} />
                Route planner
              </button>
              <button
                type="button"
                onClick={onOpenMapFullscreen}
                className="btn-ghost-sm"
                title="Expand map"
              >
                <Icon name="fitAll" size={16} />
                Expand
              </button>
            </div>
          </div>

          <div className="h-[340px] overflow-hidden rounded-2xl border border-gray-200 dark:border-dusk-700 lg:h-[400px]">
            {activeMap}
          </div>

          {recordedRouteControls}

          {mapScope === 'day' && selectedBlock && (
            <div className="panel-tight flex items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                <div className="truncate font-display text-base font-semibold text-charcoal dark:text-white">
                  {selectedBlock.point || selectedBlock.endPoint ? `${selectedBlock.number}. ` : ''}
                  {selectedBlock.title}
                </div>
                <p className="mt-0.5 text-slate dark:text-dusk-400">
                  {selectedBlock.point || selectedBlock.endPoint
                    ? `Shown on the map as pin ${selectedBlock.number}.`
                    : 'No place on the map for this item yet.'}
                </p>
              </div>
              <button type="button" onClick={() => onInspectFromMap(selectedBlock)} className="btn-link-sm shrink-0">
                Show details
                <Icon name="chevronRight" size={16} />
              </button>
            </div>
          )}
        </div>
      );
    }

    if (tab === 'inspector') {
      return inspectorContent;
    }

    if (tab === 'spend') {
      const totalSpent = budgetData?.spent ?? 0;
      const totalBudget = budgetData?.budget ?? null;
      const currency = displayCurrency;
      const pct = totalBudget && totalBudget > 0 ? Math.min(100, Math.round((totalSpent / totalBudget) * 100)) : 0;

      return (
        <div className="panel space-y-3 text-sm">
          <div className="flex items-baseline justify-between">
            <span className="font-semibold text-slate dark:text-dusk-400">Day spend</span>
            <span className="text-lg font-semibold tabular-nums text-charcoal dark:text-white">
              {daySpendLabel || formatCurrency(0, currency)}
            </span>
          </div>
          {totalBudget != null && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-slate dark:text-dusk-400">
                <span>Trip total</span>
                <span className="font-semibold tabular-nums text-charcoal dark:text-white">
                  {formatCurrency(totalSpent, currency)} / {formatCurrency(totalBudget, currency)}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Share of the trip budget spent"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                className="h-2 w-full overflow-hidden rounded-full bg-cream dark:bg-navy-900"
              >
                <div className="h-full bg-primary-600 transition-all dark:bg-gold" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-3 dark:border-dusk-700">
            <button type="button" onClick={onLogExpense} className="btn btn-secondary btn-sm">
              <Icon name="add" size={16} />
              Log expense
            </button>
            <button type="button" onClick={() => onChangeBrowse('budget')} className="btn-link-sm">
              Full budget and settle-up
              <Icon name="chevronRight" size={16} />
            </button>
          </div>
        </div>
      );
    }

    // Checklists tab: the first checklists and quick access
    return (
      <div className="space-y-3 text-sm">
        <div className="panel space-y-2.5">
          <div className="eyebrow text-slate dark:text-dusk-400">Trip checklists</div>
          {checklists.length === 0 ? (
            <p className="text-slate dark:text-dusk-400">No checklists on this trip yet.</p>
          ) : (
            checklists.slice(0, 2).map((cl) => (
              <div key={cl.id} className="space-y-1.5">
                <div className="font-semibold text-primary-700 dark:text-gold">{cl.name}</div>
                {(cl.items ?? []).slice(0, 5).map((item) => (
                  <label key={item.id} className="flex cursor-pointer items-center gap-2 py-0.5">
                    <input
                      type="checkbox"
                      checked={item.isChecked}
                      onChange={(e) => onToggleChecklistItem(cl.id, item.id, e.target.checked)}
                      className="focus-ring rounded accent-primary-600 dark:accent-gold"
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

        <div className="panel space-y-2">
          <div className="eyebrow text-slate dark:text-dusk-400">Quick access</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { section: 'deadlines', label: 'Deadlines' },
                { section: 'links', label: `Links (${savedLinks.length})` },
                { section: 'companions', label: `Companions (${companions.length})` },
                { section: 'emergency', label: 'Emergency' },
                { section: 'local-norms', label: 'Local norms' },
              ] as Array<{ section: EssentialsSection; label: string }>
            ).map((link) => (
              <button
                key={link.section}
                type="button"
                onClick={() => onChangeBrowse('essentials', link.section)}
                className="btn-ghost-sm justify-start"
              >
                {link.label}
              </button>
            ))}
            {QUICK_LENS_LINKS.map((link) => (
              <button
                key={link.lens}
                type="button"
                onClick={() => onShowLens(link.lens)}
                className="btn-ghost-sm justify-start"
              >
                {link.label}
              </button>
            ))}
            <button type="button" onClick={() => onChangeBrowse('photos')} className="btn-ghost-sm justify-start">
              Photo timeline
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label={showBudget ? 'Details, map, spend and checklists' : 'Details, map and checklists'}
      className={`space-y-3 lg:sticky lg:top-[calc(6rem+var(--trip-floating-header-h,0px))] lg:col-span-4 lg:flex lg:flex-col ${SIDE_COLUMN_MAX_HEIGHT} ${
        mobileSurface === 'map' ? '' : 'hidden'
      }`}
    >
      <div className="hidden shrink-0 lg:block">
        <SegmentedControl
          variant="tabs"
          idBase="chronicle-context"
          ariaLabel="Side panel"
          size="sm"
          fullWidth
          value={activeContextTab}
          onChange={onSelectContextTab}
          options={CONTEXT_TABS.filter((tab) => showBudget || tab.value !== 'spend')}
        />
      </div>

      <div
        ref={bodyRef}
        data-chronicle-details=""
        className={`lg:min-h-0 ${SIDE_COLUMN_SCROLL}`}
        {...(isDesktop
          ? {
              role: 'tabpanel',
              id: segmentedPanelId('chronicle-context', activeContextTab),
              'aria-labelledby': segmentedTabId('chronicle-context', activeContextTab),
            }
          : {})}
      >
        {renderContextBody(activeContextTab)}
      </div>
    </aside>
  );
}
