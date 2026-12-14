import { useThemeStore } from '../store/themeStore';
import { useAuthStore } from '../store/authStore';
import { getMapTileConfig } from '../utils/mapConfig';
import type { MapTileConfig } from '../utils/mapConfig';

export interface UseMapTilesOptions {
  /** Always use OpenStreetMap/CARTO tiles (e.g. public shared trips and offline caches). */
  forceOpenStreetMap?: boolean;
}

/**
 * Hook that returns the appropriate map tile configuration
 * based on the current theme and user's custom map style preference.
 *
 * Every map in the app should take its tiles from here, so they all share
 * one style and English labels. See `getMapTileConfig` for the rules.
 */
export function useMapTiles(options?: UseMapTilesOptions): MapTileConfig {
  const isDarkMode = useThemeStore((s) => s.isDarkMode);
  const user = useAuthStore((s) => s.user);
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (!options?.forceOpenStreetMap && !isOffline && user?.mapProvider === 'google') {
    const mapType = user.googleMapType ?? 'roadmap';
    // Only roadmap has a dark-mode style; keep satellite/terrain/hybrid stable across theme toggles.
    const theme = mapType === 'roadmap' && isDarkMode ? 'dark' : 'light';
    const apiBase = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
    return {
      url: `${apiBase}/google-maps/tiles/${mapType}/${theme}/{z}/{x}/{y}`,
      attribution: 'Map data &copy; Google',
      maxZoom: 20,
    };
  }

  // Default to custom style if user setting not loaded yet
  const useCustomStyle = user?.useCustomMapStyle ?? true;

  return getMapTileConfig(isDarkMode, useCustomStyle);
}
