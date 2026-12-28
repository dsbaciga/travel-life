/**
 * LazyDialog tests
 *
 * Test cases:
 * - LZD-001: Shows the dialog once its code has loaded
 * - LZD-002: When the code can't load, the dialog closes with a toast and the page around it stays
 * - LZD-003: The capture sheet opens the composer on the chosen type, and closing it unmounts it
 */

import { lazy, useState, type ComponentType } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import toast from 'react-hot-toast';

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));
vi.mock('../chronicle/TripItemComposerModal', () => ({
  default: ({ initialType, tripId, onClose }: { initialType: string; tripId: number; onClose: () => void }) => (
    <div data-testid="composer">
      {`${initialType} for trip ${tripId}`}
      <button type="button" onClick={onClose}>
        Close composer
      </button>
    </div>
  ),
}));
vi.mock('../../hooks/useActiveTrip', () => ({
  useActiveTrip: () => ({ trip: { id: 7, title: 'Oregon', timezone: 'America/Los_Angeles' }, isLoading: false }),
  getDayOfTrip: () => null,
}));

import CaptureSheet from '../CaptureSheet';
import LazyDialog from '../shared/LazyDialog';

function Page({ dialog: Dialog }: { dialog: ComponentType }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <p>The page</p>
      <p>{open ? 'open' : 'closed'}</p>
      {open && (
        <LazyDialog onError={() => setOpen(false)}>
          <Dialog />
        </LazyDialog>
      )}
    </>
  );
}

function CaptureHost() {
  const [open, setOpen] = useState(true);
  return <CaptureSheet isOpen={open} onClose={() => setOpen(false)} />;
}

describe('LazyDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('LZD-001: shows the dialog once its code has loaded', async () => {
    const Dialog = lazy(async () => ({ default: () => <div>The dialog</div> }));
    render(<Page dialog={Dialog} />);

    expect(await screen.findByText('The dialog')).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('LZD-002: closes with a toast and keeps the page when the code cannot load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Dialog = lazy<ComponentType>(() =>
      Promise.reject(new TypeError('Failed to fetch dynamically imported module'))
    );
    render(<Page dialog={Dialog} />);

    expect(await screen.findByText('closed')).toBeInTheDocument();
    expect(screen.getByText('The page')).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it('LZD-003: the capture sheet opens and closes the composer on the chosen type', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <CaptureHost />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Let the import the sheet starts on opening settle first: Vitest hands the real module to a
    // second dynamic import made while a mocked one is still in flight.
    await act(() => vi.dynamicImportSettled());
    fireEvent.click(screen.getByRole('button', { name: /^Stay/ }));
    expect(await screen.findByText('lodging for trip 7')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Add to trip' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close composer' }));
    await waitFor(() => expect(screen.queryByTestId('composer')).not.toBeInTheDocument());
  });
});
