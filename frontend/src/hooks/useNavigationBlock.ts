import { useEffect, useCallback, useRef, useState } from 'react';

export interface NavigationBlockOptions {
  /**
   * Query parameters the page rewrites on its own (for example the Chronicle's day and item). A
   * navigation that only changes these on the same path is not treated as leaving the page.
   * Without this option only a change of path is blocked.
   */
  ownedSearchParams?: readonly string[];
}

/** The router's position in the history stack (React Router stores it as `history.state.idx`). */
function historyIndex(): number | null {
  const state: unknown = history.state;
  if (state && typeof state === 'object' && 'idx' in state) {
    const idx = (state as { idx: unknown }).idx;
    if (typeof idx === 'number') return idx;
  }
  return null;
}

/** The search string without the params the page owns, with the rest in a stable order. */
function foreignSearch(search: string, owned: readonly string[]): string {
  const params = new URLSearchParams(search);
  owned.forEach((key) => params.delete(key));
  params.sort();
  return params.toString();
}

type PopHandler = (event: PopStateEvent) => void;

/** Handlers of the hook instances that are blocking right now; the newest one answers. */
const activePopHandlers: PopHandler[] = [];
let popListenerInstalled = false;

/**
 * Installs the one `popstate` listener the hook answers back and forward moves through.
 *
 * Listeners on `window` run in the order they were added, so this has to be added before the
 * router adds its own: otherwise the router renders the destination (and unmounts the page that is
 * blocking) before the hook hears about the move. `main.tsx` calls this before the app renders;
 * the import of this module alone also installs it.
 */
export function installNavigationBlockListener(): void {
  if (popListenerInstalled || typeof window === 'undefined') return;
  popListenerInstalled = true;
  window.addEventListener(
    'popstate',
    (event) => {
      const handler = activePopHandlers[activePopHandlers.length - 1];
      if (handler) handler(event);
    },
    true
  );
}

installNavigationBlockListener();

/**
 * Custom hook to block in-app navigation when a condition is met.
 * Works with BrowserRouter (unlike useBlocker which requires a data router).
 *
 * Returns a blocker object with state, reset, and proceed methods
 * matching the useBlocker API shape for easy migration.
 *
 * What it catches: `pushState` / `replaceState` calls (links and `navigate()`) that change the path
 * (or, with `ownedSearchParams`, any query parameter the page does not own), and back / forward.
 * What it cannot catch: closing the tab or reloading (use `useUnsavedChangesWarning` for the
 * browser's own prompt).
 */
export function useNavigationBlock(shouldBlock: boolean, options: NavigationBlockOptions = {}) {
  const [blocked, setBlocked] = useState(false);
  const pendingNavRef = useRef<(() => void) | null>(null);
  // Skip the next popstate event when we're allowing a navigation through
  const allowNextPopRef = useRef(false);
  // The popstate caused by putting the history stack back where it was after a blocked back/forward.
  const restoringPopRef = useRef(false);
  const ownedKey = (options.ownedSearchParams ?? []).join('\u0000');
  const ownedRef = useRef<readonly string[] | undefined>(options.ownedSearchParams);
  ownedRef.current = options.ownedSearchParams;

  const reset = useCallback(() => {
    pendingNavRef.current = null;
    setBlocked(false);
  }, []);

  const proceed = useCallback(() => {
    const nav = pendingNavRef.current;
    pendingNavRef.current = null;
    setBlocked(false);
    if (nav) nav();
  }, []);

  useEffect(() => {
    if (!shouldBlock) {
      pendingNavRef.current = null;
      return;
    }

    allowNextPopRef.current = false;
    restoringPopRef.current = false;
    let currentIdx = historyIndex();

    // Intercept pushState and replaceState
    const originalPushState = history.pushState.bind(history);
    const originalReplaceState = history.replaceState.bind(history);

    const leavesPage = (url: string | URL | null | undefined): boolean => {
      if (!url) return false;
      const next = new URL(url.toString(), location.href);
      if (next.pathname !== location.pathname) return true;
      const owned = ownedRef.current;
      if (!owned) return false;
      return foreignSearch(next.search, owned) !== foreignSearch(location.search, owned);
    };

    const interceptNav = (
      original: typeof history.pushState,
      data: unknown,
      unused: string,
      url?: string | URL | null
    ) => {
      if (leavesPage(url)) {
        pendingNavRef.current = () => {
          original(data, unused, url);
          // The router asked for this move and was told nothing happened. Tell it now, the way a
          // back or forward move would, so it renders the new location.
          allowNextPopRef.current = true;
          window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
        };
        setBlocked(true);
        return;
      }
      original(data, unused, url);
      currentIdx = historyIndex();
    };

    history.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
      interceptNav(originalPushState, data, unused, url);
    };

    history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
      interceptNav(originalReplaceState, data, unused, url);
    };

    // Intercept back/forward navigation. Called from the listener installed at app start (see
    // installNavigationBlockListener), which runs before the router's own; stopping the event
    // there keeps the router on the current page.
    const handlePopState = (event: PopStateEvent) => {
      // The user chose to leave: let the router see this one.
      if (allowNextPopRef.current) {
        allowNextPopRef.current = false;
        currentIdx = historyIndex();
        return;
      }
      // Our own undo of a blocked move: nobody else needs to hear about it.
      if (restoringPopRef.current) {
        restoringPopRef.current = false;
        event.stopImmediatePropagation();
        return;
      }

      const destinationIdx = historyIndex();
      if (currentIdx !== null && destinationIdx !== null && destinationIdx !== currentIdx) {
        event.stopImmediatePropagation();
        const delta = destinationIdx - currentIdx;
        restoringPopRef.current = true;
        history.go(-delta);
        pendingNavRef.current = () => {
          allowNextPopRef.current = true;
          history.go(delta);
        };
      } else {
        // No position to go back to (no router index): put the destination back on top instead.
        originalPushState(history.state, '', location.href);
        pendingNavRef.current = () => {
          allowNextPopRef.current = true;
          history.back();
        };
      }
      setBlocked(true);
    };

    activePopHandlers.push(handlePopState);

    return () => {
      history.pushState = originalPushState;
      history.replaceState = originalReplaceState;
      const at = activePopHandlers.indexOf(handlePopState);
      if (at !== -1) activePopHandlers.splice(at, 1);
      pendingNavRef.current = null;
    };
    // `ownedKey` stands in for the array, which is a new object on every render.
  }, [shouldBlock, ownedKey]);

  return {
    state: blocked && shouldBlock ? 'blocked' as const : 'idle' as const,
    reset,
    proceed,
  };
}
