import activityService from '../services/activity.service';
import transportationService from '../services/transportation.service';
import customItemService from '../services/customItem.service';
import { foodLogService } from '../services/foodLog.service';
import journalEntryService from '../services/journalEntry.service';
import { expenseService } from '../services/expense.service';
import type { SchedulePlan } from '../utils/chronicleSchedule';

/** Saves a plan from `planScheduleOnDay` with the service for its type. Callers refresh the trip's items after. */
export async function applySchedulePlan(tripId: number, plan: SchedulePlan): Promise<void> {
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
