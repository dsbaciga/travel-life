/**
 * The Chronicle's day map, loaded on demand. A failure stays inside the map's box, and the page is
 * never reloaded for it, because that would lose unsaved edits.
 */

import { Suspense, useState, type ComponentProps } from 'react';
import ErrorBoundary from '../ErrorBoundary';
import LoadingSpinner from '../LoadingSpinner';
import { lazyWithRetry } from '../../lib/lazyWithRetry';
import { debugLogger } from '../../utils/debugLogger';
import type AgendaMapComponent from '../agenda/AgendaMap';

// React.lazy keeps a failed load for good, so trying again takes a new one.
const createAgendaMap = () =>
  lazyWithRetry('AgendaMap', () => import('../agenda/AgendaMap'), { reload: false });
let SharedAgendaMap = createAgendaMap();

type DayMapProps = ComponentProps<typeof AgendaMapComponent> & {
  /** Height of the loading and failure states. */
  heightClass: string;
};

export default function DayMap({ heightClass, ...mapProps }: DayMapProps) {
  const [AgendaMap, setAgendaMap] = useState(() => SharedAgendaMap);
  const [attempt, setAttempt] = useState(0);

  const retry = () => {
    // The panel and the expanded map share one; only the first to retry replaces it.
    if (AgendaMap === SharedAgendaMap) SharedAgendaMap = createAgendaMap();
    setAgendaMap(() => SharedAgendaMap);
    setAttempt((n) => n + 1);
  };

  return (
    <ErrorBoundary
      key={attempt}
      onError={(error, errorInfo) => {
        debugLogger.error('Day map failed', error, {
          component: 'DayMap',
          operation: 'ErrorBoundary',
          data: { componentStack: errorInfo.componentStack },
        });
      }}
      fallback={
        <div
          role="alert"
          className={`flex ${heightClass} flex-col items-center justify-center gap-3 p-4 text-center text-sm text-slate dark:text-dusk-300`}
        >
          <p>
            Couldn&apos;t load the day map. Try again. If it still doesn&apos;t load, save your
            changes, then reload the page.
          </p>
          <button type="button" onClick={retry} className="btn-ghost-sm">
            Try again
          </button>
        </div>
      }
    >
      <Suspense fallback={<LoadingSpinner label="Loading the day map…" className={heightClass} />}>
        <AgendaMap {...mapProps} />
      </Suspense>
    </ErrorBoundary>
  );
}
