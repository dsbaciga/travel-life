import { useEffect, useState, type ComponentType } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import tripService from '../../services/trip.service';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { getApiErrorMessage } from '../../lib/errors';
import { TripStatus } from '../../types/trip';
import Modal from '../Modal';
import SkeletonLoader from '../SkeletonLoader';
import Notice from '../ui/Notice';
import { useWrapUpPlan } from '../../hooks/useWrapUpPlan';
import { useUser } from '../../store/authStore';
import {
  firstOpenStepIndex,
  readWrapUpState,
  updateWrapUpState,
  type WrapUpState,
  type WrapUpStepId,
} from '../../utils/tripWrapUp';
import type { Trip } from '../../types/trip';
import {
  AlbumsStep,
  ChecklistsStep,
  FinishStep,
  PhotosStep,
  RatingsStep,
  SettleStep,
  type WrapUpStepProps,
} from './WrapUpSteps';

const STEP_COMPONENTS: Record<WrapUpStepId, ComponentType<WrapUpStepProps>> = {
  photos: PhotosStep,
  albums: AlbumsStep,
  ratings: RatingsStep,
  settle: SettleStep,
  checklists: ChecklistsStep,
  finish: FinishStep,
};

const STEP_TITLES: Record<WrapUpStepId, string> = {
  photos: 'Link photos',
  albums: 'Albums',
  ratings: 'Rate places',
  settle: 'Settle up',
  checklists: 'Checklists',
  finish: 'Finish',
};

interface TripWrapUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  trip: Trip;
}

/**
 * "Wrap up this trip": a short guided flow of the end-of-trip tidy-ups. Each step shows only when it
 * has something to do and can be skipped. What a step applies is saved at once, so closing half-way
 * keeps it; steps already applied or skipped are remembered (per user and trip, on this device) and
 * the flow reopens after them. Mount it only while open so the plan is worked out fresh each time.
 */
export default function TripWrapUpModal({ isOpen, onClose, trip: tripProp }: TripWrapUpModalProps) {
  const user = useUser();
  const queryClient = useQueryClient();
  const { isSubmitting: isCompleting, run } = useSubmitLock();
  // The status the steps see; changes only when the user presses "Mark as Completed".
  const [status, setStatus] = useState(tripProp.status);
  const trip = status === tripProp.status ? tripProp : { ...tripProp, status };
  const markCompleted = () =>
    run(async () => {
      try {
        await tripService.updateTrip(trip.id, { status: TripStatus.COMPLETED });
        setStatus(TripStatus.COMPLETED);
        void queryClient.invalidateQueries({ queryKey: ['trip', trip.id] });
        void queryClient.invalidateQueries({ queryKey: ['trips'] });
        toast.success('Trip marked as Completed');
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't update the trip. Try again."));
      }
    });
  const userId = user?.id ?? 0;
  const { steps, isLoading } = useWrapUpPlan(trip.id, isOpen);
  const [progress, setProgress] = useState<WrapUpState>(() => readWrapUpState(userId, trip.id));
  const [index, setIndex] = useState<number | null>(null);

  useEffect(() => {
    if (steps && index === null) setIndex(firstOpenStepIndex(steps, progress));
  }, [steps, index, progress]);

  const mark = (id: WrapUpStepId, value: 'done' | 'skipped') =>
    setProgress(
      updateWrapUpState(userId, trip.id, (state) => ({
        ...state,
        // Applying beats skipping, so a skipped step that is later applied counts as done.
        steps: { ...state.steps, [id]: state.steps[id] === 'done' ? 'done' : value },
      }))
    );

  const finish = () => {
    setProgress(updateWrapUpState(userId, trip.id, (state) => ({ ...state, completedAt: Date.now() })));
    onClose();
  };

  const ready = steps !== null && index !== null;
  const stepId = ready ? steps[Math.min(index, steps.length - 1)] : null;
  const Step = stepId ? STEP_COMPONENTS[stepId] : null;
  const isLast = ready && index >= steps.length - 1;
  const isDone = stepId ? progress.steps[stepId] === 'done' : false;

  const go = (delta: number) => setIndex((i) => (i === null || !steps ? i : Math.max(0, Math.min(steps.length - 1, i + delta))));

  const footer = ready && stepId ? (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
      <button type="button" className="btn btn-secondary" onClick={() => go(-1)} disabled={index === 0}>
        Back
      </button>
      {isLast ? (
        <button type="button" className="btn btn-primary" onClick={finish}>
          Done
        </button>
      ) : isDone ? (
        <button type="button" className="btn btn-primary" onClick={() => go(1)}>
          Next
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            mark(stepId, 'skipped');
            go(1);
          }}
        >
          Skip this step
        </button>
      )}
    </div>
  ) : undefined;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Wrap up this trip" icon="check" maxWidth="2xl" footer={footer}>
      {isLoading || !Step || !stepId || !steps ? (
        <SkeletonLoader variant="list" count={3} />
      ) : (
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold text-slate dark:text-dusk-400" aria-live="polite">
              Step {index! + 1} of {steps.length} · {STEP_TITLES[stepId]}
            </p>
            <div
              role="progressbar"
              aria-label="Wrap-up progress"
              aria-valuemin={1}
              aria-valuemax={steps.length}
              aria-valuenow={index! + 1}
              className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dusk-700"
            >
              <div
                className="h-full rounded-full bg-primary-600 dark:bg-gold"
                style={{ width: `${((index! + 1) / steps.length) * 100}%` }}
              />
            </div>
          </div>
          {steps.length === 1 && (
            <Notice tone="success">Nothing left to tidy up: no photos, places, payments or checklists need attention.</Notice>
          )}
          <Step
            trip={trip}
            isDone={isDone}
            onDone={() => mark(stepId, 'done')}
            onMarkCompleted={() => void markCompleted()}
            isCompleting={isCompleting}
          />
          <p className="text-xs text-slate dark:text-dusk-400">
            Whatever you apply is saved straight away. Close this any time and it stays; you can come back
            to finish the rest.
          </p>
        </div>
      )}
    </Modal>
  );
}
