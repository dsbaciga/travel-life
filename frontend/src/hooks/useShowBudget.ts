import { useAuthStore } from '../store/authStore';

/**
 * Whether the signed-in user wants to see money: the budget, expenses and the cost of anything
 * (Settings, Account). Check it wherever an amount is shown or asked for. Read from the session
 * payload, so there is no fetch. Shown unless the user turned it off.
 */
export function useShowBudget(): boolean {
  return useAuthStore((state) => state.user?.showBudget ?? true);
}
