import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import Icon from '../ui/Icon';
import { useUser } from '../../store/authStore';
import pdfImportService from '../../services/pdfImport.service';
import savedLinkService from '../../services/savedLink.service';
import userService from '../../services/user.service';
import {
  buildGettingStartedSteps,
  gettingStartedDismissKey,
  isEstablishedUser,
} from '../../utils/gettingStarted';
import type { Trip } from '../../types/trip';

interface GettingStartedCardProps {
  /** The user's trips once loaded; null while they are still loading. */
  trips: Trip[] | null;
}

function readDismissed(userId: number | undefined): boolean {
  if (userId === undefined) return true;
  try {
    return localStorage.getItem(gettingStartedDismissKey(userId)) === '1';
  } catch {
    return false;
  }
}

/**
 * First-run checklist on Home. Ticks come from real data (trips, items, imports, saved links),
 * so it tracks what the user actually did. It hides itself once everything is done, when the
 * user dismisses it (remembered per user in this browser), and always for an established user.
 */
export default function GettingStartedCard({ trips }: GettingStartedCardProps) {
  const user = useUser();
  const userId = user?.id;
  const [dismissed, setDismissed] = useState(() => readDismissed(userId));

  const eligible = trips !== null && !dismissed && userId !== undefined && !isEstablishedUser(trips);

  // Only fetched for someone who can still see the card.
  const { data: imports } = useQuery({
    queryKey: ['getting-started', 'imports'],
    queryFn: () => pdfImportService.getPdfImports(),
    enabled: eligible,
  });
  const { data: links } = useQuery({
    queryKey: ['getting-started', 'links'],
    queryFn: () => savedLinkService.getSavedLinks(),
    enabled: eligible,
  });
  const { data: ingest } = useQuery({
    queryKey: ['getting-started', 'ingest'],
    queryFn: () => userService.getLinkIngestSettings(),
    enabled: eligible,
  });

  // Wait for the counts so a tick never flashes in after the card appears.
  if (!eligible || !imports || !links) return null;

  const steps = buildGettingStartedSteps({
    trips,
    importCount: imports.length,
    linkCount: links.length,
    hasHomeTimezone: Boolean(user?.timezone),
    ingestMailbox: ingest?.ingestEnabled ? ingest.ingestMailbox : null,
  });
  const doneCount = steps.filter((step) => step.done).length;
  if (doneCount === steps.length) return null;

  const handleDismiss = () => {
    try {
      if (userId !== undefined) localStorage.setItem(gettingStartedDismissKey(userId), '1');
    } catch {
      // Private mode: it just comes back next visit.
    }
    setDismissed(true);
  };

  return (
    <section className="card" aria-labelledby="getting-started-heading">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow text-primary-700 dark:text-gold">Get started</p>
          <h2
            id="getting-started-heading"
            className="mt-0.5 text-lg font-display font-bold text-charcoal dark:text-white"
          >
            Set up your first trip
          </h2>
          <p className="text-sm text-slate dark:text-dusk-300 tabular-nums">
            {doneCount} of {steps.length} done
          </p>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="flex-none inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mt-2 -mr-2 text-sm font-medium text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white"
          aria-label="Dismiss the getting started checklist"
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      <ol className="mt-3 space-y-2">
        {steps.map((step) => (
          <li key={step.key}>
            <Link
              to={step.to}
              className="group flex items-start gap-3 rounded-xl border border-primary-500/15 dark:border-navy-700 px-3 py-2.5 min-h-[44px] hover:border-primary-400 dark:hover:border-gold/40 transition-colors"
            >
              <span
                aria-hidden="true"
                className={`mt-0.5 flex-none w-6 h-6 rounded-full flex items-center justify-center ${
                  step.done
                    ? 'bg-primary-100 dark:bg-gold/15 text-primary-700 dark:text-gold'
                    : 'border border-dashed border-slate/50 dark:border-dusk-500'
                }`}
              >
                {step.done && <Icon name="check" size={14} />}
              </span>
              <span className="min-w-0">
                <span
                  className={`block text-sm font-medium ${
                    step.done
                      ? 'text-slate dark:text-dusk-400 line-through'
                      : 'text-charcoal dark:text-white group-hover:underline'
                  }`}
                >
                  {step.label}
                  <span className="sr-only">{step.done ? ' (done)' : ' (to do)'}</span>
                </span>
                {!step.done && (
                  <span className="block text-sm text-slate dark:text-dusk-300 break-words">
                    {step.detail}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
