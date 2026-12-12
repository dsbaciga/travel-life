/**
 * Reviewing an import: one list, one trip picker, Add all, per-item add/dismiss,
 * "Create a trip from this" when no trip matches.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { PendingEntity } from '../../types/pdfImport';

vi.mock('../../services/pdfImport.service', () => ({
  default: {
    getPendingEntities: vi.fn(),
    getTripSuggestion: vi.fn(),
    acceptAll: vi.fn(),
    rejectPendingEntity: vi.fn(),
    reparseImport: vi.fn(),
  },
}));
vi.mock('../../services/trip.service', () => ({
  default: { getTrips: vi.fn(async () => ({ trips: [{ id: 5, title: 'Spring in Spain' }] })) },
}));
vi.mock('../../hooks/usePdfImportPolling', () => ({
  usePdfImportPolling: () => ({ data: { id: 9, status: 'PARSED', queuePosition: null }, timedOut: false }),
}));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { error: vi.fn() }) }));

import PdfReviewModal from '../PdfReviewModal';
import pdfImportService from '../../services/pdfImport.service';

const service = vi.mocked(pdfImportService);

const entity = (id: number, over: Partial<PendingEntity> = {}): PendingEntity => ({
  id,
  pdfImportId: 9,
  userId: 1,
  entityType: 'LODGING',
  parsedData: { name: `Hotel ${id}`, checkInDate: '2027-03-12', checkOutDate: '2027-03-14' },
  confidence: 0.9,
  matchedTripId: null,
  status: 'PENDING',
  createdEntityId: null,
  createdEntityType: null,
  reviewedAt: null,
  createdAt: '',
  updatedAt: '',
  ...over,
});

function renderModal(onComplete = vi.fn(), onClose = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PdfReviewModal isOpen importId={9} onClose={onClose} onComplete={onComplete} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { onComplete, onClose };
}

beforeEach(() => {
  vi.clearAllMocks();
  service.getPendingEntities.mockResolvedValue([entity(1), entity(2), entity(3, { entityType: 'TRANSPORTATION', parsedData: { carrier: 'TAP', fromLocationName: 'JFK', toLocationName: 'LIS' } })]);
  service.getTripSuggestion.mockResolvedValue({ title: 'Lisbon', startDate: '2027-03-12', endDate: '2027-03-14' });
});

describe('PdfReviewModal', () => {
  it('lists every booking at once and offers one picker', async () => {
    renderModal();
    expect(await screen.findByText('Hotel 1')).toBeInTheDocument();
    expect(screen.getByText('Hotel 2')).toBeInTheDocument();
    expect(screen.getByText('TAP, JFK â†’ LIS')).toBeInTheDocument();
    expect(screen.getAllByLabelText('Add to trip')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Add all (3)' })).toBeDisabled();
  });

  it('pre-fills the picker from the matched trip and adds everything in one call', async () => {
    service.getPendingEntities.mockResolvedValue([entity(1, { matchedTripId: 5 }), entity(2, { matchedTripId: 5 })]);
    service.acceptAll.mockResolvedValue({
      tripId: 5,
      tripCreated: false,
      accepted: 2,
      failed: 0,
      results: [
        { id: 1, status: 'accepted', createdEntityId: 11 },
        { id: 2, status: 'accepted', createdEntityId: 12 },
      ],
    });
    renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Add all (2)' }));
    await waitFor(() => expect(service.acceptAll).toHaveBeenCalledTimes(1));
    expect(service.acceptAll).toHaveBeenCalledWith(9, {
      tripId: 5,
      items: [{ id: 1, overrides: undefined }, { id: 2, overrides: undefined }],
    });
    expect(await screen.findByText('Added 2 bookings to Spring in Spain.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the trip' })).toHaveAttribute('href', '/trips/5');
  });

  it('a double click on Add all sends one request', async () => {
    service.getPendingEntities.mockResolvedValue([entity(1, { matchedTripId: 5 })]);
    let release: (v: never) => void = () => undefined;
    service.acceptAll.mockReturnValue(new Promise((resolve) => { release = resolve as never; }));
    renderModal();
    const button = await screen.findByRole('button', { name: 'Add all (1)' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(service.acceptAll).toHaveBeenCalledTimes(1);
    release(undefined as never);
  });

  it('offers to create a trip when none match, pre-filled, and sends the confirmed values', async () => {
    service.acceptAll.mockResolvedValue({
      tripId: 77,
      tripCreated: true,
      accepted: 3,
      failed: 0,
      results: [1, 2, 3].map((id) => ({ id, status: 'accepted' as const })),
    });
    renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Create a trip from this' }));
    const title = await screen.findByLabelText('Title');
    await waitFor(() => expect(title).toHaveValue('Lisbon'));
    expect(screen.getByLabelText('Starts')).toHaveValue('2027-03-12');
    fireEvent.change(title, { target: { value: 'Lisbon in March' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add all (3)' }));
    await waitFor(() => expect(service.acceptAll).toHaveBeenCalled());
    expect(service.acceptAll.mock.calls[0][1]).toMatchObject({
      newTrip: { title: 'Lisbon in March', startDate: '2027-03-12', endDate: '2027-03-14' },
    });
    expect(service.acceptAll.mock.calls[0][1].tripId).toBeUndefined();
    expect(await screen.findByRole('link', { name: 'Open the trip' })).toHaveAttribute('href', '/trips/77');
  });

  it('does not send a new trip without a title', async () => {
    renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Create a trip from this' }));
    const title = await screen.findByLabelText('Title');
    await waitFor(() => expect(title).toHaveValue('Lisbon'));
    fireEvent.change(title, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add all (3)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Give the trip a title.');
    expect(service.acceptAll).not.toHaveBeenCalled();
  });

  it('shows which items failed and why, and keeps the rest added', async () => {
    service.getPendingEntities.mockResolvedValue([entity(1, { matchedTripId: 5 }), entity(2, { matchedTripId: 5 })]);
    service.acceptAll.mockResolvedValue({
      tripId: 5,
      tripCreated: false,
      accepted: 1,
      failed: 1,
      results: [
        { id: 1, status: 'accepted' },
        { id: 2, status: 'failed', error: 'Add check-in and check-out dates for this stay.' },
      ],
    });
    renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Add all (2)' }));
    expect(await screen.findByText('Add check-in and check-out dates for this stay.')).toBeInTheDocument();
    expect(screen.getByText('Added')).toBeInTheDocument();
    // the failed one can be retried
    expect(screen.getByRole('button', { name: 'Add all (1)' })).toBeEnabled();
  });

  it('says so when nothing was added and no trip was made', async () => {
    const toast = (await import('react-hot-toast')).default;
    service.acceptAll.mockResolvedValue({
      tripId: null,
      tripCreated: false,
      accepted: 0,
      failed: 3,
      results: [1, 2, 3].map((id) => ({ id, status: 'failed' as const, error: 'No dates.' })),
    });
    renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Create a trip from this' }));
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Lisbon'));
    fireEvent.click(screen.getByRole('button', { name: 'Add all (3)' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('no trip was created')));
    expect(screen.getAllByText('No dates.')).toHaveLength(3);
  });

  it('adds one item with its edits as overrides', async () => {
    service.getPendingEntities.mockResolvedValue([entity(1, { matchedTripId: 5 }), entity(2, { matchedTripId: 5 })]);
    service.acceptAll.mockResolvedValue({ tripId: 5, tripCreated: false, accepted: 1, failed: 0, results: [{ id: 1, status: 'accepted' }] });
    renderModal();
    await screen.findByText('Hotel 1');
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit details' })[0]);
    fireEvent.change(screen.getAllByLabelText('name')[0], { target: { value: 'Hotel Renamed' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[0]);
    await waitFor(() => expect(service.acceptAll).toHaveBeenCalled());
    const body = service.acceptAll.mock.calls[0][1];
    expect(body.items).toEqual([{ id: 1, overrides: expect.objectContaining({ name: 'Hotel Renamed' }) }]);
  });

  it('dismisses one item', async () => {
    service.rejectPendingEntity.mockResolvedValue();
    renderModal();
    await screen.findByText('Hotel 1');
    fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0]);
    expect(await screen.findByText('Dismissed')).toBeInTheDocument();
    expect(service.rejectPendingEntity).toHaveBeenCalledWith(1);
  });

  it('shows when each booking is, and its confirmation, and follows edits', async () => {
    service.getPendingEntities.mockResolvedValue([
      entity(1, { matchedTripId: 5, parsedData: { name: 'Hotel 1', checkInDate: '2027-04-11', checkOutDate: '2027-04-15', confirmationNumber: 'TPX9QK' } }),
      entity(2, { matchedTripId: 5, entityType: 'ACTIVITY', parsedData: { name: 'Tour', startTime: 'soon' } }),
    ]);
    renderModal();
    await screen.findByText('Hotel 1');
    const lines = screen.getAllByTestId('review-item-when');
    expect(lines[0]).toHaveTextContent('Apr 11 to Apr 15, 2027 · Confirmation TPX9QK');
    expect(lines[1]).toHaveTextContent('No date found');

    fireEvent.click(screen.getAllByRole('button', { name: 'Edit details' })[0]);
    fireEvent.change(screen.getByLabelText('check Out Date'), { target: { value: '2027-04-16' } });
    expect(screen.getAllByTestId('review-item-when')[0]).toHaveTextContent('Apr 11 to Apr 16, 2027');
  });
});
