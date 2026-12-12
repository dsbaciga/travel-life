/**
 * TripHeaderActions: the phone overflow menu.
 *
 * - THA-001: Import booking opens the Add anything sheet with this trip picked
 * - THA-002: CSV import dialog stays open after the overflow menu closes
 * - THA-003: Offline copy dialog stays open after the overflow menu closes
 * - THA-004: a view-only member does not get Edit trip
 * - Running callbacks, archiving, and edge-aware alignment
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TripHeaderActions from '../TripHeaderActions';
import tripService from '../../services/trip.service';
import { useAddAnythingStore } from '../../store/addAnythingStore';

const access = vi.hoisted(() => ({ canEdit: true, isOwner: true }));
vi.mock('../../hooks/useTripEditAccess', () => ({
  useTripEditAccess: () => ({ canEdit: access.canEdit, isOwner: access.isOwner, isLoading: false }),
}));

vi.mock('../../services/trip.service', () => ({
  default: { updateTrip: vi.fn().mockResolvedValue({}) },
}));

vi.mock('../../services/offlineDownload.service', () => ({
  offlineDownloadService: {
    getOfflineStatus: vi.fn().mockResolvedValue('not-downloaded'),
    estimateDownloadSize: vi.fn().mockResolvedValue({
      metadataSize: 1024,
      thumbnailSize: 2048,
      fullPhotoSize: 4096,
      mapTilesSize: 512,
      totalSize: 7680,
      photoCount: 2,
      locationCount: 0,
      locations: [],
    }),
    getStorageUsage: vi.fn().mockResolvedValue({
      used: 1024,
      quota: 1024 * 1024,
      percentUsed: 0.1,
    }),
    downloadTripForOffline: vi.fn().mockResolvedValue(undefined),
    cancelDownload: vi.fn(),
    removeOfflineTrip: vi.fn().mockResolvedValue(undefined),
  },
}));

const renderActions = (overrides: Partial<React.ComponentProps<typeof TripHeaderActions>> = {}) => {
  const props = {
    tripId: 7,
    tripTitle: 'Kyoto in autumn',
    tagsCount: 2,
    onManageTags: vi.fn(),
    onShare: vi.fn(),
    onDuplicate: vi.fn(),
    ...overrides,
  };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <TripHeaderActions {...props} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return props;
};

describe('TripHeaderActions phone menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.canEdit = true;
    access.isOwner = true;
  });

  it('THA-004: a view-only member does not get Edit trip in the menu', async () => {
    const user = userEvent.setup();
    renderActions();
    await user.click(screen.getByRole('button', { name: 'Trip actions' }));
    expect(screen.getByRole('menuitem', { name: 'Edit trip' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trip actions' }));
    cleanup();

    access.canEdit = false;
    renderActions();
    await user.click(screen.getByRole('button', { name: 'Trip actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Edit trip' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Offline copy' })).toBeInTheDocument();
  });

  it('THA-005: a collaborator does not get Import booking (the server takes imports for owned trips only)', async () => {
    const user = userEvent.setup();
    access.isOwner = false;
    renderActions();
    await user.click(screen.getByRole('button', { name: 'Trip actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Import booking' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Import CSV' })).toBeInTheDocument();
  });

  it('THA-001: Import booking opens the Add anything sheet with this trip picked', async () => {
    const user = userEvent.setup();
    useAddAnythingStore.setState({ isOpen: false, prefill: null });
    renderActions();

    await user.click(screen.getByRole('button', { name: 'Trip actions' }));
    await user.click(within(screen.getByRole('menu'), 'Import booking'));

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(useAddAnythingStore.getState().isOpen).toBe(true);
    expect(useAddAnythingStore.getState().prefill).toEqual({ tripId: expect.any(Number) });
  });

  it('THA-002: opens the CSV import dialog and keeps it open after the menu closes', async () => {
    const user = userEvent.setup();
    renderActions();

    await user.click(screen.getByRole('button', { name: 'Trip actions' }));
    await user.click(within(screen.getByRole('menu'), 'Import CSV'));

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(await screen.findByText('What are you importing?')).toBeInTheDocument();
  });

  it('THA-003: opens the Offline copy dialog and keeps it open after the menu closes', async () => {
    const user = userEvent.setup();
    renderActions();

    await user.click(screen.getByRole('button', { name: 'Trip actions' }));
    await user.click(within(screen.getByRole('menu'), 'Offline copy'));

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(await screen.findByText('Download for offline use')).toBeInTheDocument();
    expect(screen.getByText(/Prepare "Kyoto in autumn" for offline access/)).toBeInTheDocument();
  });

  it('runs the other menu actions and closes the menu', async () => {
    const user = userEvent.setup();
    const props = renderActions();

    await user.click(screen.getByRole('button', { name: 'Trip actions' }));
    await user.click(within(screen.getByRole('menu'), 'Duplicate trip'));

    expect(props.onDuplicate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('archives the trip from the menu', async () => {
    const user = userEvent.setup();
    renderActions({ archived: false });

    await user.click(screen.getByRole('button', { name: 'Trip actions' }));
    await user.click(within(screen.getByRole('menu'), 'Archive trip'));

    expect(tripService.updateTrip).toHaveBeenCalledWith(7, { archived: true });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('unarchives an archived trip from the menu', async () => {
    const user = userEvent.setup();
    renderActions({ archived: true });

    await user.click(screen.getByRole('button', { name: 'Trip actions' }));
    await user.click(within(screen.getByRole('menu'), 'Unarchive trip'));

    expect(tripService.updateTrip).toHaveBeenCalledWith(7, { archived: false });
  });

  // The header wraps on phones, putting the trigger at the left edge; a menu
  // hung from its right edge then opened off screen.
  it.each([
    { left: 16, expected: 'left-0' },
    { left: 300, expected: 'right-0' },
  ])('opens toward the screen when the trigger sits at x=$left', async ({ left, expected }) => {
    const user = userEvent.setup();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    renderActions();
    const trigger = screen.getByRole('button', { name: 'Trip actions' });
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({ left, width: 44 } as DOMRect);

    await user.click(trigger);

    expect(screen.getByRole('menu')).toHaveClass(expected);
  });
});

/** The item with this text inside the phone menu (the inline buttons repeat the labels). */
function within(menu: HTMLElement, text: string): HTMLElement {
  const match = Array.from(menu.querySelectorAll<HTMLElement>('button, a')).find((el) =>
    el.textContent?.trim().startsWith(text)
  );
  if (!match) throw new Error(`No menu item "${text}"`);
  return match;
}
