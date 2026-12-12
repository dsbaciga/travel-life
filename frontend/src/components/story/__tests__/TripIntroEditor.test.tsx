import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TripIntroEditor from '../TripIntroEditor';

const mocks = vi.hoisted(() => ({
  generateTripIntro: vi.fn(),
  createJournalEntry: vi.fn(),
  updateJournalEntry: vi.fn(),
}));
vi.mock('../../../services/journalEntry.service', () => ({
  default: mocks,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

function renderEditor(existing: { id: number; content: string } | null = null) {
  return render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <TripIntroEditor tripId={7} existing={existing} />
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe('TripIntroEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.generateTripIntro.mockResolvedValue({ summary: 'A drafted intro.', truncated: true });
    mocks.createJournalEntry.mockResolvedValue({ id: 1 });
    mocks.updateJournalEntry.mockResolvedValue({ id: 1 });
  });

  it('drafts, flags truncation, and saves an undated trip-level entry', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(screen.getByRole('button', { name: /Draft trip introduction/ }));
    expect(await screen.findByText(/AI draft, not saved yet/)).toBeInTheDocument();
    expect(screen.getByText(/more than the draft could use/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save introduction' }));
    await waitFor(() => expect(mocks.createJournalEntry).toHaveBeenCalled());
    expect(mocks.createJournalEntry).toHaveBeenCalledWith(
      expect.objectContaining({ tripId: 7, entryDate: null, entryType: 'trip', content: 'A drafted intro.' })
    );
  });

  it('updates the existing introduction instead of adding a second', async () => {
    const user = userEvent.setup();
    renderEditor({ id: 4, content: 'Old intro' });
    await user.click(screen.getByRole('button', { name: 'Edit introduction' }));
    await user.click(screen.getByRole('button', { name: 'Save introduction' }));
    await waitFor(() => expect(mocks.updateJournalEntry).toHaveBeenCalledWith(4, { content: 'Old intro' }));
    expect(mocks.createJournalEntry).not.toHaveBeenCalled();
  });

  it('asks before a new draft replaces a saved introduction', async () => {
    const user = userEvent.setup();
    renderEditor({ id: 4, content: 'Old intro' });
    await user.click(screen.getByRole('button', { name: /Draft trip introduction/ }));
    expect(await screen.findByText('Replace your introduction?')).toBeInTheDocument();
    expect(mocks.generateTripIntro).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Keep mine' }));
    expect(mocks.generateTripIntro).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Draft trip introduction/ }));
    await user.click(await screen.findByRole('button', { name: 'Draft a new one' }));
    await waitFor(() => expect(mocks.generateTripIntro).toHaveBeenCalled());
  });

  it('keeps the text when drafting fails', async () => {
    mocks.generateTripIntro.mockRejectedValue(new Error('no model'));
    const user = userEvent.setup();
    renderEditor({ id: 4, content: 'Old intro' });
    await user.click(screen.getByRole('button', { name: /Draft trip introduction/ }));
    await user.click(await screen.findByRole('button', { name: 'Draft a new one' }));
    await waitFor(() => expect(mocks.generateTripIntro).toHaveBeenCalled());
    expect(screen.getByText('Old intro')).toBeInTheDocument();
    expect(screen.queryByText(/AI draft, not saved yet/)).not.toBeInTheDocument();
  });
});
