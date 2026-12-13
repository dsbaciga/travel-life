/**
 * PlaceFormModal: the map search comes first and fills in the name.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { mockLocation } from '../../../test/fixtures';

const mocks = vi.hoisted(() => ({ create: vi.fn(), searchPlaces: vi.fn() }));

vi.mock('../../../services/location.service', () => ({
  default: { getCategories: vi.fn(async () => []), createLocation: mocks.create },
}));
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  TileLayer: () => null,
  Marker: () => null,
  useMapEvents: () => null,
  useMap: () => ({}),
}));
vi.mock('../../../utils/mapUtils', () => ({}));
vi.mock('../../map/MapUnmountGuard', () => ({ default: () => null }));
vi.mock('../../../hooks/useMapTiles', () => ({
  useMapTiles: () => ({ url: 'tiles', attribution: '', maxZoom: 18 }),
}));
vi.mock('../../../services/geocoding.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/geocoding.service')>();
  return { ...actual, default: { searchPlaces: mocks.searchPlaces, reverseGeocode: vi.fn() } };
});
vi.mock('../../MarkdownEditor', () => ({ default: () => <div /> }));

import PlaceFormModal from '../PlaceFormModal';

const result = {
  place_id: 1,
  display_name: 'Prado Museum, Madrid, Spain',
  lat: '40.4138',
  lon: '-3.6921',
};

function renderModal() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlaceFormModal tripId={1} isOpen place={null} onClose={vi.fn()} />
    </QueryClientProvider>
  );
  return {
    search: screen.getByPlaceholderText(/Search for a place/),
    name: screen.getByLabelText('Name *'),
  };
}

describe('PlaceFormModal search first', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.searchPlaces.mockResolvedValue([result]);
    mocks.create.mockResolvedValue({ ...mockLocation });
  });

  it('puts the map search before the name and starts there', async () => {
    const { search, name } = renderModal();
    expect(search.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await waitFor(() => expect(search).toHaveFocus());
  });

  it('fills in the name from the picked result without saving', async () => {
    const user = userEvent.setup();
    const { search, name } = renderModal();
    await user.type(search, 'Prado');
    await user.click(await screen.findByRole('button', { name: /Prado Museum/ }));
    expect(name).toHaveValue('Prado Museum');
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('keeps a name the user typed', async () => {
    const user = userEvent.setup();
    const { search, name } = renderModal();
    await user.type(name, 'Our museum day');
    await user.type(search, 'Prado');
    await user.click(await screen.findByRole('button', { name: /Prado Museum/ }));
    expect(name).toHaveValue('Our museum day');
  });

  it('does not save when Enter is pressed in the search box', async () => {
    const user = userEvent.setup();
    const { search, name } = renderModal();
    await user.type(name, 'Prado');
    await user.type(search, 'Prado{Enter}');
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
