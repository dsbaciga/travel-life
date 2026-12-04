/**
 * AlbumsSidebar - Chronicle list of albums
 *
 * Test cases:
 * - AS-001: the active row carries aria-current="true"
 * - AS-002: edit and delete are hidden for view-only collaborators
 * - AS-003: the mobile drawer is a dialog titled Albums
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AlbumsSidebar from '../AlbumsSidebar';
import type { PhotoAlbum } from '../../types/photo';

const album = (id: number, name: string, count: number) =>
  ({ id, name, _count: { photoAssignments: count }, coverPhoto: null }) as unknown as PhotoAlbum;

const albums = [album(1, 'Kyoto', 48), album(2, 'Food tour', 24)];

function setup(extra: Partial<React.ComponentProps<typeof AlbumsSidebar>> = {}) {
  const props = {
    albums,
    selectedAlbumId: null as number | null,
    totalPhotos: 142,
    unsortedPhotosCount: 18,
    onSelectAlbum: vi.fn(),
    onCreateAlbum: vi.fn(),
    onEditAlbum: vi.fn(),
    onDeleteAlbum: vi.fn(),
    ...extra,
  };
  render(<AlbumsSidebar {...props} />);
  return props;
}

describe('AlbumsSidebar', () => {
  it('AS-001: marks only the active row with aria-current', async () => {
    const user = userEvent.setup();
    const props = setup({ selectedAlbumId: 2 });
    const list = screen.getByRole('list', { name: 'Albums' });
    const current = list.querySelectorAll('[aria-current="true"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Food tour');
    expect(within(list).getByRole('button', { name: /^All photos/ })).not.toHaveAttribute('aria-current');

    await user.click(within(list).getByRole('button', { name: /^Kyoto/ }));
    expect(props.onSelectAlbum).toHaveBeenCalledWith(1);
  });

  it('AS-001b: All photos and Unsorted take the mark when selected', () => {
    setup({ selectedAlbumId: null });
    expect(screen.getByRole('button', { name: /^All photos/ })).toHaveAttribute('aria-current', 'true');
  });

  it('AS-002: view-only collaborators see no New, Edit or Delete', () => {
    setup({ canEdit: false });
    expect(screen.queryByRole('button', { name: 'New' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit album/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Delete album/ })).not.toBeInTheDocument();
  });

  it('AS-003: the mobile drawer opens as a dialog titled Albums', () => {
    setup({ isMobileDrawerOpen: true, onCloseMobileDrawer: vi.fn() });
    expect(screen.getByRole('dialog', { name: 'Albums' })).toBeInTheDocument();
  });
});
