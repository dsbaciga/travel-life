import { useQuery } from '@tanstack/react-query';
import expenseService from '../services/expense.service';
import { queryKeys } from '../lib/queryKeys';

/** The people who can pay for or share an expense: the trip's owner and its companions. */
export function useExpenseParticipants(tripId: number, enabled = true) {
  return useQuery({
    queryKey: queryKeys.tripItems.expenseParticipants(tripId),
    queryFn: () => expenseService.getParticipants(tripId),
    enabled: enabled && Boolean(tripId),
  });
}

/** The participants' keys, as `buildSplitInput` checks a split against. */
export function useParticipantKeys(tripId: number, enabled = true): string[] {
  const { data: participants = [] } = useExpenseParticipants(tripId, enabled);
  return participants.map((p) => p.key);
}
