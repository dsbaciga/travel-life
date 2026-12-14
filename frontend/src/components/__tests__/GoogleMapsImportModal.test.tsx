/**
 * GoogleMapsImportModal
 *
 * Test cases:
 * - GMI-001: A big file is committed in sequential batches with progress
 * - GMI-002: Unresolved, skipped and failed places show in the summary
 * - GMI-003: A failed later batch still refreshes the trip and keeps the rest to retry
 * - GMI-004: A pasted link that repeats a place warns and saves the Google place id
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  previewTakeout: vi.fn(),
  commitTakeout: vi.fn(),
  resolveGoogleMapsUrl: vi.fn(),
  createLocation: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('../../services/googleMaps.service', () => ({
  default: {
    previewTakeout: h.previewTakeout,
    commitTakeout: h.commitTakeout,
    resolveGoogleMapsUrl: h.resolveGoogleMapsUrl,
  },
}));
vi.mock('../../services/location.service', () => ({ default: { createLocation: h.createLocation } }));
vi.mock('react-hot-toast', () => ({ default: { success: h.toastSuccess, error: h.toastError } }));

import GoogleMapsImportModal, { IMPORT_BATCH_SIZE } from '../GoogleMapsImportModal';

const place = (index: number, extra = {}) => ({
  index,
  name: `Place ${index}`,
  address: null,
  countryCode: null,
  latitude: 1,
  longitude: 2,
  notes: null,
  googleMapsUrl: null,
  googlePlaceId: null,
  isDuplicate: false,
  needsGeocoding: false,
  ...extra,
});

const batchResult = (n: number, extra = {}) => ({
  importedCount: n,
  skippedDuplicates: 0,
  unresolvedCount: 0,
  failedCount: 0,
  createdIds: [],
  ...extra,
});

async function loadFile(count: number, onImported = vi.fn(), onClose = vi.fn()) {
  h.previewTakeout.mockResolvedValue({
    places: Array.from({ length: count }, (_, i) => place(i)),
    total: count,
    duplicateCount: 0,
  });
  render(<GoogleMapsImportModal tripId={7} isOpen onClose={onClose} onImported={onImported} />);
  const input = screen.getByLabelText('Takeout file (.json or .csv)');
  fireEvent.change(input, { target: { files: [new File(['{}'], 'Saved Places.json')] } });
  await screen.findByText(new RegExp(`Found ${count} places`));
  return { onImported, onClose };
}

describe('GoogleMapsImportModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GMI-001: commits a big file in sequential batches', async () => {
    const total = IMPORT_BATCH_SIZE * 2 + 5;
    const order: string[] = [];
    h.commitTakeout.mockImplementation(async (data: { places: unknown[] }) => {
      order.push(`start ${data.places.length}`);
      await Promise.resolve();
      order.push(`end ${data.places.length}`);
      return batchResult(data.places.length);
    });
    const { onImported, onClose } = await loadFile(total);

    fireEvent.click(screen.getByRole('button', { name: `Import ${total} places` }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.commitTakeout).toHaveBeenCalledTimes(3);
    expect(h.commitTakeout.mock.calls.map((c) => c[0].places.length)).toEqual([
      IMPORT_BATCH_SIZE,
      IMPORT_BATCH_SIZE,
      5,
    ]);
    // Each batch finishes before the next starts.
    expect(order).toEqual([
      `start ${IMPORT_BATCH_SIZE}`,
      `end ${IMPORT_BATCH_SIZE}`,
      `start ${IMPORT_BATCH_SIZE}`,
      `end ${IMPORT_BATCH_SIZE}`,
      'start 5',
      'end 5',
    ]);
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(h.toastSuccess).toHaveBeenCalledWith(`Imported ${total} places`);
  });

  it('GMI-002: tells the user how many were saved without a location', async () => {
    h.commitTakeout.mockResolvedValue(
      batchResult(3, { skippedDuplicates: 1, unresolvedCount: 2 })
    );
    const { onClose } = await loadFile(4);

    fireEvent.click(screen.getByRole('button', { name: 'Import 4 places' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.toastSuccess).toHaveBeenCalledWith(
      'Imported 3 places (1 already in this trip, 2 saved without a location)'
    );
  });

  it('GMI-003: refreshes the trip when a later batch fails and keeps the rest to retry', async () => {
    const total = IMPORT_BATCH_SIZE + 3;
    h.commitTakeout
      .mockResolvedValueOnce(batchResult(IMPORT_BATCH_SIZE))
      .mockRejectedValueOnce({ response: { data: { message: 'Server is busy.' } } });
    const { onImported, onClose } = await loadFile(total);

    fireEvent.click(screen.getByRole('button', { name: `Import ${total} places` }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      `Imported ${IMPORT_BATCH_SIZE} places. We couldn't import the rest: Server is busy.`
    );
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    // The three that did not go through stay selected for another try.
    expect(screen.getByRole('button', { name: 'Import 3 places' })).toBeEnabled();
  });

  it('GMI-004: warns about a repeated place from a link and saves the Google place id', async () => {
    h.resolveGoogleMapsUrl.mockResolvedValue({
      placeId: 'p',
      googlePlaceId: 'gp-1',
      name: 'Louvre',
      displayName: 'Louvre, Paris',
      latitude: 48.86,
      longitude: 2.33,
      provider: 'google',
      duplicateOf: { id: 4, name: 'Louvre Museum' },
    });
    h.createLocation.mockResolvedValue({ id: 9 });
    const onImported = vi.fn();
    render(<GoogleMapsImportModal tripId={7} isOpen onClose={vi.fn()} onImported={onImported} />);

    fireEvent.click(screen.getByRole('tab', { name: 'Paste Google Maps link' }));
    fireEvent.change(screen.getByLabelText('Google Maps link'), {
      target: { value: 'https://maps.app.goo.gl/abc' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));

    expect(await screen.findByText(/already in this trip/)).toBeInTheDocument();
    expect(h.resolveGoogleMapsUrl).toHaveBeenCalledWith('https://maps.app.goo.gl/abc', 7);

    fireEvent.click(screen.getByRole('button', { name: 'Add anyway' }));

    await waitFor(() => expect(onImported).toHaveBeenCalled());
    expect(h.createLocation).toHaveBeenCalledWith(
      expect.objectContaining({ tripId: 7, name: 'Louvre', googlePlaceId: 'gp-1' })
    );
  });
});
