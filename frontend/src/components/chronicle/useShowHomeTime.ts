import { useCallback, useState } from 'react';

/** One key per signed-in user, so a shared browser keeps each person's choice. */
export const homeTimeStorageKey = (userId: number | null | undefined) =>
  `chronicle-show-home-time:${userId ?? 'guest'}`;

function readPreference(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    // Storage can be blocked (private mode, locked-down browser): the toggle just starts off.
    return false;
  }
}

/**
 * The Chronicle's "Show home time" choice, remembered per user in localStorage (the Timeline's
 * view mode is kept the same way). Off until the person turns it on.
 */
export function useShowHomeTime(userId: number | null | undefined): [boolean, (next: boolean) => void] {
  const key = homeTimeStorageKey(userId);
  const [stored, setStored] = useState(() => ({ key, value: readPreference(key) }));
  // The signed-in user changed under a mounted view: read that user's choice.
  const value = stored.key === key ? stored.value : readPreference(key);

  const set = useCallback(
    (next: boolean) => {
      setStored({ key, value: next });
      try {
        localStorage.setItem(key, next ? '1' : '0');
      } catch {
        // Not saved, but the toggle still works for this visit.
      }
    },
    [key]
  );

  return [value, set];
}

export default useShowHomeTime;
