import { lazy, Suspense } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Trip } from '../../../types/trip';
import ErrorBoundary from '../../ErrorBoundary';
import LoadingSpinner from '../../LoadingSpinner';

const BudgetManager = lazy(() => import('../../BudgetManager'));

interface ChronicleBudgetViewProps {
  trip: Trip;
}

/** The Chronicle's Budget view: the full budget, expenses and settle-up, in place of the day stream. */
export default function ChronicleBudgetView({ trip }: ChronicleBudgetViewProps) {
  const queryClient = useQueryClient();

  return (
    <div className="panel min-w-0">
      <ErrorBoundary>
        <Suspense fallback={<LoadingSpinner label="Loading budget…" className="py-12" />}>
          <BudgetManager
            tripId={trip.id}
            budget={trip.budget ?? null}
            budgetCurrency={trip.budgetCurrency ?? null}
            defaultCurrency={trip.defaultCurrency ?? null}
            onUpdate={() => {
              queryClient.invalidateQueries({ queryKey: ['trip', trip.id] });
              queryClient.invalidateQueries({ queryKey: ['budget-summary', trip.id] });
            }}
          />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
