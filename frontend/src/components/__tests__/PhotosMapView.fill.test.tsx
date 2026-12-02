/**
 * PhotosMapView - fetching and fitting its parent
 *
 * Test cases:
 * - PMF-001: With fetchAllPhotos it loads the trip's photos itself (the Chronicle passes no photos)
 * - PMF-002: Without fetchAllPhotos and without photos it loads nothing
 * - PMF-003: Default layout keeps the fixed responsive heights
 * - PMF-004: fill makes the map and legend fit the parent instead
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Photo } from '../../types/photo';

const h = vi.hoisted(() => ({ getPhotosByTrip: vi.fn() }));

vi.mock('../../services/photo.service', () => ({
  default: { getPhotosByTrip: h.getPhotosByTrip },
}));
vi.mock('../../hooks/usePhotoLocations', () => ({
  usePhotoLocations: (_tripId: number, photos: Photo[]) => {
    const geotaggedPhotos = photos.map((p) => ({
      ...p,
      resolvedLocation: { latitude: 35.0, longitude: 135.7, source: 'exif' as const },
    }));
    return {
      geotaggedPhotos,
      photosWithLocations: geotaggedPhotos,
      stats: { exif: geotaggedPhotos.length, linkedLocation: 0, albumLocation: 0, noLocation: 0, total: photos.length },
      isLoading: false,
      isError: false,
    };
  },
}));
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => <div data-testid="map">{children}</div>,
  Marker: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Popup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  useMap: () => ({ fitBounds: vi.fn() }),
}));
vi.mock('@changey/react-leaflet-markercluster', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('../AppTileLayer', () => ({ default: () => null }));

import PhotosMapView from '../PhotosMapView';

const photo = { id: 1, tripId: 5, source: 'local', mediaType: 'image', thumbnailPath: '/t.jpg', caption: 'Shrine' } as Photo;

function renderView(props: Partial<React.ComponentProps<typeof PhotosMapView>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PhotosMapView tripId={5} {...props} />
    </QueryClientProvider>
  );
}

describe('PhotosMapView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getPhotosByTrip.mockResolvedValue({ photos: [photo], hasMore: false });
  });

  it('PMF-001: fetches all trip photos when fetchAllPhotos is set', async () => {
    renderView({ fetchAllPhotos: true });
    await waitFor(() => expect(screen.getByTestId('map')).toBeInTheDocument());
    expect(h.getPhotosByTrip).toHaveBeenCalledWith(5, { skip: 0, take: 500 });
  });

  it('PMF-002: loads nothing without fetchAllPhotos or photos', async () => {
    renderView();
    expect(await screen.findByText('No photos with locations')).toBeInTheDocument();
    expect(h.getPhotosByTrip).not.toHaveBeenCalled();
  });

  it('PMF-003: keeps the fixed heights by default', async () => {
    renderView({ photos: [photo] });
    const map = await screen.findByTestId('map');
    expect(map.parentElement?.className).toContain('lg:h-[500px]');
  });

  it('PMF-004: fill fits the parent', async () => {
    renderView({ photos: [photo], fill: true });
    const map = await screen.findByTestId('map');
    expect(map.parentElement?.className).toContain('flex-1');
    expect(map.parentElement?.className).not.toContain('lg:h-[500px]');
    expect(map.parentElement?.parentElement?.className).toContain('h-full');
  });
});
