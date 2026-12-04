/**
 * TripMap - height handling
 *
 * A percentage height cannot resolve inside the auto-height wrapper TripMap
 * renders (the map collapsed to zero inside the Chronicle's map box), so
 * height="100%" must fill the parent through flex instead of a CSS variable.
 *
 * Test cases:
 * - TMH-001: A fixed height is applied through --map-height
 * - TMH-002: height="100%" fills the parent and sets no --map-height
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Transportation } from '../../types/transportation';

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => <div data-testid="map">{children}</div>,
  TileLayer: () => null,
  Polyline: () => null,
  Marker: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Popup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('../../components/map/MapUnmountGuard', () => ({ default: () => null }));
vi.mock('../../hooks/useMapTiles', () => ({
  useMapTiles: () => ({ url: 'https://tiles.test/{z}/{x}/{y}.png', attribution: '', maxZoom: 18 }),
}));
vi.mock('../../hooks/useUnits', () => ({
  useUnits: () => ({ formatDistance: (km: number) => `${km} km` }),
}));

import TripMap from '../TripMap';

const train = {
  id: 1,
  tripId: 5,
  type: 'train',
  departureTime: null,
  arrivalTime: null,
  route: {
    from: { latitude: 35.68, longitude: 139.76, name: 'Tokyo' },
    to: { latitude: 35.01, longitude: 135.77, name: 'Kyoto' },
  },
} as unknown as Transportation;

describe('TripMap height', () => {
  it('TMH-001: applies a fixed height through the CSS variable', () => {
    render(<TripMap transportations={[train]} height="320px" />);
    const box = screen.getByTestId('map').parentElement as HTMLElement;
    expect(box.className).toContain('map-container-dynamic');
    expect(box.style.getPropertyValue('--map-height')).toBe('320px');
  });

  it('TMH-002: height="100%" fills the parent with the legend still shown', () => {
    render(<TripMap transportations={[train]} height="100%" />);
    const box = screen.getByTestId('map').parentElement as HTMLElement;
    expect(box.className).toContain('flex-1');
    expect(box.className).not.toContain('map-container-dynamic');
    expect(box.style.getPropertyValue('--map-height')).toBe('');
    expect(box.parentElement?.className).toContain('h-full');
    expect(screen.getByText('train')).toBeInTheDocument();
  });
});
