/**
 * Trip form validation focus tests
 *
 * Test cases:
 * - TFP-001: a failed submit focuses the title field and scrolls it into view
 * - TFP-002: an end date before the start date focuses the end date field
 * - TFP-003: the trip currency is saved on a new trip, and null when left blank
 * - TFP-004: a user who hides costs is not asked for a currency, and saving keeps the stored one
 * - TFP-010..016: linking the companion pre-selected with ?companionId=
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import TripFormPage from './TripFormPage';
import tripService from '../services/trip.service';
import { useAuthStore } from '../store/authStore';
import companionService from '../services/companion.service';

vi.mock('../services/trip.service', () => ({
  default: { createTrip: vi.fn(), updateTrip: vi.fn(), getTripById: vi.fn() },
}));
vi.mock('../services/user.service', () => ({
  default: {
    getMe: vi.fn(async () => ({ tripTypes: [] })),
    getTravelPartnerSettings: vi.fn(async () => null),
  },
}));
vi.mock('../services/share.service', () => ({ default: {} }));
vi.mock('../services/companion.service', () => ({
  default: { getCompanionById: vi.fn(), linkCompanionToTrip: vi.fn() },
}));
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('../components/MarkdownEditor', () => ({ default: () => <div /> }));
vi.mock('../components/TripCoverImageField', () => ({ default: () => <div /> }));
vi.mock('../components/TripLanguageSelector', () => ({ default: () => <div /> }));

function renderForm(entry = '/trips/new', client = new QueryClient()) {
  const router = createMemoryRouter(
    [
      { path: '/trips/new', element: <TripFormPage /> },
      { path: '/trips', element: <div>Trips page</div> },
      { path: '/trips/:id/edit', element: <TripFormPage /> },
      { path: '/trips/:id', element: <div>Trip page</div> },
    ],
    { initialEntries: [entry] }
  );
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

describe('TripFormPage validation focus', () => {
  const scrollIntoView = vi.fn();

  beforeEach(() => {
    scrollIntoView.mockClear();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  it('TFP-001: focuses and scrolls to the title when it is empty', async () => {
    renderForm();
    const form = (await screen.findByLabelText(/^Title/)).closest('form') as HTMLFormElement;
    fireEvent.submit(form);

    const title = screen.getByLabelText(/^Title/);
    await waitFor(() => expect(title).toHaveFocus());
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    expect(screen.getByText('Title is required')).toBeInTheDocument();
  });

  it('TFP-002: focuses the end date when it precedes the start date', async () => {
    renderForm();
    fireEvent.change(await screen.findByLabelText(/^Title/), { target: { value: 'Trip' } });
    fireEvent.change(await screen.findByLabelText(/Start Date/i), { target: { value: '2027-05-10' } });
    fireEvent.change(screen.getByLabelText(/End Date/i), { target: { value: '2027-05-01' } });
    fireEvent.submit(screen.getByLabelText(/^Title/).closest('form') as HTMLFormElement);

    await waitFor(() => expect(screen.getByLabelText(/End Date/i)).toHaveFocus());
    expect(scrollIntoView).toHaveBeenCalled();
  });
});

describe('TripFormPage pre-selected companion', () => {
  const elena = { id: 7, name: 'Elena', isMyself: false };

  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    vi.mocked(tripService.createTrip).mockResolvedValue({ id: 55 } as never);
    vi.mocked(companionService.linkCompanionToTrip).mockResolvedValue(undefined as never);
  });

  async function fillAndSave() {
    fireEvent.change(await screen.findByLabelText(/^Title/), { target: { value: 'Lisbon' } });
    fireEvent.submit(screen.getByLabelText(/^Title/).closest('form') as HTMLFormElement);
  }

  it('TFP-010: links the companion once the lookup has finished', async () => {
    vi.mocked(companionService.getCompanionById).mockResolvedValue(elena as never);
    renderForm('/trips/new?companionId=7');
    expect(await screen.findByText('Elena')).toBeInTheDocument();

    await fillAndSave();

    await waitFor(() => expect(companionService.linkCompanionToTrip).toHaveBeenCalledWith(55, 7));
    expect(toast.success).toHaveBeenCalledWith('Trip created');
    expect(await screen.findByText('Trip page')).toBeInTheDocument();
  });

  it('TFP-011: skips the link and the banner for your own companion', async () => {
    vi.mocked(companionService.getCompanionById).mockResolvedValue({
      ...elena,
      id: 3,
      name: 'Me',
      isMyself: true,
    } as never);
    renderForm('/trips/new?companionId=3');
    await waitFor(() => expect(companionService.getCompanionById).toHaveBeenCalled());
    expect(screen.queryByText(/Creating trip with/)).not.toBeInTheDocument();

    await fillAndSave();

    expect(await screen.findByText('Trip page')).toBeInTheDocument();
    expect(companionService.linkCompanionToTrip).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Trip created');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('TFP-012: waits for a pending lookup before deciding whether to link', async () => {
    let resolveLookup: (value: unknown) => void = () => {};
    vi.mocked(companionService.getCompanionById).mockReturnValue(
      new Promise((resolve) => {
        resolveLookup = resolve;
      }) as never
    );
    renderForm('/trips/new?companionId=7');

    await fillAndSave();
    await waitFor(() => expect(tripService.createTrip).toHaveBeenCalled());
    expect(companionService.linkCompanionToTrip).not.toHaveBeenCalled();

    resolveLookup(elena);
    await waitFor(() => expect(companionService.linkCompanionToTrip).toHaveBeenCalledWith(55, 7));
  });

  it('TFP-013: does not link your own companion when the lookup is still pending at save', async () => {
    let resolveLookup: (value: unknown) => void = () => {};
    vi.mocked(companionService.getCompanionById).mockReturnValue(
      new Promise((resolve) => {
        resolveLookup = resolve;
      }) as never
    );
    renderForm('/trips/new?companionId=3');

    await fillAndSave();
    await waitFor(() => expect(tripService.createTrip).toHaveBeenCalled());
    resolveLookup({ ...elena, id: 3, isMyself: true });

    expect(await screen.findByText('Trip page')).toBeInTheDocument();
    expect(companionService.linkCompanionToTrip).not.toHaveBeenCalled();
  });

  it('TFP-014: still links by id when the lookup failed', async () => {
    vi.mocked(companionService.getCompanionById).mockRejectedValue(new Error('Network Error'));
    renderForm('/trips/new?companionId=7');
    await waitFor(() => expect(companionService.getCompanionById).toHaveBeenCalled());

    await fillAndSave();

    await waitFor(() => expect(companionService.linkCompanionToTrip).toHaveBeenCalledWith(55, 7));
    expect(await screen.findByText('Trip page')).toBeInTheDocument();
  });

  it('TFP-015: does not link after the banner was dismissed', async () => {
    vi.mocked(companionService.getCompanionById).mockResolvedValue(elena as never);
    renderForm('/trips/new?companionId=7');
    fireEvent.click(await screen.findByRole('button', { name: "Don't link companion" }));

    await fillAndSave();

    expect(await screen.findByText('Trip page')).toBeInTheDocument();
    expect(companionService.linkCompanionToTrip).not.toHaveBeenCalled();
  });

  it('TFP-016: tells the user what to do next when the link fails, and still opens the trip', async () => {
    vi.mocked(companionService.getCompanionById).mockResolvedValue(elena as never);
    vi.mocked(companionService.linkCompanionToTrip).mockRejectedValue(new Error('boom'));
    renderForm('/trips/new?companionId=7');
    expect(await screen.findByText('Elena')).toBeInTheDocument();

    await fillAndSave();

    expect(await screen.findByText('Trip page')).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("couldn't add your companion"));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("trip's companions"));
  });

  it('TFP-017: creates one trip when the form is submitted twice quickly', async () => {
    vi.mocked(companionService.getCompanionById).mockResolvedValue(elena as never);
    let resolveCreate: (value: unknown) => void = () => {};
    vi.mocked(tripService.createTrip).mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }) as never
    );
    renderForm('/trips/new?companionId=7');
    fireEvent.change(await screen.findByLabelText(/^Title/), { target: { value: 'Lisbon' } });
    const form = screen.getByLabelText(/^Title/).closest('form') as HTMLFormElement;

    fireEvent.submit(form);
    fireEvent.submit(form);
    resolveCreate({ id: 55 });

    expect(await screen.findByText('Trip page')).toBeInTheDocument();
    expect(tripService.createTrip).toHaveBeenCalledTimes(1);
  });
});

describe('TripFormPage trip currency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(tripService.createTrip).mockResolvedValue({ id: 55 } as never);
  });

  it('TFP-004: keeps the stored currency when costs are hidden', async () => {
    useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null, showBudget: false } });
    vi.mocked(tripService.getTripById).mockResolvedValue({ id: 7, title: 'Spain', status: 'Planning', privacyLevel: 'Private', defaultCurrency: 'EUR' } as never);
    try {
      renderForm('/trips/7/edit');
      await waitFor(() => expect(screen.getByLabelText(/^Title/)).toHaveValue('Spain'));
      expect(screen.queryByLabelText('Trip currency')).not.toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Spain again' } });
      fireEvent.submit(screen.getByLabelText(/^Title/).closest('form')!);
      await waitFor(() =>
        expect(tripService.updateTrip).toHaveBeenCalledWith(7, expect.objectContaining({ title: 'Spain again', defaultCurrency: 'EUR' }))
      );
    } finally {
      useAuthStore.setState({ user: null });
    }
  });

  it('TFP-003: saves the chosen currency, and null when left blank', async () => {
    const { unmount } = renderForm();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Spain' } });
    fireEvent.click(screen.getByRole('button', { name: /more|optional/i }));
    fireEvent.change(screen.getByLabelText('Trip currency'), { target: { value: 'EUR' } });
    fireEvent.submit(screen.getByLabelText(/^Title/).closest('form')!);
    await waitFor(() =>
      expect(tripService.createTrip).toHaveBeenCalledWith(expect.objectContaining({ defaultCurrency: 'EUR' }))
    );
    unmount();

    vi.mocked(tripService.createTrip).mockClear();
    renderForm();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Spain' } });
    fireEvent.submit(screen.getByLabelText(/^Title/).closest('form')!);
    await waitFor(() =>
      expect(tripService.createTrip).toHaveBeenCalledWith(expect.objectContaining({ defaultCurrency: null }))
    );
  });

  it('TFP-016: collapses optional sections on create and reveals Details and Planning defaults on toggle', () => {
    renderForm();
    expect(screen.getByRole('heading', { name: 'Basics' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Details' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Planning defaults' })).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: /add description, currency and more/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', 'trip-optional-fields');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: 'Details' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Planning defaults' })).toBeInTheDocument();
  });
});
