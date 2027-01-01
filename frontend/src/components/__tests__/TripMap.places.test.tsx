/**
 * TripMap - which transport legs get markers
 *
 * Test cases:
 * - TMP-001: A leg with only a From place gets one marker and no line
 * - TMP-002: A leg with only a To place gets one marker and no line
 * - TMP-003: A leg with both ends gets two markers and a line
 * - TMP-004: Legs without a usable place, and flights, are left out
 * - TMP-005: One spot gets a fixed zoom, not zero-size bounds
 * - TMP-006: The map starts over when the places change, so a new marker is in view
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Transportation } from '../../types/transportation';

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children, zoom, bounds }: { children: React.ReactNode; zoom?: number; bounds?: unknown }) => (
    <MockMap zoom={zoom} bounds={bounds}>
      {children}
    </MockMap>
  ),
  TileLayer: () => null,
  Polyline: () => <div data-testid="line" />,
  Marker: ({ position }: { position: [number, number] }) => <div data-testid="marker">{position.join(',')}</div>,
  Popup: () => null,
  Tooltip: () => null,
}));
vi.mock('../../components/map/MapUnmountGuard', () => ({ default: () => null }));
vi.mock('../../hooks/useMapTiles', () => ({
  useMapTiles: () => ({ url: 'https://tiles.test/{z}/{x}/{y}.png', attribution: '', maxZoom: 18 }),
}));
vi.mock('../../hooks/useUnits', () => ({
  useUnits: () => ({ formatDistance: (km: number) => `${km} km` }),
}));

import TripMap from '../TripMap';

function MockMap({ children, zoom, bounds }: { children: React.ReactNode; zoom?: number; bounds?: unknown }) {
  return (
    <div data-testid="map" data-zoom={zoom} data-fits={bounds ? 'yes' : 'no'}>
      {children}
    </div>
  );
}

const tokyo = { id: 1, name: 'Tokyo', latitude: 35.68, longitude: 139.76 };
const kyoto = { id: 2, name: 'Kyoto', latitude: 35.01, longitude: 135.77 };
const leg = (over: Partial<Transportation>) =>
  ({ id: 1, tripId: 5, type: 'car', departureTime: null, arrivalTime: null, ...over }) as unknown as Transportation;

describe('TripMap places', () => {
  it('TMP-001: pins a car that only has a From place', () => {
    render(<TripMap transportations={[leg({ fromLocation: tokyo })]} />);
    expect(screen.getByTestId('marker')).toHaveTextContent('35.68,139.76');
    expect(screen.queryByTestId('line')).not.toBeInTheDocument();
  });

  it('TMP-002: pins a train that only has a To place', () => {
    render(<TripMap transportations={[leg({ type: 'train', toLocation: kyoto })]} />);
    expect(screen.getByTestId('marker')).toHaveTextContent('35.01,135.77');
    expect(screen.queryByTestId('line')).not.toBeInTheDocument();
  });

  it('TMP-003: draws both ends and a line between them', () => {
    render(<TripMap transportations={[leg({ fromLocation: tokyo, toLocation: kyoto })]} />);
    expect(screen.getAllByTestId('marker')).toHaveLength(2);
    expect(screen.getByTestId('line')).toBeInTheDocument();
    expect(screen.getByTestId('map')).toHaveAttribute('data-fits', 'yes');
  });

  it('TMP-004: leaves out flights and legs without coordinates', () => {
    render(
      <TripMap
        transportations={[
          leg({ type: 'flight', fromLocation: tokyo }),
          leg({ id: 2, fromLocation: { ...kyoto, latitude: null, longitude: null } }),
        ]}
      />
    );
    expect(screen.queryByTestId('map')).not.toBeInTheDocument();
  });

  it('TMP-005: uses a fixed zoom for a single spot', () => {
    render(<TripMap transportations={[leg({ fromLocation: tokyo, toLocation: tokyo })]} />);
    expect(screen.getByTestId('map')).toHaveAttribute('data-zoom', '12');
    expect(screen.getByTestId('map')).toHaveAttribute('data-fits', 'no');
  });

  it('TMP-006: starts a new map when the places change', () => {
    const { rerender } = render(<TripMap transportations={[leg({ fromLocation: tokyo })]} />);
    const before = screen.getByTestId('map');
    rerender(<TripMap transportations={[leg({ fromLocation: tokyo, toLocation: kyoto })]} />);
    expect(screen.getByTestId('map')).not.toBe(before);
  });
});
