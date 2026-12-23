import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { Trip } from '../../../types/trip';
import type { Location } from '../../../types/location';
import type { Checklist } from '../../../types/checklist';
import { emergencyCardQueryKey } from '../../../hooks/useEmergencyCard';
import { ESSENTIALS_SECTIONS, type EssentialsSection } from '../../../utils/chronicleUrlState';
import ErrorBoundary from '../../ErrorBoundary';
import LoadingSpinner from '../../LoadingSpinner';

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

/** The id of a section's heading: the element a jump link focuses. */
const essentialsHeadingId = (section: EssentialsSection) => `essentials-heading-${section}`;

interface ChronicleEssentialsViewProps {
  trip: Trip;
  locations: Location[];
  checklists: Checklist[];
  onToggleChecklistItem: (checklistId: number, itemId: number, completed: boolean) => Promise<void>;
  /** The section the URL names, if any. */
  section: EssentialsSection | null;
  /** Called when a jump link is used, so the URL follows. */
  onSectionChange: (section: EssentialsSection) => void;
}

function EssentialsPanel({
  section,
  headingVisible = false,
  children,
}: {
  section: EssentialsSection;
  /** The managers carry their own title, so the heading stays hidden (it still takes focus) unless asked. */
  headingVisible?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={`essentials-${section}`}
      aria-labelledby={essentialsHeadingId(section)}
      className="panel min-w-0 scroll-mt-[calc(6rem+var(--trip-floating-header-h,0px))]"
    >
      <h2
        id={essentialsHeadingId(section)}
        tabIndex={-1}
        className={
          headingVisible
            ? 'mb-3 font-display text-xl font-semibold text-charcoal focus:outline-none dark:text-white'
            : // Never shown on focus: hiding it again moved the page mid-press, so the first press missed.
              'sr-only'
        }
      >
        {SECTION_LABELS[section]}
      </h2>
      <ErrorBoundary>
        <Suspense fallback={<LoadingSpinner label={`Loading ${SECTION_LABELS[section].toLowerCase()}…`} className="py-8" />}>
          {children}
        </Suspense>
      </ErrorBoundary>
    </section>
  );
}

/**
 * The Chronicle's Essentials view: checklists, deadlines, links, companions, the emergency card and
 * local norms on one page, with a jump list at the top. The `section` URL param scrolls to a section
 * and moves focus to its heading.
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
  // Bumped by every jump link, so using the link for the section already in the URL still scrolls.
  const [jumpCount, setJumpCount] = useState(0);

  useEffect(() => {
    if (!section) return;
    const heading = document.getElementById(essentialsHeadingId(section));
    if (!heading) return;
    const reduceMotion =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The section, not its heading: the section has the scroll margin that clears the bars on top.
    const target = heading.closest('section') ?? heading;
    const scroll = () => target.scrollIntoView?.({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
    scroll();
    heading.focus({ preventScroll: true });
    // The sections above this one fill in as they load and move it; settle once more.
    const timer = window.setTimeout(scroll, 400);
    return () => window.clearTimeout(timer);
  }, [section, jumpCount]);

  const jump = (target: EssentialsSection) => {
    setJumpCount((n) => n + 1);
    onSectionChange(target);
  };

  return (
    <div className="min-w-0 space-y-4">
      <nav aria-label="Essentials sections" className="panel-tight flex flex-wrap items-center gap-1.5">
        <span className="eyebrow mr-1 text-slate dark:text-dusk-400">Jump to</span>
        {ESSENTIALS_SECTIONS.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => jump(id)}
            aria-current={section === id ? 'true' : undefined}
            className={`btn-ghost-sm ${
              section === id
                ? '!border-primary-500/50 !bg-primary-50 !text-primary-700 dark:!border-gold/40 dark:!bg-gold/15 dark:!text-gold'
                : ''
            }`}
          >
            {SECTION_LABELS[id]}
          </button>
        ))}
      </nav>

      <EssentialsPanel section="checklists" headingVisible>
        <div className="space-y-4 text-sm">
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
          <div className="border-t border-gray-100 pt-3 dark:border-dusk-700">
            <Link to="/checklists" className="btn-link-sm">
              Manage checklists
            </Link>
          </div>
        </div>
      </EssentialsPanel>

      <EssentialsPanel section="deadlines">
        <DeadlinesManager
          tripId={trip.id}
          tripTimezone={trip.timezone}
          onUpdate={() => {
            queryClient.invalidateQueries({ queryKey: ['trip', trip.id] });
            queryClient.invalidateQueries({ queryKey: ['deadlines', 'trip', trip.id] });
          }}
        />
      </EssentialsPanel>

      <EssentialsPanel section="links">
        <SavedLinksManager
          tripId={trip.id}
          onUpdate={() => {
            queryClient.invalidateQueries({ queryKey: ['savedLinks', trip.id] });
          }}
        />
      </EssentialsPanel>

      <EssentialsPanel section="companions">
        <CompanionManager
          tripId={trip.id}
          onUpdate={() => queryClient.invalidateQueries({ queryKey: ['companions', trip.id] })}
        />
      </EssentialsPanel>

      <EssentialsPanel section="emergency">
        <EmergencyCard
          tripId={trip.id}
          onUpdate={() => queryClient.invalidateQueries({ queryKey: emergencyCardQueryKey(trip.id) })}
        />
      </EssentialsPanel>

      <EssentialsPanel section="local-norms">
        <LocalNormsCard tripId={trip.id} locations={locations} countryCode={trip.countryCode} />
      </EssentialsPanel>
    </div>
  );
}
