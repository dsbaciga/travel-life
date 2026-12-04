/**
 * TripCompactHeader: the Chronicle's trip header, and the contrast with the
 * full hero the Tabs and Sidebar layouts keep.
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

function renderCompact() {
  const props = {
    onSelectLayout: vi.fn(),
    onManageTags: vi.fn(),
    onShare: vi.fn(),
    onDuplicate: vi.fn(),
  };
  wrap(
    <TripCompactHeader
      trip={trip}
      tags={tags}
      checklists={[]}
      userTimezone="UTC"
      headerRef={createRef<HTMLDivElement>()}
      activeLayout="chronicle"
      {...props}
    />
  );
  return props;
}

describe('TripCompactHeader', () => {
  beforeEach(() => installMemoryLocalStorage());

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

  it('offers the layout choices, passing the chosen layout on', async () => {
    const user = userEvent.setup();
    const props = renderCompact();
    await user.click(screen.getByRole('button', { name: 'More trip actions' }));

    const group = within(screen.getByRole('menu')).getByRole('group', { name: 'Trip layout' });
    expect(within(group).getByRole('menuitemradio', { name: 'Chronicle' })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(group).getByRole('menuitemradio', { name: 'Tabs' }));
    expect(props.onSelectLayout).toHaveBeenCalledWith('tabs');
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

describe('TripHeroHeader (Tabs and Sidebar layouts)', () => {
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
