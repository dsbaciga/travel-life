/**
 * Share target landing page
 *
 * - STP-001: Under StrictMode the stash is read once and the sheet opens with it
 * - STP-002: A missing stash says it expired and offers Add
 */
import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

// A fake Cache Storage that, like the real stash, loses an entry once it is read and deleted.
const store = new Map<string, Response>();
const open = vi.fn();
vi.stubGlobal('caches', {
  open: async () => {
    open();
    return {
      match: async (url: string) => store.get(url)?.clone(),
      delete: async (url: string) => store.delete(url),
    };
  },
});
vi.mock('../../utils/shareStashClient', async () => {
  const actual = await vi.importActual<typeof import('../../utils/shareStashClient')>('../../utils/shareStashClient');
  return { ...actual, purgeExpiredShares: vi.fn() };
});

import ShareTargetPage from '../ShareTargetPage';
import { useAddAnythingStore } from '../../store/addAnythingStore';
import { useAuthStore } from '../../store/authStore';

const ID = '123e4567-e89b-12d3-a456-426614174000';
const ID2 = '123e4567-e89b-12d3-a456-426614174001';

function renderPage(id: string) {
  return render(
    <StrictMode>
      <MemoryRouter initialEntries={[`/share-target?id=${id}`]}>
        <ShareTargetPage />
      </MemoryRouter>
    </StrictMode>
  );
}

beforeEach(() => {
  store.clear();
  open.mockClear();
  useAddAnythingStore.setState({ isOpen: false, prefill: null });
  useAuthStore.setState({ isAuthenticated: true, isInitialized: true, isLoading: false } as never);
});

describe('ShareTargetPage', () => {
  it('reads the stash once under StrictMode and opens the sheet (STP-001)', async () => {
    store.set(
      `/share-target-stash/${ID}/meta`,
      new Response(JSON.stringify({ createdAt: Date.now(), title: '', text: '', url: 'https://example.com/a', files: [] }))
    );
    renderPage(ID);
    await waitFor(() => expect(useAddAnythingStore.getState().isOpen).toBe(true));
    expect(open).toHaveBeenCalledTimes(1);
    expect(useAddAnythingStore.getState().prefill?.url).toBe('https://example.com/a');
    expect(screen.queryByText(/expired/)).toBeNull();
  });

  it('says a missing stash expired (STP-002)', async () => {
    renderPage(ID2);
    expect(await screen.findByText(/expired or was already opened/)).toBeInTheDocument();
    expect(useAddAnythingStore.getState().isOpen).toBe(false);
  });
});
