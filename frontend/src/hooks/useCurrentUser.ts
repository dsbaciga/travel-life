import { useCallback, useContext } from 'react';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import userService from '../services/user.service';
import { queryKeys } from '../lib/queryKeys';

interface UseCurrentUserOptions {
  enabled?: boolean;
}

/**
 * Shared TanStack Query hook for the signed-in user's profile/preferences
 * (`userService.getMe()`). Deduplicates concurrent `/users/me` requests across
 * pages and keeps the profile persisted in the offline cache under `['user', 'me']`.
 */
export function useCurrentUser(options?: UseCurrentUserOptions) {
  return useQuery({
    queryKey: queryKeys.user.me(),
    queryFn: () => userService.getMe(),
    enabled: options?.enabled ?? true,
  });
}

/**
 * Returns a callback that invalidates the cached `['user', 'me']` query after
 * profile or preference updates. Safely no-ops if rendered outside a
 * QueryClientProvider (e.g., isolated unit tests).
 */
export function useInvalidateCurrentUser() {
  const queryClient = useContext(QueryClientContext);
  return useCallback(() => {
    void queryClient?.invalidateQueries({ queryKey: queryKeys.user.me() });
  }, [queryClient]);
}

export default useCurrentUser;
