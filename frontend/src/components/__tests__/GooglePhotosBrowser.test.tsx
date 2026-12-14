/**
 * GooglePhotosBrowser - batched import, progress, partial failure and retry
 *
 * Test cases:
 * - GPB-001: Imports a selection in sequential batches of ten and ends the session once
 * - GPB-002: Handles a selection larger than the server's old 200 cap
 * - GPB-003: A failed item keeps the dialog and session open and a retry sends only that item
 * - GPB-004: A later failing request still refreshes the gallery for what was imported
 * - GPB-005: A double click starts one run
 * - GPB-006: Items already in the trip are not selected and show their badge
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { GooglePickedMediaItem } from '../../types/googlePhotos';

const h = vi.hoisted(() => ({
  svc: {
    createPickerSession: vi.fn(),
    getPickerSession: vi.fn(),
    deletePickerSession: vi.fn(),
    listPickedItems: vi.fn(),
    importPhotos: vi.fn(),
    getPreviewThumbnailUrl: vi.fn(() => 'about:blank'),
  },
}));
vi.mock('../../services/googlePhotos.service', () => ({ default: h.svc }));

import GooglePhotosBrowser from '../GooglePhotosBrowser';

const item = (n: number): GooglePickedMediaItem => ({
  id: `g${n}`,
  type: 'PHOTO',
  mediaFile: { baseUrl: `https://lh3.googleusercontent.com/${n}`, mimeType: 'image/jpeg', filename: `IMG_${n}.jpg` },
});
const items = (count: number) => Array.from({ length: count }, (_, i) => item(i + 1));

const okResult = (ids: string[]) => ({
  imported: ids.map((_, i) => ({ id: i })),
  skippedDuplicates: 0,
  failed: [] as Array<{ id: string; filename: string; reason: string }>,
});

async function openPreview(picked: GooglePickedMediaItem[], existing?: Set<string>) {
  h.svc.createPickerSession.mockResolvedValue({ id: 'sess-1', pickerUri: 'https://picker.example/x' });
  h.svc.getPickerSession.mockResolvedValue({ id: 'sess-1', pickerUri: 'https://picker.example/x', mediaItemsSet: true });
  h.svc.listPickedItems.mockResolvedValue({ mediaItems: picked });

  const onImported = vi.fn();
  const onClose = vi.fn();
  render(
    <GooglePhotosBrowser
      tripId={42}
      existingGooglePhotosIds={existing}
      onImported={onImported}
      onClose={onClose}
    />
  );
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Open Google Photos Picker' }));
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(4500);
  });
  return { onImported, onClose };
}

const importButton = () => screen.getByRole('button', { name: /^Import \d+ photos?$/ });

describe('GooglePhotosBrowser', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    Object.values(h.svc).forEach((fn) => fn.mockReset());
    h.svc.getPreviewThumbnailUrl.mockReturnValue('about:blank');
    h.svc.deletePickerSession.mockResolvedValue(undefined);
    vi.spyOn(window, 'open').mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('GPB-001: imports in sequential batches of ten and ends the session once', async () => {
    h.svc.importPhotos.mockImplementation(async (d: { mediaItemIds: string[] }) => okResult(d.mediaItemIds));
    const { onImported, onClose } = await openPreview(items(25));

    await act(async () => {
      fireEvent.click(importButton());
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    const sizes = h.svc.importPhotos.mock.calls.map((c) => (c[0] as { mediaItemIds: string[] }).mediaItemIds.length);
    expect(sizes).toEqual([10, 10, 5]);
    expect(h.svc.deletePickerSession).toHaveBeenCalledTimes(1);
    expect(h.svc.deletePickerSession).toHaveBeenCalledWith('sess-1');
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('GPB-002: handles a selection larger than 200', async () => {
    h.svc.importPhotos.mockImplementation(async (d: { mediaItemIds: string[] }) => okResult(d.mediaItemIds));
    const { onClose } = await openPreview(items(230));

    await act(async () => {
      fireEvent.click(importButton());
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(h.svc.importPhotos).toHaveBeenCalledTimes(23);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('GPB-003: keeps the dialog and session open after a failed item and retries only that item', async () => {
    h.svc.importPhotos.mockImplementation(async (d: { mediaItemIds: string[] }) => ({
      imported: d.mediaItemIds.filter((id) => id !== 'g2').map((_, i) => ({ id: i })),
      skippedDuplicates: 0,
      failed: d.mediaItemIds.includes('g2')
        ? [{ id: 'g2', filename: 'IMG_2.jpg', reason: "Couldn't import this photo. Try again." }]
        : [],
    }));
    const { onImported, onClose } = await openPreview(items(3));

    await act(async () => {
      fireEvent.click(importButton());
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(onImported).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(h.svc.deletePickerSession).not.toHaveBeenCalled();
    expect(screen.getByText(/1 photo couldn't be imported/)).toBeTruthy();

    // Retry: only the failed item is sent, and this time it works
    h.svc.importPhotos.mockClear();
    h.svc.importPhotos.mockImplementation(async (d: { mediaItemIds: string[] }) => okResult(d.mediaItemIds));
    await act(async () => {
      fireEvent.click(importButton());
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(h.svc.importPhotos).toHaveBeenCalledTimes(1);
    expect((h.svc.importPhotos.mock.calls[0][0] as { mediaItemIds: string[] }).mediaItemIds).toEqual(['g2']);
    expect(h.svc.deletePickerSession).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('GPB-004: a failing later request still refreshes the gallery and keeps the rest for retry', async () => {
    h.svc.importPhotos
      .mockResolvedValueOnce(okResult(Array.from({ length: 10 }, (_, i) => `g${i + 1}`)))
      .mockRejectedValueOnce({ response: { data: { message: 'Google Photos rate limit reached.' } } });
    const { onImported, onClose } = await openPreview(items(15));

    await act(async () => {
      fireEvent.click(importButton());
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(h.svc.importPhotos).toHaveBeenCalledTimes(2);
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(h.svc.deletePickerSession).not.toHaveBeenCalled();
    expect(importButton().textContent).toBe('Import 5 photos');
  });

  it('GPB-005: a double click starts one run', async () => {
    let release: () => void = () => {};
    h.svc.importPhotos.mockImplementation(
      (d: { mediaItemIds: string[] }) =>
        new Promise((resolve) => {
          release = () => resolve(okResult(d.mediaItemIds));
        })
    );
    await openPreview(items(3));

    const button = importButton();
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(h.svc.importPhotos).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('progressbar')).toBeTruthy();

    await act(async () => {
      release();
      await vi.advanceTimersByTimeAsync(50);
    });
  });

  it('GPB-006: items already in the trip are not selected and show their badge', async () => {
    await openPreview(items(3), new Set(['g1']));

    expect(screen.getByText('Already in trip')).toBeTruthy();
    expect(importButton().textContent).toBe('Import 2 photos');
  });
});
