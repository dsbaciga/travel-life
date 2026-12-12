import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import FromYourRouteCard from '../FromYourRouteCard';
import { useAuthStore } from '../../../store/authStore';
import { routeDismissalsKey, stopHintId } from '../../../utils/routeHints';
import { installMemoryLocalStorage } from '../../../test/memoryStorage';

const mocks = vi.hoisted(() => ({
  getVisits: vi.fn(),
  deleteActivity: vi.fn(),
  reverseGeocode: vi.fn(),
  getCollaborators: vi.fn(),
  canEdit: { value: true },
}));

vi.mock('../../../services/tripTrack.service', () => ({ default: { getVisits: mocks.getVisits } }));
vi.mock('../../../services/collaboration.service', () => ({
  default: { getCollaborators: mocks.getCollaborators },
}));
vi.mock('../../../services/activity.service', () => ({ default: { deleteActivity: mocks.deleteActivity } }));
vi.mock('../../../services/geocoding.service', () => ({
  default: { reverseGeocode: mocks.reverseGeocode },
  cityFromGeocode: () => 'Paris',
  countryCodeFromGeocode: () => 'FR',
}));
vi.mock('../../../hooks/useTripEditAccess', () => ({
  useTripEditAccess: () => ({ canEdit: mocks.canEdit.value, isLoading: false }),
}));
vi.mock('../../cities/PlaceFormModal', () => ({
  default: (props: { isOpen: boolean; initial?: { name?: string; latitude: number } }) =>
    props.isOpen ? <div data-testid="place-form">{props.initial?.name}</div> : null,
}));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

const STOP = {
  latitude: 48.85,
  longitude: 2.35,
  startedAt: '2027-03-14T12:00:00.000Z',
  endedAt: '2027-03-14T13:20:00.000Z',
  durationMinutes: 80,
};

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <FromYourRouteCard tripId={10} dayKey="2027-03-14" tripTimezone="Europe/Paris" />
    </QueryClientProvider>
  );
}

describe('FromYourRouteCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installMemoryLocalStorage();
    mocks.canEdit.value = true;
    mocks.getCollaborators.mockResolvedValue({ owner: null, collaborators: [{ id: 1 }] });
    useAuthStore.setState({ user: { id: 7 } } as never);
    mocks.getVisits.mockResolvedValue({
      date: '2027-03-14',
      timezone: 'Europe/Paris',
      coverage: { fraction: 0.9, good: true },
      skipped: [{ id: 5, name: 'Louvre' }],
      stops: [STOP],
    });
  });

  it('lists skipped items and unlogged stops', async () => {
    setup();
    expect(await screen.findByText('Louvre')).toBeInTheDocument();
    expect(screen.getByText(/Stopped here for 1 h 20 min\. Add it\?/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yes, skipped' })).toBeInTheDocument();
  });

  it('renders nothing for a view-only collaborator and does not ask the server', () => {
    mocks.canEdit.value = false;
    setup();
    expect(screen.queryByTestId('from-your-route')).not.toBeInTheDocument();
    expect(mocks.getVisits).not.toHaveBeenCalled();
  });

  it('renders nothing when there is nothing to say', async () => {
    mocks.getVisits.mockResolvedValue({
      date: '2027-03-14',
      timezone: 'Europe/Paris',
      coverage: { fraction: 0.2, good: false },
      skipped: [],
      stops: [],
    });
    setup();
    await waitFor(() => expect(mocks.getVisits).toHaveBeenCalled());
    expect(screen.queryByTestId('from-your-route')).not.toBeInTheDocument();
  });

  it('"I was there" hides the item and remembers it for this trip and user', async () => {
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'I was there' }));
    expect(screen.queryByText('Louvre')).not.toBeInTheDocument();
    expect(localStorage.getItem(routeDismissalsKey(10, 7))).toContain('skipped:2027-03-14:5');
  });

  it('a remembered dismissal stays hidden on the next visit', async () => {
    localStorage.setItem(routeDismissalsKey(10, 7), JSON.stringify([stopHintId('2027-03-14', STOP)]));
    setup();
    await screen.findByText('Louvre');
    expect(screen.queryByText(/Stopped here/)).not.toBeInTheDocument();
  });

  it('"Yes, skipped" deletes only after confirming', async () => {
    mocks.deleteActivity.mockResolvedValue(undefined);
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, skipped' }));
    expect(mocks.deleteActivity).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mocks.deleteActivity).toHaveBeenCalledWith(5));
  });

  it('the confirmation says the delete is for everyone when the trip has other members', async () => {
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, skipped' }));
    expect(await screen.findByText(/removes it for everyone on the trip/)).toBeInTheDocument();
    expect(screen.getByText(/can't be undone/)).toBeInTheDocument();
  });

  it('a solo trip keeps the plain wording', async () => {
    mocks.getCollaborators.mockResolvedValue({ owner: null, collaborators: [] });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, skipped' }));
    expect(await screen.findByText(/can't be undone/)).toBeInTheDocument();
    expect(screen.queryByText(/everyone on the trip/)).not.toBeInTheDocument();
  });

  it('cancelling the confirmation deletes nothing', async () => {
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, skipped' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(mocks.deleteActivity).not.toHaveBeenCalled();
  });

  it('"Add" opens the place form with the spot and the geocoded name', async () => {
    mocks.reverseGeocode.mockResolvedValue({ display_name: 'Cafe de Flore, Paris, France' });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Add' }));
    expect(await screen.findByTestId('place-form')).toHaveTextContent('Cafe de Flore');
    expect(mocks.reverseGeocode).toHaveBeenCalledWith(48.85, 2.35);
  });

  it('"Add" still opens the form when the geocoder has no answer', async () => {
    mocks.reverseGeocode.mockResolvedValue(null);
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Add' }));
    expect(await screen.findByTestId('place-form')).toBeInTheDocument();
  });
});
