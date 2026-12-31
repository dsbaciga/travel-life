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
const mockShowBudget = vi.fn(() => true);
vi.mock('../../hooks/useShowBudget', () => ({ useShowBudget: () => mockShowBudget() }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { error: vi.fn() }) }));

import PdfReviewModal from '../PdfReviewModal';
import pdfImportService from '../../services/pdfImport.service';
import tripService from '../../services/trip.service';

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

/** A button that is on screen and enabled (the trip list loads on its own). */
async function enabledButton(name: string) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockShowBudget.mockReturnValue(true);
  service.getPendingEntities.mockResolvedValue([entity(1), entity(2), entity(3, { entityType: 'TRANSPORTATION', parsedData: { carrier: 'TAP', fromLocationName: 'JFK', toLocationName: 'LIS' } })]);
  service.getTripSuggestion.mockResolvedValue({ title: 'Lisbon', startDate: '2027-03-12', endDate: '2027-03-14' });
});

describe('PdfReviewModal', () => {
  it('lists every booking at once and offers one picker', async () => {
    renderModal();
    expect(await screen.findByText('Hotel 1')).toBeInTheDocument();
    expect(screen.getByText('Hotel 2')).toBeInTheDocument();
    expect(screen.getByText('TAP, JFK → LIS')).toBeInTheDocument();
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
    fireEvent.click(await enabledButton('Add all (2)'));
    await waitFor(() => expect(service.acceptAll).toHaveBeenCalledTimes(1));
    expect(service.acceptAll).toHaveBeenCalledWith(9, {
      tripId: 5,
      items: [{ id: 1, overrides: undefined }, { id: 2, overrides: undefined }],
    });
    expect(await screen.findByText('Added 2 bookings to Spring in Spain.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the trip' })).toHaveAttribute('href', '/trips/5');
  });

  it('clears a matched trip that is not in the list, so Add is disabled', async () => {
    service.getPendingEntities.mockResolvedValue([entity(1, { matchedTripId: 99 })]);
    renderModal();
    await screen.findByText('Hotel 1');
    await waitFor(() => expect(tripService.getTrips).toHaveBeenCalled());
    expect(screen.getByLabelText('Add to trip')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Add all (1)' })).toBeDisabled();
  });

  it('asks for every trip, archived ones included', async () => {
    renderModal();
    await screen.findByText('Hotel 1');
    expect(tripService.getTrips).toHaveBeenCalledWith({ archived: 'all', limit: 200 });
  });

  it('offers a retry when the bookings cannot be loaded', async () => {
    service.getPendingEntities.mockRejectedValueOnce(new Error('offline'));
    renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Hotel 1')).toBeInTheDocument();
  });

  it('looks again at what is pending after a failed new-trip add, before a retry', async () => {
    service.acceptAll.mockRejectedValueOnce(new Error('timeout'));
    renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Create a trip from this' }));
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Lisbon'));
    service.getPendingEntities.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Add all (3)' }));
    await waitFor(() => expect(service.getPendingEntities).toHaveBeenCalledTimes(1));
  });

  it('a trip suggestion keeps what the user already typed', async () => {
    let resolve: (v: { title: string; startDate: string; endDate: string }) => void = () => undefined;
    service.getTripSuggestion.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Create a trip from this' }));
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'My trip' } });
    resolve({ title: 'Lisbon', startDate: '2027-03-12', endDate: '2027-03-14' });
    await waitFor(() => expect(screen.getByLabelText('Starts')).toHaveValue('2027-03-12'));
    expect(screen.getByLabelText('Title')).toHaveValue('My trip');
  });

  it('a double click on Add all sends one request', async () => {
    service.getPendingEntities.mockResolvedValue([entity(1, { matchedTripId: 5 })]);
    let release: (v: never) => void = () => undefined;
    service.acceptAll.mockReturnValue(new Promise((resolve) => { release = resolve as never; }));
    renderModal();
    const button = await enabledButton('Add all (1)');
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
    fireEvent.click(await enabledButton('Add all (2)'));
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
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Add' })[0]).toBeEnabled());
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

  it('shows a car rental as a pick-up and a drop-off, and sends details filled in by hand', async () => {
    const half = { locationName: 'Hertz LAX', address: '', timezone: 'America/Los_Angeles', bookingReference: 'CAR321' };
    service.getPendingEntities.mockResolvedValue([
      entity(1, {
        matchedTripId: 5, entityType: 'ACTIVITY',
        parsedData: { ...half, rental: 'pickup', name: 'Pick up rental car: Hertz', startTime: '2027-05-15T12:30:00', cost: '245.10', currency: 'USD' },
      }),
      entity(2, {
        matchedTripId: 5, entityType: 'ACTIVITY',
        parsedData: { ...half, rental: 'dropoff', name: 'Drop off rental car: Hertz', startTime: '' },
      }),
    ]);
    service.acceptAll.mockResolvedValue({ tripId: 5, tripCreated: false, accepted: 2, failed: 0, results: [] });
    renderModal();
    await screen.findByText('Pick up rental car: Hertz');
    expect(screen.getByText('Drop off rental car: Hertz')).toBeInTheDocument();
    const lines = screen.getAllByTestId('review-item-when');
    expect(lines[0]).toHaveTextContent('May 15, 2027, 12:30 PM · Confirmation CAR321');
    expect(lines[1]).toHaveTextContent('No date found');

    screen.getAllByRole('button', { name: 'Edit details' }).forEach((button) => fireEvent.click(button));
    expect(screen.getAllByLabelText('Cost')).toHaveLength(1);
    expect(screen.getByRole('combobox', { name: 'Currency' })).toHaveValue('USD');
    expect(screen.getAllByRole('combobox', { name: 'Time zone' })).toHaveLength(2);
    expect(screen.getAllByLabelText('Date')[0]).toHaveValue('2027-05-15');
    expect(screen.getAllByLabelText('Time')[0]).toHaveValue('12:30');
    expect(screen.getAllByLabelText('Time')[1]).toBeDisabled();
    fireEvent.change(screen.getAllByLabelText('Date')[1], { target: { value: '2027-05-18' } });
    fireEvent.change(screen.getAllByLabelText('Time')[1], { target: { value: '10:00' } });
    fireEvent.click(await enabledButton('Add all (2)'));
    await waitFor(() => expect(service.acceptAll).toHaveBeenCalled());
    expect(service.acceptAll.mock.calls[0][1].items?.[1]).toEqual({
      id: 2,
      overrides: expect.objectContaining({ rental: 'dropoff', startTime: '2027-05-18T10:00' }),
    });
  });

  it('shows an unreadable rental cost in the notes when the user hides costs', async () => {
    mockShowBudget.mockReturnValue(false);
    service.getPendingEntities.mockResolvedValue([
      entity(1, {
        matchedTripId: 5, entityType: 'ACTIVITY',
        parsedData: { rental: 'pickup', name: 'Pick up rental car: Hertz', cost: '', currency: '', notes: 'Cost on the booking: 200-245' },
      }),
    ]);
    renderModal();
    // The only item, so it opens by itself.
    await screen.findByRole('button', { name: 'Hide details' });
    expect(screen.queryByLabelText('Cost')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Currency' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('Cost on the booking: 200-245');
  });
});
