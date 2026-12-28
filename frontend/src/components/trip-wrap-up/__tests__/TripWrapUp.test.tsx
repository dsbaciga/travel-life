import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { installMemoryLocalStorage } from '../../../test/memoryStorage';
import { mockTrip, mockLocation } from '../../../test/fixtures';
import { TripStatus, type Trip } from '../../../types/trip';
import { readWrapUpState } from '../../../utils/tripWrapUp';

const mocks = vi.hoisted(() => ({
  user: { id: 5, timezone: 'UTC' } as { id: number; timezone: string; showBudget?: boolean },
  photoSuggestions: vi.fn(),
  albumSuggestions: vi.fn(),
  settleUp: vi.fn(),
  permission: vi.fn(),
  checklists: vi.fn(),
  autoCheck: vi.fn(),
  locations: vi.fn(),
  updateLocation: vi.fn(),
  updateTrip: vi.fn(),
  getTrips: vi.fn(),
  getTripById: vi.fn(),
}));

vi.mock('../../../services/entityLink.service', () => ({
  default: { getPhotoActivitySuggestions: mocks.photoSuggestions },
}));
vi.mock('../../../services/photo.service', () => ({ default: { getAlbumSuggestions: mocks.albumSuggestions } }));
vi.mock('../../../services/expense.service', () => ({
  default: { getSettleUp: mocks.settleUp, getSettlements: vi.fn(async () => []), getParticipants: vi.fn(async () => []) },
}));
vi.mock('../../../services/collaboration.service', () => ({ default: { getPermissionLevel: mocks.permission } }));
vi.mock('../../../services/checklist.service', () => ({
  default: { getChecklists: mocks.checklists, autoCheckFromTrips: mocks.autoCheck },
}));
vi.mock('../../../services/location.service', () => ({
  default: { getLocationsByTrip: mocks.locations, updateLocation: mocks.updateLocation },
}));
vi.mock('../../../services/trip.service', () => ({
  default: { updateTrip: mocks.updateTrip, getTrips: mocks.getTrips, getTripById: mocks.getTripById },
}));
vi.mock('../../../store/authStore', () => ({
  useUser: () => mocks.user,
  useAuthStore: (selector: (state: { user: typeof mocks.user }) => unknown) => selector({ user: mocks.user }),
}));
vi.mock('../../PhotoActivityAutoLinkModal', () => ({ default: () => <div>auto-link modal</div> }));
vi.mock('../../AlbumSuggestions', () => ({ default: () => <div>album suggestions list</div> }));
vi.mock('../../../hooks/useImmichThumbnail', () => ({
  useImmichThumbnailCache: () => ({ loadThumbnails: vi.fn(), getThumbnailUrl: () => null }),
}));

import TripWrapUpModal from '../TripWrapUpModal';
import TripWrapUpDashboardCard from '../TripWrapUpDashboardCard';

const ended: Trip = { ...mockTrip, id: 3, title: 'Lisbon', status: TripStatus.PLANNED, startDate: '2026-12-01T00:00:00.000Z', endDate: '2026-12-05T00:00:00.000Z', timezone: 'UTC' };

function renderWithProviders(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  installMemoryLocalStorage();
  vi.clearAllMocks();
  delete mocks.user.showBudget;
  mocks.photoSuggestions.mockResolvedValue({ suggestions: [], summary: { matchedPhotos: 0 } });
  mocks.albumSuggestions.mockResolvedValue([]);
  mocks.settleUp.mockResolvedValue({ currency: 'USD', balances: [], transfers: [], unconverted: [], unconvertedSettlements: [], unsplit: [] });
  mocks.permission.mockResolvedValue({ isOwner: true, permissionLevel: 'admin' });
  mocks.checklists.mockResolvedValue([]);
  mocks.locations.mockResolvedValue([]);
  mocks.updateLocation.mockResolvedValue({});
  mocks.updateTrip.mockResolvedValue({});
});

describe('TripWrapUpModal', () => {
  it('shows only the Finish step when nothing needs doing, and never completes the trip silently', async () => {
    renderWithProviders(<TripWrapUpModal isOpen onClose={vi.fn()} trip={ended} />);
    expect(await screen.findByText('Finish up')).toBeInTheDocument();
    expect(screen.getByText(/Nothing left to tidy up/)).toBeInTheDocument();
    expect(screen.getByText(/still marked Planned/)).toBeInTheDocument();
    expect(mocks.updateTrip).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as Completed' }));
    await waitFor(() => expect(mocks.updateTrip).toHaveBeenCalledWith(3, { status: 'Completed' }));
  });

  it('leaves out a step whose source fails instead of showing it broken', async () => {
    mocks.settleUp.mockRejectedValue(new Error('403'));
    mocks.photoSuggestions.mockRejectedValue(new Error('500'));
    renderWithProviders(<TripWrapUpModal isOpen onClose={vi.fn()} trip={ended} />);
    expect(await screen.findByText('Finish up')).toBeInTheDocument();
    expect(screen.queryByText('Settle up')).not.toBeInTheDocument();
  });

  it('walks the steps that have work, rates a place, and remembers a skipped step', async () => {
    mocks.photoSuggestions.mockResolvedValue({ suggestions: [{ activity: { id: 1 } }], summary: { matchedPhotos: 4 } });
    mocks.locations.mockResolvedValue([{ ...mockLocation, id: 11, name: 'Belem Tower', rating: null }]);
    renderWithProviders(<TripWrapUpModal isOpen onClose={vi.fn()} trip={ended} />);

    expect(await screen.findByText('Link photos to activities')).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip this step' }));

    expect(await screen.findByText('Rate the places you visited')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: '4 stars' }));
    await waitFor(() => expect(mocks.updateLocation).toHaveBeenCalledWith(11, { rating: 4 }));
    expect(await screen.findByRole('button', { name: 'Next' })).toBeInTheDocument();

    const state = readWrapUpState(5, 3);
    expect(state.steps).toEqual({ photos: 'skipped', ratings: 'done' });
    expect(state.completedAt).toBeUndefined();
  });

  it('keeps a rating that fails to save out of the stars', async () => {
    mocks.locations.mockResolvedValue([{ ...mockLocation, id: 11, name: 'Belem Tower', rating: null }]);
    mocks.updateLocation.mockRejectedValue(new Error('boom'));
    renderWithProviders(<TripWrapUpModal isOpen onClose={vi.fn()} trip={ended} />);
    fireEvent.click(await screen.findByRole('radio', { name: '2 stars' }));
    await waitFor(() => expect(mocks.updateLocation).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('radio', { name: '2 stars' })).toHaveAttribute('aria-checked', 'false'));
    expect(readWrapUpState(5, 3).steps.ratings).toBeUndefined();
  });

  it('sends quick successive ratings in order, so the last click wins', async () => {
    mocks.locations.mockResolvedValue([{ ...mockLocation, id: 11, name: 'Belem Tower', rating: null }]);
    const order: number[] = [];
    let releaseFirst: () => void = () => undefined;
    mocks.updateLocation
      .mockImplementationOnce(async (_id: number, data: { rating: number }) => {
        await new Promise<void>((resolve) => { releaseFirst = resolve; });
        order.push(data.rating);
      })
      .mockImplementationOnce(async (_id: number, data: { rating: number }) => {
        order.push(data.rating);
      });
    renderWithProviders(<TripWrapUpModal isOpen onClose={vi.fn()} trip={ended} />);
    fireEvent.click(await screen.findByRole('radio', { name: '2 stars' }));
    fireEvent.click(screen.getByRole('radio', { name: '5 stars' }));
    // The second save waits for the first, however slow it is.
    await waitFor(() => expect(mocks.updateLocation).toHaveBeenCalledTimes(1));
    releaseFirst();
    await waitFor(() => expect(order).toEqual([2, 5]));
    expect(screen.getByRole('radio', { name: '5 stars' })).toHaveAttribute('aria-checked', 'true');
  });

  it('offers checklists only to the owner', async () => {
    mocks.checklists.mockResolvedValue([{ type: 'countries' }]);
    mocks.permission.mockResolvedValue({ isOwner: false, permissionLevel: 'edit' });
    renderWithProviders(<TripWrapUpModal isOpen onClose={vi.fn()} trip={ended} />);
    expect(await screen.findByText('Finish up')).toBeInTheDocument();
    expect(mocks.checklists).not.toHaveBeenCalled();
  });

  it('words the checklist step for what it does and runs it', async () => {
    mocks.checklists.mockResolvedValue([{ type: 'countries' }]);
    mocks.autoCheck.mockResolvedValue({ updated: 2, added: 0 });
    renderWithProviders(<TripWrapUpModal isOpen onClose={vi.fn()} trip={ended} />);
    expect(await screen.findByText(/not only this one/)).toBeInTheDocument();
    expect(screen.getByText(/not counted yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Update my checklists' }));
    await waitFor(() => expect(mocks.autoCheck).toHaveBeenCalled());
  });

  it('offers Mark as Completed in the checklist step, shows the new status in Finish, and only on press', async () => {
    mocks.checklists.mockResolvedValue([{ type: 'countries' }]);
    renderWithProviders(<TripWrapUpModal isOpen onClose={vi.fn()} trip={ended} />);
    expect(await screen.findByText(/not counted yet/)).toBeInTheDocument();
    expect(mocks.updateTrip).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as Completed' }));
    await waitFor(() => expect(mocks.updateTrip).toHaveBeenCalledWith(3, { status: 'Completed' }));
    await waitFor(() => expect(screen.queryByText(/not counted yet/)).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Skip this step' }));
    expect(await screen.findByText('This trip is marked as Completed.')).toBeInTheDocument();
  });

  it('marks the flow completed on Done', async () => {
    const onClose = vi.fn();
    renderWithProviders(<TripWrapUpModal isOpen onClose={onClose} trip={{ ...ended, status: TripStatus.COMPLETED }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
    expect(readWrapUpState(5, 3).completedAt).toBeTypeOf('number');
  });

  it('skips the settle-up step and request when costs are hidden', async () => {
    mocks.user.showBudget = false;
    mocks.settleUp.mockResolvedValue({
      currency: 'USD',
      balances: [],
      transfers: [{ from: 'a', to: 'b', amount: 25 }],
      unconverted: [],
      unconvertedSettlements: [],
      unsplit: [],
    });
    renderWithProviders(<TripWrapUpModal isOpen onClose={vi.fn()} trip={ended} />);
    expect(await screen.findByText('Finish up')).toBeInTheDocument();
    expect(screen.queryByText('Settle up')).not.toBeInTheDocument();
    expect(mocks.settleUp).not.toHaveBeenCalled();
  });
});

describe('TripWrapUpDashboardCard', () => {
  const recent = { ...ended, endDate: new Date(Date.now() - 3 * 86_400_000).toISOString(), startDate: new Date(Date.now() - 8 * 86_400_000).toISOString() };

  beforeEach(() => {
    mocks.getTrips.mockResolvedValue({ trips: [recent] });
  });

  it('shows for a recently ended trip and remembers "Don\'t ask again"', async () => {
    renderWithProviders(<TripWrapUpDashboardCard />);
    expect(await screen.findByText('Wrap up Lisbon')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "Don't ask again" }));
    await waitFor(() => expect(screen.queryByText('Wrap up Lisbon')).not.toBeInTheDocument());
    expect(readWrapUpState(5, 3).dismissed).toBe(true);
  });

  it('omits settle up from the card copy when costs are hidden', async () => {
    mocks.user.showBudget = false;
    renderWithProviders(<TripWrapUpDashboardCard />);
    expect(await screen.findByText('Wrap up Lisbon')).toBeInTheDocument();
    expect(screen.getByText(/Link photos, rate places and tick off checklists/)).toBeInTheDocument();
    expect(screen.queryByText(/settle up/i)).not.toBeInTheDocument();
  });

  it('remembers "Remind me later"', async () => {
    renderWithProviders(<TripWrapUpDashboardCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remind me later' }));
    await waitFor(() => expect(screen.queryByText('Wrap up Lisbon')).not.toBeInTheDocument());
    expect(readWrapUpState(5, 3).snoozedUntil).toBeGreaterThan(Date.now());
  });

  it('stays hidden for a view-only collaborator', async () => {
    mocks.permission.mockResolvedValue({ isOwner: false, permissionLevel: 'view' });
    renderWithProviders(<TripWrapUpDashboardCard />);
    await waitFor(() => expect(mocks.permission).toHaveBeenCalled());
    expect(screen.queryByText('Wrap up Lisbon')).not.toBeInTheDocument();
  });

  it('stays hidden for a trip that ended long ago', async () => {
    mocks.getTrips.mockResolvedValue({ trips: [{ ...recent, endDate: '2026-01-05T00:00:00.000Z', startDate: '2026-01-01T00:00:00.000Z' }] });
    renderWithProviders(<TripWrapUpDashboardCard />);
    await waitFor(() => expect(mocks.getTrips).toHaveBeenCalled());
    expect(screen.queryByText('Wrap up Lisbon')).not.toBeInTheDocument();
  });
});
