import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useMapTiles } from '../useMapTiles';
import { useAuthStore } from '../../store/authStore';
import { useThemeStore } from '../../store/themeStore';

describe('useMapTiles', () => {
  beforeEach(() => {
    useThemeStore.setState({ isDarkMode: false });
    useAuthStore.setState({ user: null });
  });

  it('uses OpenStreetMap/CARTO tiles when unauthenticated or when mapProvider is openstreetmap', () => {
    const { result } = renderHook(() => useMapTiles());
    expect(result.current.url).not.toContain('/google-maps/tiles/');

    useAuthStore.setState({
      user: {
        id: 1,
        username: 'traveler',
        email: 'traveler@example.com',
        avatarUrl: null,
        mapProvider: 'openstreetmap',
      },
    });
    const { result: osmResult } = renderHook(() => useMapTiles());
    expect(osmResult.current.url).not.toContain('/google-maps/tiles/');
  });

  it('returns proxied Google Map Tiles URL with dark theme only for roadmap', () => {
    useThemeStore.setState({ isDarkMode: true });
    useAuthStore.setState({
      user: {
        id: 1,
        username: 'traveler',
        email: 'traveler@example.com',
        avatarUrl: null,
        mapProvider: 'google',
        googleMapType: 'roadmap',
      },
    });

    const { result: roadmapResult } = renderHook(() => useMapTiles());
    expect(roadmapResult.current.url).toContain('/google-maps/tiles/roadmap/dark/{z}/{x}/{y}');
    expect(roadmapResult.current.attribution).toContain('Google');
    expect(roadmapResult.current.maxZoom).toBe(20);

    // Satellite/hybrid should stay light-themed to avoid needless reloads on dark-mode toggle
    useAuthStore.setState({
      user: {
        id: 1,
        username: 'traveler',
        email: 'traveler@example.com',
        avatarUrl: null,
        mapProvider: 'google',
        googleMapType: 'hybrid',
      },
    });
    const { result: hybridResult } = renderHook(() => useMapTiles());
    expect(hybridResult.current.url).toContain('/google-maps/tiles/hybrid/light/{z}/{x}/{y}');
  });

  it('forces OpenStreetMap tiles when forceOpenStreetMap is true', () => {
    useAuthStore.setState({
      user: {
        id: 1,
        username: 'traveler',
        email: 'traveler@example.com',
        avatarUrl: null,
        mapProvider: 'google',
        googleMapType: 'roadmap',
      },
    });

    const { result } = renderHook(() => useMapTiles({ forceOpenStreetMap: true }));
    expect(result.current.url).not.toContain('/google-maps/tiles/');
  });
});
