/**
 * useTripPhotosWorkspace Tests
 *
 * Test cases:
 * - TPW-001: Loads the trip's photos when enabled, and nothing when not
 * - TPW-002: Switching to "No album yet" loads the unsorted list
 * - TPW-003: Loads the Immich asset ids only when asked
 * - TPW-004: Reads the ?photo= deep link and clears it once handled
 * - TPW-005: Changing the sort reloads the open list with the new sort
 * - TPW-006: Reads the ?album= deep link once and clears it
 * - TPW-007: Leaves the ?album= link alone while not enabled
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { useTripPhotosWorkspace } from '../useTripPhotosWorkspace';

const mocks = vi.hoisted(() => ({
  getPhotosByTrip: vi.fn(),
  getUnsortedPhotosByTrip: vi.fn(),
  getAlbumById: vi.fn(),
  getImmichAssetIdsByTrip: vi.fn(),
  getGooglePhotosIdsByTrip: vi.fn(),
}));

vi.mock('../../services/photo.service', () => ({
  default: {
    getPhotosByTrip: (...args: unknown[]) => mocks.getPhotosByTrip(...args),
    getUnsortedPhotosByTrip: (...args: unknown[]) => mocks.getUnsortedPhotosByTrip(...args),
    getAlbumById: (...args: unknown[]) => mocks.getAlbumById(...args),
    getImmichAssetIdsByTrip: (...args: unknown[]) => mocks.getImmichAssetIdsByTrip(...args),
    getGooglePhotosIdsByTrip: (...args: unknown[]) => mocks.getGooglePhotosIdsByTrip(...args),
  },
}));

const photo = (id: number) => ({ id });

function renderWorkspace(
  options: { enabled: boolean; loadImmichAssetIds?: boolean },
  url = '/trips/5'
) {
  const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>;
  return renderHook(
    () => ({
      workspace: useTripPhotosWorkspace({
        tripId: 5,
        enabled: options.enabled,
        loadImmichAssetIds: options.loadImmichAssetIds ?? false,
      }),
      location: useLocation(),
    }),
    { wrapper }
  );
}

describe('useTripPhotosWorkspace', () => {
  beforeEach(() => {
    mocks.getPhotosByTrip.mockReset().mockResolvedValue({ photos: [photo(1), photo(2)], total: 2, hasMore: false });
    mocks.getUnsortedPhotosByTrip.mockReset().mockResolvedValue({ photos: [photo(3)], total: 1, hasMore: false });
    mocks.getAlbumById.mockReset();
    mocks.getImmichAssetIdsByTrip.mockReset().mockResolvedValue(['a1', 'a2']);
    mocks.getGooglePhotosIdsByTrip.mockReset().mockResolvedValue(['g1']);
  });

  it('TPW-001: loads the trip photos when enabled, and nothing when not', async () => {
    const off = renderWorkspace({ enabled: false });
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.getPhotosByTrip).not.toHaveBeenCalled();
    expect(off.result.current.workspace.filteredPhotos).toEqual([]);

    const on = renderWorkspace({ enabled: true });
    await waitFor(() => expect(on.result.current.workspace.filteredPhotos).toHaveLength(2));
    expect(mocks.getPhotosByTrip).toHaveBeenCalledWith(5, expect.objectContaining({ skip: 0, take: 40, sortBy: 'date', sortOrder: 'desc' }));
  });

  it('TPW-002: switching to "No album yet" loads the unsorted list', async () => {
    const { result } = renderWorkspace({ enabled: true });
    await waitFor(() => expect(result.current.workspace.filteredPhotos).toHaveLength(2));
    act(() => result.current.workspace.setSelectedAlbumId(-1));
    await waitFor(() => expect(result.current.workspace.filteredPhotos).toEqual([photo(3)]));
  });

  it('TPW-003: loads the Immich asset ids only when asked', async () => {
    renderWorkspace({ enabled: true });
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.getImmichAssetIdsByTrip).not.toHaveBeenCalled();

    const { result } = renderWorkspace({ enabled: true, loadImmichAssetIds: true });
    await waitFor(() => expect(result.current.workspace.existingImmichAssetIds).toEqual(new Set(['a1', 'a2'])));
    await waitFor(() => expect(result.current.workspace.existingGooglePhotosIds).toEqual(new Set(['g1'])));
  });

  it('TPW-004: reads the ?photo= deep link and clears it once handled', async () => {
    const { result } = renderWorkspace({ enabled: true }, '/trips/5?view=photos&photo=42&day=2027-03-01');
    expect(result.current.workspace.openPhotoId).toBe(42);
    act(() => result.current.workspace.handleOpenPhotoHandled());
    await waitFor(() => expect(result.current.workspace.openPhotoId).toBeNull());
    expect(result.current.location.search).toBe('?view=photos&day=2027-03-01');
  });

  it('TPW-006: reads the ?album= deep link once, selects that album and clears the param', async () => {
    mocks.getAlbumById.mockResolvedValue({ photos: [], total: 0, hasMore: false });
    const { result } = renderWorkspace({ enabled: true }, '/trips/5?view=photos&album=7&day=2027-03-01');
    await waitFor(() => expect(result.current.workspace.selectedAlbumId).toBe(7));
    expect(result.current.location.search).toBe('?view=photos&day=2027-03-01');
  });

  it('TPW-007: leaves the ?album= link for the instance that shows the photos', async () => {
    const { result } = renderWorkspace({ enabled: false }, '/trips/5?view=photos&album=7');
    expect(result.current.workspace.selectedAlbumId).toBeNull();
    expect(result.current.location.search).toBe('?view=photos&album=7');
  });

  it('TPW-005: changing the sort reloads the open list with the new sort', async () => {
    const { result } = renderWorkspace({ enabled: true });
    await waitFor(() => expect(result.current.workspace.filteredPhotos).toHaveLength(2));
    mocks.getPhotosByTrip.mockClear();
    act(() => result.current.workspace.handlePhotoSortChange('caption', 'asc'));
    await waitFor(() =>
      expect(mocks.getPhotosByTrip).toHaveBeenCalledWith(5, expect.objectContaining({ sortBy: 'caption', sortOrder: 'asc' }))
    );
    expect(result.current.workspace.sortBy).toBe('caption');
  });
});
