/**
 * PhotoUpload - the optional place applies to every photo in an upload or import
 *
 * Test cases:
 * - PU-001: File uploads send the chosen place
 * - PU-002: Immich imports send the chosen place (single link and batch)
 * - PU-003: The by-city query is invalidated after an upload
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ImmichAsset } from '../../types/immich';

const h = vi.hoisted(() => ({
  uploadPhoto: vi.fn(),
  linkImmichPhoto: vi.fn(),
  linkImmichPhotosBatch: vi.fn(),
  selectAssets: [] as unknown[],
}));

vi.mock('../../services/photo.service', () => {
  const svc = {
    uploadPhoto: h.uploadPhoto,
    linkImmichPhoto: h.linkImmichPhoto,
    linkImmichPhotosBatch: h.linkImmichPhotosBatch,
  };
  return { photoService: svc, default: svc };
});
vi.mock('../../services/immich.service', () => ({
  default: { getSettings: vi.fn().mockResolvedValue({ immichConfigured: true }) },
}));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock('../../hooks/useConfetti', () => ({ useConfetti: () => ({ triggerConfetti: vi.fn() }) }));
vi.mock('../CameraCapture', () => ({ PhotoSourcePicker: () => null }));
vi.mock('../DragDropUpload', () => ({
  default: ({ onFilesSelected }: { onFilesSelected: (f: File[]) => void }) => (
    <button type="button" onClick={() => onFilesSelected([new File(['x'], 'a.jpg', { type: 'image/jpeg' })])}>
      add file
    </button>
  ),
}));
vi.mock('../ImmichBrowser', () => ({
  default: ({ onSelect }: { onSelect: (a: ImmichAsset[]) => Promise<void> }) => (
    <button type="button" onClick={() => void onSelect(h.selectAssets as ImmichAsset[])}>
      select assets
    </button>
  ),
}));
vi.mock('../PlacePicker', () => ({
  default: ({ onChange, id }: { onChange: (id: number | null, p: null) => void; id?: string }) => (
    <button type="button" id={id} onClick={() => onChange(42, null)}>
      pick place
    </button>
  ),
}));

import PhotoUpload from '../PhotoUpload';

const asset = (id: string) => ({ id, type: 'IMAGE', fileCreatedAt: '2026-01-01T00:00:00Z' }) as unknown as ImmichAsset;

function setup() {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const onPhotoUploaded = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <PhotoUpload tripId={5} onPhotoUploaded={onPhotoUploaded} />
    </QueryClientProvider>
  );
  return { invalidate, onPhotoUploaded };
}

describe('PhotoUpload place', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.uploadPhoto.mockResolvedValue({});
    h.linkImmichPhoto.mockResolvedValue({});
    h.linkImmichPhotosBatch.mockResolvedValue({ total: 1, successful: 1, failed: 0, errors: [], photoIds: [] });
  });

  it('PU-001: sends the chosen place with file uploads', async () => {
    const user = userEvent.setup();
    const { onPhotoUploaded } = setup();
    await user.click(await screen.findByText('add file'));
    await user.click(screen.getByText('pick place'));
    await user.click(screen.getByRole('button', { name: /Upload 1 photo/i }));
    await waitFor(() => expect(onPhotoUploaded).toHaveBeenCalled());
    expect(h.uploadPhoto).toHaveBeenCalledWith(
      expect.any(File),
      expect.objectContaining({ tripId: 5, locationId: 42 }),
      expect.anything()
    );
  });

  it('PU-002: sends the chosen place with Immich links', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByText('pick place'));
    await user.click(await screen.findByRole('button', { name: 'Browse Immich' }));
    h.selectAssets = [asset('a')];
    await user.click(screen.getByText('select assets'));
    await waitFor(() => expect(h.linkImmichPhoto).toHaveBeenCalled());
    expect(h.linkImmichPhoto).toHaveBeenCalledWith(expect.objectContaining({ locationId: 42 }));

    await user.click(await screen.findByRole('button', { name: 'Browse Immich' }));
    h.selectAssets = Array.from({ length: 250 }, (_, i) => asset(`b${i}`));
    await user.click(screen.getByText('select assets'));
    await waitFor(() => expect(h.linkImmichPhotosBatch).toHaveBeenCalled());
    expect(h.linkImmichPhotosBatch).toHaveBeenCalledWith(expect.objectContaining({ tripId: 5, locationId: 42 }));
  });

  it('PU-003: refreshes the by-city view after an upload', async () => {
    const user = userEvent.setup();
    const { invalidate, onPhotoUploaded } = setup();
    await user.click(await screen.findByText('add file'));
    await user.click(screen.getByRole('button', { name: /Upload 1 photo/i }));
    await waitFor(() => expect(onPhotoUploaded).toHaveBeenCalled());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['tripCities', 5] });
  });
});
