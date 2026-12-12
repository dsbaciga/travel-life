import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ShareTripModal from '../ShareTripModal';

const h = vi.hoisted(() => ({ getPermissionLevel: vi.fn(), getTripById: vi.fn() }));

vi.mock('../../../services/collaboration.service', () => ({
  default: { getPermissionLevel: h.getPermissionLevel },
}));
vi.mock('../../../services/trip.service', () => ({ default: { getTripById: h.getTripById } }));
vi.mock('../../../services/share.service', () => ({ default: {} }));
vi.mock('../../CollaboratorsManager', () => ({ default: () => <div>collaborators</div> }));

function renderModal() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ShareTripModal isOpen tripId={9} tripTitle="Lisbon" onClose={() => {}} />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  h.getPermissionLevel.mockReset();
  h.getTripById.mockReset().mockResolvedValue({ id: 9, shareEnabled: false, shareToken: null });
});

describe('ShareTripModal', () => {
  it('shows People and Public link sections to the owner', async () => {
    h.getPermissionLevel.mockResolvedValue({ isOwner: true, permissionLevel: 'admin' });
    renderModal();
    expect(await screen.findByRole('heading', { name: 'Public link' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'People' })).toBeInTheDocument();
  });

  it('hides the public link controls from a collaborator, even an admin', async () => {
    h.getPermissionLevel.mockResolvedValue({ isOwner: false, permissionLevel: 'admin' });
    renderModal();
    expect(await screen.findByRole('heading', { name: 'People' })).toBeInTheDocument();
    await waitFor(() => expect(h.getPermissionLevel).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Public link' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create public link' })).toBeNull();
    expect(h.getTripById).not.toHaveBeenCalled();
  });
});
