/**
 * TripCompactHeader: the Chronicle's trip header, and the contrast with the
 * full hero a full-editor visit keeps.
 */
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TripCompactHeader, { TRIP_DETAILS_OPEN_KEY } from '../TripCompactHeader';
import TripHeroHeader from '../TripHeroHeader';
import type { Trip } from '../../../types/trip';
import type { TripTag } from '../../../types/tag';
import { installMemoryLocalStorage } from '../../../test/memoryStorage';

const coverMock = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock('../../../lib/tripCover', () => ({
  resolveTripCoverUrl: (...args: unknown[]) => coverMock.resolve(...args),
}));

vi.mock('../../../services/trip.service', () => ({
  default: { updateTrip: vi.fn().mockResolvedValue({}) },
}));

const trip: Trip = {
  id: 7,
  userId: 1,
  title: 'Kyoto in autumn',
  description: 'Temples and tea houses.',
  startDate: '2026-11-02T00:00:00.000Z',
  endDate: '2026-11-09T00:00:00.000Z',
  timezone: null,
  status: 'Planned',
  tripType: null,
  tripTypeEmoji: null,
  privacyLevel: 'Private',
  addToPlacesVisited: false,
  excludeFromAutoShare: false,
  archived: false,
  coverPhotoId: null,
  coverImagePath: null,
  coverImageThumbnailPath: null,
  bannerPhotoId: null,
  seriesId: null,
  seriesOrder: null,
  series: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const tags: TripTag[] = [{ id: 1, name: 'Food' }];

function wrap(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

function renderCompact(tripOverride: Trip = trip) {
  const props = {
    onManageTags: vi.fn(),
    onShare: vi.fn(),
    onDuplicate: vi.fn(),
  };
  wrap(
    <TripCompactHeader
      trip={tripOverride}
      tags={tags}
      checklists={[]}
      userTimezone="UTC"
      headerRef={createRef<HTMLDivElement>()}
      {...props}
    />
  );
  return props;
}

describe('TripCompactHeader', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    coverMock.resolve.mockReset();
    coverMock.resolve.mockResolvedValue({ url: null, blobUrl: null });
  });

  it('CHD-001: shows no cover when the trip has none, even with the details open', async () => {
    localStorage.setItem(TRIP_DETAILS_OPEN_KEY, '1');
    renderCompact();
    expect(await screen.findByText('Temples and tea houses.')).toBeInTheDocument();
    expect(screen.queryByTestId('trip-cover-thumbnail')).not.toBeInTheDocument();
    expect(screen.queryByTestId('trip-cover-full')).not.toBeInTheDocument();
  });

  it('CHD-002: shows the cover as a decorative thumbnail beside the title, and not in full while closed', async () => {
    coverMock.resolve.mockResolvedValue({ url: 'https://img.test/kyoto.jpg', blobUrl: null });
    renderCompact();
    const thumb = await screen.findByTestId('trip-cover-thumbnail');
    expect(thumb).toHaveAttribute('src', 'https://img.test/kyoto.jpg');
    expect(thumb).toHaveAttribute('alt', '');
    expect(screen.queryByTestId('trip-cover-full')).not.toBeInTheDocument();
  });

  it('CHD-003: shows the full cover at the top of Trip details', async () => {
    const user = userEvent.setup();
    coverMock.resolve.mockResolvedValue({ url: 'https://img.test/kyoto.jpg', blobUrl: null });
    renderCompact({ ...trip, description: null });
    await screen.findByTestId('trip-cover-thumbnail');
    await user.click(screen.getByRole('button', { name: 'Trip details' }));
    const full = await screen.findByTestId('trip-cover-full');
    expect(full).toHaveAttribute('src', 'https://img.test/kyoto.jpg');
    expect(full).toHaveAttribute('alt', '');
    const panel = document.getElementById('trip-details-panel');
    expect(panel?.firstElementChild).toBe(full);
  });

  it('shows title, status and dates, with the description tucked away', () => {
    renderCompact();

    expect(screen.getByRole('heading', { level: 1, name: 'Kyoto in autumn' })).toBeInTheDocument();
    expect(screen.getByText('Planned')).toBeInTheDocument();
    expect(screen.getByText(/Nov/)).toBeInTheDocument();
    expect(screen.queryByText('Temples and tea houses.')).not.toBeInTheDocument();
    expect(screen.queryByText('Food')).not.toBeInTheDocument();
  });

  it('opens and closes Trip details, and remembers the choice', async () => {
    const user = userEvent.setup();
    renderCompact();
    const toggle = screen.getByRole('button', { name: 'Trip details' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);
    expect(await screen.findByText('Temples and tea houses.')).toBeInTheDocument();
    expect(screen.getByText('Food')).toBeInTheDocument();
    expect(localStorage.getItem(TRIP_DETAILS_OPEN_KEY)).toBe('1');

    await user.click(toggle);
    expect(screen.queryByText('Temples and tea houses.')).not.toBeInTheDocument();
    expect(localStorage.getItem(TRIP_DETAILS_OPEN_KEY)).toBe('0');
  });

  it('starts open when the device remembers it', async () => {
    localStorage.setItem(TRIP_DETAILS_OPEN_KEY, '1');
    renderCompact();
    expect(await screen.findByText('Temples and tea houses.')).toBeInTheDocument();
  });

  it('keeps Share and Edit trip visible and puts the rest in one menu, once each', async () => {
    const user = userEvent.setup();
    const props = renderCompact();

    await user.click(screen.getByRole('button', { name: 'Share trip' }));
    expect(props.onShare).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Edit trip' })).toHaveAttribute('href', '/trips/7/edit');

    await user.click(screen.getByRole('button', { name: 'More trip actions' }));
    const menu = screen.getByRole('menu');
    const labels = within(menu).getAllByRole('menuitem').map((el) => el.textContent?.trim());
    expect(labels).toEqual([
      'Manage tags (1)',
      'Import PDF',
      'Import CSV',
      'Offline copy',
      'Duplicate trip',
      'Archive trip',
    ]);
    expect(screen.getAllByText(/^Duplicate/)).toHaveLength(1);

    await user.click(within(menu).getByRole('menuitem', { name: 'Duplicate trip' }));
    expect(props.onDuplicate).toHaveBeenCalledTimes(1);
  });

  it('keeps the dialog open after the menu closes', async () => {
    const user = userEvent.setup();
    renderCompact();
    await user.click(screen.getByRole('button', { name: 'More trip actions' }));
    await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Import CSV' }));

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(await screen.findByText('What are you importing?')).toBeInTheDocument();
  });

  it('has no trip layout choice', async () => {
    const user = userEvent.setup();
    renderCompact();
    await user.click(screen.getByRole('button', { name: 'More trip actions' }));
    expect(screen.queryByRole('group', { name: 'Trip layout' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument();
  });

  it('shows the Offline badge only when the trip has an offline copy', async () => {
    const { offlineDownloadService } = await import('../../../services/offlineDownload.service');
    const spy = vi.spyOn(offlineDownloadService, 'getOfflineStatus').mockResolvedValue('downloaded');
    try {
      renderCompact();
      expect(await screen.findByText('Offline')).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('TripHeroHeader (full-editor visits)', () => {
  it('still shows the description inline, with no Trip details disclosure', async () => {
    wrap(
      <TripHeroHeader
        trip={trip}
        tags={tags}
        checklists={[]}
        userTimezone="UTC"
        headerRef={createRef<HTMLDivElement>()}
        onManageTags={vi.fn()}
        onShare={vi.fn()}
        onDuplicate={vi.fn()}
      />
    );
    expect(await screen.findByText('Temples and tea houses.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trip details' })).not.toBeInTheDocument();
  });
});
