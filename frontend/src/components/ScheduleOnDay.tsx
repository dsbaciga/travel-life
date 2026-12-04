import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import tripService from '../services/trip.service';
import activityService from '../services/activity.service';
import transportationService from '../services/transportation.service';
import customItemService from '../services/customItem.service';
import foodLogService from '../services/foodLog.service';
import journalEntryService from '../services/journalEntry.service';
import expenseService from '../services/expense.service';
import { invalidateTripItems } from '../lib/invalidateTripItems';
import { getApiErrorMessage } from '../lib/errors';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { planScheduleOnDay, type SchedulePlan } from '../utils/chronicleSchedule';
import { unscheduledTitle, type ChronicleBlock } from '../utils/dayChronicle';
import { tripDayKeys } from '../utils/dayAgenda';
import { createTripDayResolver, tripDayShortLabel } from '../utils/tripDayNumber';
import { formatDateOnly } from '../utils/timezone';

async function applyPlan(tripId: number, plan: SchedulePlan): Promise<void> {
  switch (plan.kind) {
    case 'activity':
      await activityService.updateActivity(plan.id, plan.data);
      break;
    case 'custom':
      await customItemService.updateCustomItem(plan.id, plan.data);
      break;
    case 'transportation':
      await transportationService.updateTransportation(plan.id, plan.data);
      break;
    case 'food':
      await foodLogService.updateEntry(tripId, plan.id, plan.data);
      break;
    case 'journal':
      await journalEntryService.updateJournalEntry(plan.id, plan.data);
      break;
    case 'expense':
      await expenseService.updateExpense(tripId, plan.id, plan.data);
      break;
  }
}

interface ScheduleOnDayProps {
  tripId: number;
  /** An item with no day yet, from `buildUnscheduledChronicle`. */
  block: ChronicleBlock;
  /** Called after the item is saved on its day, so a list that loads its own data can reload. */
  onScheduled?: () => void;
}

/**
 * Puts an item with no day yet on one of the trip's days, the same way the Chronicle's Triage tray
 * does: activities and custom items go on as all-day, transport starts at 12:00 AM (set its real
 * time next), and meals, journal entries and expenses take the day itself.
 */
export default function ScheduleOnDay({ tripId, block, onScheduled }: ScheduleOnDayProps) {
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitLock();
  const [day, setDay] = useState('');

  const { data: trip } = useQuery({
    queryKey: ['trip', tripId],
    queryFn: () => tripService.getTripById(tripId),
  });

  const days = useMemo(() => tripDayKeys(trip?.startDate, trip?.endDate), [trip?.startDate, trip?.endDate]);
  const dayInfo = useMemo(
    () => createTripDayResolver(trip?.startDate, trip?.endDate, days),
    [trip?.startDate, trip?.endDate, days]
  );

  // A trip with no dates has no days to put an item on.
  if (days.length === 0) return null;

  const title = unscheduledTitle(block);

  const schedule = () =>
    run(async () => {
      const plan = day ? planScheduleOnDay(block, day) : null;
      if (!plan) return;
      const label = tripDayShortLabel(dayInfo(day));
      try {
        await applyPlan(tripId, plan);
        await invalidateTripItems(queryClient, tripId);
        setDay('');
        onScheduled?.();
        toast.success(
          plan.needsTime
            ? `Put “${title}” on ${label}. Set its time next.`
            : `Put “${title}” on ${label}`
        );
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't put that on a day. Try again."));
      }
    });

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor={`schedule-day-${block.key}`}>
        Day for {title}
      </label>
      <select
        id={`schedule-day-${block.key}`}
        value={day}
        onChange={(e) => setDay(e.target.value)}
        className="input !w-auto min-h-[44px] text-sm"
      >
        <option value="">Choose a day</option>
        {days.map((key) => (
          <option key={key} value={key}>
            {tripDayShortLabel(dayInfo(key))} · {formatDateOnly(key, { weekday: 'short', month: 'short', day: 'numeric' })}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={schedule}
        disabled={!day || isSubmitting}
        aria-label={`Put ${title} on the chosen day`}
        className="btn btn-secondary min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isSubmitting ? 'Saving…' : 'Put on day'}
      </button>
    </div>
  );
}
