/**
 * CompanionsPage: Edit opens the form in a dialog, so it is on screen wherever the page is scrolled.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CompanionsPage from '../../pages/CompanionsPage';
import companionService from '../../services/companion.service';

vi.mock('../../services/companion.service', () => {
  const svc = {
    getCompanionsByUser: vi.fn(),
    updateCompanion: vi.fn(),
    deleteCompanion: vi.fn(),
  };
  return { default: svc, companionService: svc };
});
vi.mock('../../services/immich.service', () => ({
  default: { getAssets: vi.fn().mockRejectedValue(new Error('off')) },
}));
vi.mock('../../services/trip.service', () => ({ default: { getTrips: vi.fn() } }));
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
}));

const companions = [
  { id: 1, name: 'Zed', isMyself: false, email: 'zed@example.com', _count: { tripAssignments: 0 } },
];

function renderPage(client = new QueryClient()) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CompanionsPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('CompanionsPage edit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(companionService.getCompanionsByUser).mockResolvedValue(companions as never);
  });

  it('opens a prefilled dialog from Edit', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Actions for Zed' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Edit companion');
    expect(screen.getByLabelText('Name *')).toHaveValue('Zed');
  });

  it('invalidates the companion dossiers after saving an edit', async () => {
    const user = userEvent.setup();
    const client = new QueryClient();
    const spy = vi.spyOn(client, 'invalidateQueries');
    vi.mocked(companionService.updateCompanion).mockResolvedValue(companions[0] as never);
    renderPage(client);

    await user.click(await screen.findByRole('button', { name: 'Actions for Zed' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    await user.click(await screen.findByRole('button', { name: 'Update companion' }));

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith({ queryKey: ['companion-dossier'] })
    );
  });

  it('invalidates the companion dossiers after deleting a companion', async () => {
    const user = userEvent.setup();
    const client = new QueryClient();
    const spy = vi.spyOn(client, 'invalidateQueries');
    vi.mocked(companionService.deleteCompanion).mockResolvedValue(undefined as never);
    renderPage(client);

    await user.click(await screen.findByRole('button', { name: 'Actions for Zed' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    await user.click(await screen.findByRole('button', { name: 'Delete companion' }));

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith({ queryKey: ['companion-dossier'] })
    );
  });
});
