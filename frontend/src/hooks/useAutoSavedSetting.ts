import { useCallback, useRef, useState } from 'react';
import toast from 'react-hot-toast';

interface UseAutoSavedSettingOptions<T> {
  /** Sends the value to the server. Throws when it fails. */
  save: (value: T) => Promise<unknown>;
  /** Toast shown after a save. */
  savedMessage: string | ((value: T) => string);
  /** Toast shown after a failed save, once the value is back to the last one saved. */
  errorMessage: string;
}

export interface AutoSavedSetting<T> {
  value: T;
  /** Set the value the server already has, without saving (used after loading). */
  load: (value: T) => void;
  /** Change the value on screen at once and save it. */
  change: (update: (current: T) => T) => void;
  /**
   * Run a request that changes the same setting on the server by itself (rename or delete an entry
   * of a saved list). It waits its turn behind pending saves; `apply` then makes the same change
   * here. Rejects when the request fails, with nothing changed.
   */
  run: (request: () => Promise<unknown>, apply: (current: T) => T) => Promise<void>;
}

/**
 * A setting that saves as soon as it changes, for choices (selects, toggles, tag pickers, ordered
 * lists). Keep a Save button for text people type, such as a name or a password.
 *
 * Requests go one at a time. A save sends the newest value when its turn comes, so quick changes
 * become one request and an older value can never land last. A failed save puts back the last value
 * the server accepted.
 */
export function useAutoSavedSetting<T>(
  initial: T,
  { save, savedMessage, errorMessage }: UseAutoSavedSettingOptions<T>
): AutoSavedSetting<T> {
  const [value, setValue] = useState(initial);
  /** What is on screen, readable by a queued save when its turn comes. */
  const latest = useRef(initial);
  /** The last value the server accepted. */
  const saved = useRef(initial);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const saveQueued = useRef(false);
  const options = useRef({ save, savedMessage, errorMessage });
  options.current = { save, savedMessage, errorMessage };

  const show = useCallback((next: T) => {
    latest.current = next;
    setValue(next);
  }, []);

  const load = useCallback(
    (next: T) => {
      saved.current = next;
      show(next);
    },
    [show]
  );

  const change = useCallback(
    (update: (current: T) => T) => {
      show(update(latest.current));
      if (saveQueued.current) return;
      saveQueued.current = true;
      queue.current = queue.current.then(async () => {
        saveQueued.current = false;
        const sending = latest.current;
        if (sending === saved.current) return;
        const { savedMessage: message, errorMessage: failed } = options.current;
        // One toast per setting: a run of quick changes updates it instead of stacking more.
        const id = `autosave-${failed}`;
        try {
          await options.current.save(sending);
          saved.current = sending;
          toast.success(typeof message === 'function' ? message(sending) : message, { id });
        } catch {
          // A newer change is waiting and carries this one with it; let it decide.
          if (saveQueued.current) return;
          show(saved.current);
          toast.error(failed, { id });
        }
      });
    },
    [show]
  );

  const run = useCallback(
    (request: () => Promise<unknown>, apply: (current: T) => T) => {
      const result = queue.current.then(async () => {
        await request();
        const unchanged = latest.current === saved.current;
        saved.current = apply(saved.current);
        show(unchanged ? saved.current : apply(latest.current));
      });
      queue.current = result.catch(() => undefined);
      return result;
    },
    [show]
  );

  return { value, load, change, run };
}
