import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type NavigationLayout = 'tabs' | 'sidebar' | 'chronicle';

interface NavigationState {
  /** Current navigation layout preference */
  layout: NavigationLayout;
  /** Whether the sidebar is collapsed (only applies when layout is 'sidebar') */
  sidebarCollapsed: boolean;
  /** Set the navigation layout */
  setLayout: (layout: NavigationLayout) => void;
  /** Toggle sidebar collapsed state */
  toggleSidebar: () => void;
  /** Set sidebar collapsed state */
  setSidebarCollapsed: (collapsed: boolean) => void;
}

export const useNavigationStore = create<NavigationState>()(
  persist(
    (set) => ({
      layout: 'chronicle',
      sidebarCollapsed: false,
      setLayout: (layout: NavigationLayout) => set({ layout }),
      toggleSidebar: () =>
        set((state) => ({
          sidebarCollapsed: !state.sidebarCollapsed,
        })),
      setSidebarCollapsed: (collapsed: boolean) =>
        set({ sidebarCollapsed: collapsed }),
    }),
    {
      name: 'navigation-storage',
      // Persisted-shape version. Bump this when the persisted fields change
      // and branch on `version` in migrate() to convert older payloads.
      version: 2,
      migrate: (persistedState) => persistedState as NavigationState,
    }
  )
);

// Selectors for granular subscriptions (prevents unnecessary re-renders)
export const useNavigationLayout = () => useNavigationStore((state) => state.layout);
export const useSidebarCollapsed = () => useNavigationStore((state) => state.sidebarCollapsed);
export const useSetLayout = () => useNavigationStore((state) => state.setLayout);
export const useToggleSidebar = () => useNavigationStore((state) => state.toggleSidebar);
export const useSetSidebarCollapsed = () => useNavigationStore((state) => state.setSidebarCollapsed);

const NARROW_QUERY = '(max-width: 767px)';

function subscribeNarrow(onChange: () => void) {
  const mq = window.matchMedia(NARROW_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

/** True below the `md` breakpoint, where the sidebar layout cannot be shown. */
export function useIsNarrowViewport(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false
  );
}

export default useNavigationStore;
