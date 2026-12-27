import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { Trip } from '../../../types/trip';
import type { Location } from '../../../types/location';
import type { Checklist } from '../../../types/checklist';
import { emergencyCardQueryKey } from '../../../hooks/useEmergencyCard';
import { ESSENTIALS_SECTIONS, type EssentialsSection } from '../../../utils/chronicleUrlState';
import ErrorBoundary from '../../ErrorBoundary';
import LoadingSpinner from '../../LoadingSpinner';
import SegmentedControl, { type SegmentedOption } from '../../ui/SegmentedControl';
import { segmentedPanelId, segmentedTabId } from '../../ui/segmentedIds';

const DeadlinesManager = lazy(() => import('../../DeadlinesManager'));
const SavedLinksManager = lazy(() => import('../../SavedLinksManager'));
const CompanionManager = lazy(() => import('../../CompanionManager'));
const EmergencyCard = lazy(() => import('../../EmergencyCard'));
const LocalNormsCard = lazy(() => import('../../LocalNormsCard'));

const SECTION_LABELS: Record<EssentialsSection, string> = {
  checklists: 'Checklists',
  deadlines: 'Deadlines',
  links: 'Links',
  companions: 'Companions',
  emergency: 'Emergency',
  'local-norms': 'Local norms',
};

const TAB_ID_BASE = 'trip-essentials';

const SECTION_OPTIONS: Array<SegmentedOption<EssentialsSection>> = ESSENTIALS_SECTIONS.map((value) => ({
  value,
  label: SECTION_LABELS[value],
}));

interface ChronicleEssentialsViewProps {
  trip: Trip;
  locations: Location[];
  checklists: Checklist[];
  onToggleChecklistItem: (checklistId: number, itemId: number, completed: boolean) => Promise<void>;
  /** The section the URL names, if any; Checklists otherwise. */
  section: EssentialsSection | null;
  /** Called when a tab is chosen, so the URL follows. */
  onSectionChange: (section: EssentialsSection) => void;
}

function EssentialsPanel({
  section,
  active,
  opened,
  children,
}: {
  section: EssentialsSection;
  active: boolean;
  /** Opened at least once: it stays mounted while hidden, so a half-filled form survives a tab change. */
  opened: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={segmentedPanelId(TAB_ID_BASE, section)}
      role="tabpanel"
      aria-labelledby={segmentedTabId(TAB_ID_BASE, section)}
      tabIndex={-1}
      hidden={!active}
      className="panel min-w-0 scroll-mt-36 focus:!outline-none sm:p-5"
    >
      {opened && (
        <ErrorBoundary>
          <Suspense fallback={<LoadingSpinner label={`Loading ${SECTION_LABELS[section].toLowerCase()}…`} className="py-8" />}>
            {children}
          </Suspense>
        </ErrorBoundary>
      )}
    </section>
  );
}

/**
 * The Chronicle's Essentials view: checklists, deadlines, links, companions, the emergency card and
 * local norms, one at a time behind a row of tabs. The `section` URL param names the tab; arriving
 * by a link to a section scrolls to it and moves focus there, while choosing a tab leaves focus on it.
 */
export default function ChronicleEssentialsView({
  trip,
  locations,
  checklists,
  onToggleChecklistItem,
  section,
  onSectionChange,
}: ChronicleEssentialsViewProps) {
  const queryClient = useQueryClient();
  const active = section ?? 'checklists';
  const [opened, setOpened] = useState<ReadonlySet<EssentialsSection>>(() => new Set([active]));
  if (!opened.has(active)) setOpened(new Set([...opened, active]));
  /** The tab just chosen here: the URL change it causes must not pull focus into the panel. */
  const chosen = useRef<EssentialsSection | null>(null);

  useEffect(() => {
    const fromTab = chosen.current === section;
    chosen.current = null;
    if (!section || fromTab) return;
    const panel = document.getElementById(segmentedPanelId(TAB_ID_BASE, section));
    if (!panel) return;
    panel.scrollIntoView?.({ block: 'start' });
    panel.focus({ preventScroll: true });
  }, [section]);

  const choose = (target: EssentialsSection) => {
    if (target === active) return;
    chosen.current = target;
    onSectionChange(target);
  };

  const panel = (id: EssentialsSection) => ({ section: id, active: id === active, opened: opened.has(id) });

  return (
    <div className="min-w-0 space-y-3">
      <SegmentedControl
        variant="tabs"
        fullWidth
        scrollable
        idBase={TAB_ID_BASE}
        ariaLabel="Essentials sections"
        options={SECTION_OPTIONS}
        value={active}
        onChange={choose}
      />

      <EssentialsPanel {...panel('checklists')}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold text-charcoal dark:text-white">Checklists</h2>
          <Link to="/checklists" className="btn-link-sm">
            Manage checklists
          </Link>
        </div>
        <div className="grid gap-x-8 gap-y-5 text-sm md:grid-cols-2">
          {checklists.length === 0 ? (
            <p className="text-slate dark:text-dusk-400">No checklists on this trip yet.</p>
          ) : (
            checklists.map((checklist) => (
              <div key={checklist.id} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-semibold text-primary-700 dark:text-gold">{checklist.name}</h3>
                  {checklist.stats && (
                    <span className="tabular-nums text-slate dark:text-dusk-400">
                      {checklist.stats.checked} of {checklist.stats.total}
                    </span>
                  )}
                </div>
                {(checklist.items ?? []).length === 0 ? (
                  <p className="text-slate dark:text-dusk-400">Nothing on this list yet.</p>
                ) : (
                  (checklist.items ?? []).map((item) => (
                    <label key={item.id} className="flex min-h-[44px] cursor-pointer items-center gap-2 py-0.5 sm:min-h-0">
                      <input
                        type="checkbox"
                        checked={item.isChecked}
                        onChange={(e) => onToggleChecklistItem(checklist.id, item.id, e.target.checked)}
                        className="focus-ring rounded accent-primary-600 dark:accent-gold"
                      />
                      <span
                        className={
                          item.isChecked
                            ? 'text-slate line-through dark:text-dusk-400'
                            : 'text-charcoal dark:text-warm-gray'
                        }
                      >
                        {item.name}
                      </span>
                    </label>
                  ))
                )}
              </div>
            ))
          )}
        </div>
      </EssentialsPanel>

      <EssentialsPanel {...panel('deadlines')}>
        <DeadlinesManager
          tripId={trip.id}
          tripTimezone={trip.timezone}
          onUpdate={() => {
            queryClient.invalidateQueries({ queryKey: ['trip', trip.id] });
            queryClient.invalidateQueries({ queryKey: ['deadlines', 'trip', trip.id] });
          }}
        />
      </EssentialsPanel>

      <EssentialsPanel {...panel('links')}>
        <SavedLinksManager
          tripId={trip.id}
          onUpdate={() => {
            queryClient.invalidateQueries({ queryKey: ['savedLinks', trip.id] });
          }}
        />
      </EssentialsPanel>

      <EssentialsPanel {...panel('companions')}>
        <CompanionManager
          tripId={trip.id}
          onUpdate={() => queryClient.invalidateQueries({ queryKey: ['companions', trip.id] })}
        />
      </EssentialsPanel>

      <EssentialsPanel {...panel('emergency')}>
        <EmergencyCard
          tripId={trip.id}
          onUpdate={() => queryClient.invalidateQueries({ queryKey: emergencyCardQueryKey(trip.id) })}
        />
      </EssentialsPanel>

      <EssentialsPanel {...panel('local-norms')}>
        <LocalNormsCard tripId={trip.id} locations={locations} countryCode={trip.countryCode} />
      </EssentialsPanel>
    </div>
  );
}
