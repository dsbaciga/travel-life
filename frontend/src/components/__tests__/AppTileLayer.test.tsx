import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import AppTileLayer, { TILE_ERROR_THRESHOLD } from '../AppTileLayer';
import { useAuthStore } from '../../store/authStore';
import { useThemeStore } from '../../store/themeStore';

interface CapturedProps {
  url: string;
  eventHandlers?: { tileerror: () => void; tileload: () => void };
}
const h = vi.hoisted(() => ({ props: null as unknown }));

vi.mock('react-leaflet', () => ({
  TileLayer: (props: unknown) => {
    h.props = props;
    return null;
  },
}));

const current = () => h.props as CapturedProps;
const setGoogleUser = (googleMapType = 'roadmap') =>
  useAuthStore.setState({
    user: {
      id: 1,
      username: 't',
      email: 't@example.com',
      avatarUrl: null,
      mapProvider: 'google',
      googleMapType,
    } as never,
  });
const errors = (n: number) => {
  for (let i = 0; i < n; i += 1) act(() => current().eventHandlers!.tileerror());
};

describe('AppTileLayer', () => {
  beforeEach(() => {
    h.props = null;
    useThemeStore.setState({ isDarkMode: false });
    setGoogleUser();
  });
  afterEach(() => vi.restoreAllMocks());

  it('uses Google tiles at first', () => {
    render(<AppTileLayer />);
    expect(current().url).toContain('/google-maps/tiles/roadmap/light/');
  });

  it('falls back to OpenStreetMap after several errors in a row', () => {
    render(<AppTileLayer />);
    errors(TILE_ERROR_THRESHOLD);
    expect(current().url).not.toContain('/google-maps/tiles/');
    expect(current().eventHandlers).toBeUndefined();
  });

  it('does not fall back when successful tiles come between errors', () => {
    render(<AppTileLayer />);
    for (let i = 0; i < TILE_ERROR_THRESHOLD * 3; i += 1) {
      errors(TILE_ERROR_THRESHOLD - 1);
      act(() => current().eventHandlers!.tileload());
    }
    expect(current().url).toContain('/google-maps/tiles/');
  });

  it('allows Google again after the map type or theme changes', () => {
    render(<AppTileLayer />);
    errors(TILE_ERROR_THRESHOLD);
    expect(current().url).not.toContain('/google-maps/tiles/');
    act(() => setGoogleUser('satellite'));
    expect(current().url).toContain('/google-maps/tiles/satellite/');
    errors(TILE_ERROR_THRESHOLD);
    expect(current().url).not.toContain('/google-maps/tiles/');
    act(() => useThemeStore.setState({ isDarkMode: true }));
    expect(current().url).not.toContain('/google-maps/tiles/'); // satellite has no dark variant: same URL, stays on OSM
    act(() => setGoogleUser('roadmap'));
    expect(current().url).toContain('/google-maps/tiles/roadmap/dark/');
  });

  it('uses OpenStreetMap while offline and Google again when back online', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<AppTileLayer />);
    expect(current().url).not.toContain('/google-maps/tiles/');
    online.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(current().url).toContain('/google-maps/tiles/');
  });

  it('honours forceOpenStreetMap', () => {
    render(<AppTileLayer forceOpenStreetMap />);
    expect(current().url).not.toContain('/google-maps/tiles/');
  });
});

describe('maps use AppTileLayer', () => {
  const files = [
    'components/TripMap.tsx',
    'components/agenda/AgendaMap.tsx',
    'components/LocationSearchMap.tsx',
    'components/PlacesVisitedMapContainer.tsx',
  ];
  it.each(files)('%s renders AppTileLayer and not a bare TileLayer', (file) => {
    const src = readFileSync(resolve(__dirname, '../..', file), 'utf8');
    expect(src).toContain('<AppTileLayer');
    expect(src).not.toMatch(/<TileLayer[\s>]/);
    expect(src).not.toContain('useMapTiles');
  });
});
