import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { mockLocation } from '../../../test/fixtures';

const mocks = vi.hoisted(() => ({ update: vi.fn(), create: vi.fn() }));

vi.mock('../../../services/location.service', () => ({
  default: {
    getCategories: vi.fn(async () => []),
    updateLocation: mocks.update,
    createLocation: mocks.create,
  },
}));
vi.mock('../../LocationSearchMap', () => ({ default: () => <div /> }));
vi.mock('../../MarkdownEditor', () => ({ default: () => <div /> }));

import PlaceFormModal from '../PlaceFormModal';

function renderModal(rating: number | null) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <PlaceFormModal tripId={1} isOpen place={{ ...mockLocation, rating }} onClose={vi.fn()} />
    </QueryClientProvider>
  );
}

describe('PlaceFormModal rating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockResolvedValue({ ...mockLocation });
  });

  it('sets a rating and says who can see it', async () => {
    renderModal(null);
    expect(screen.getByText(/Everyone on this trip can see it/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: '4 stars' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save place' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalled());
    expect(mocks.update.mock.calls[0][1]).toMatchObject({ rating: 4 });
  });

  it('clears a rating by sending null', async () => {
    renderModal(3);
    expect(screen.getByRole('radio', { name: '3 stars' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Clear rating' }));
    expect(screen.queryByRole('button', { name: 'Clear rating' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save place' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalled());
    expect(mocks.update.mock.calls[0][1]).toMatchObject({ rating: null });
  });
});
