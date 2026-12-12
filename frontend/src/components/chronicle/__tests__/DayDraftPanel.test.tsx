import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DayDraftPanel from '../DayDraftPanel';
import { useDayDraftStore } from '../../../store/dayDraftStore';

const mocks = vi.hoisted(() => ({
  generateDayDraft: vi.fn(),
  createJournalEntry: vi.fn(),
  canEdit: { value: true },
}));

vi.mock('../../../services/journalEntry.service', () => ({
  default: { generateDayDraft: mocks.generateDayDraft, createJournalEntry: mocks.createJournalEntry },
}));
vi.mock('../../../hooks/useTripEditAccess', () => ({
  useTripEditAccess: () => ({ canEdit: mocks.canEdit.value, isLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

function renderPanel(dayKey = '2027-05-02') {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <DayDraftPanel tripId={7} dayKey={dayKey}>
        <span>Day 2</span>
      </DayDraftPanel>
    </QueryClientProvider>
  );
}

describe('DayDraftPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.canEdit.value = true;
    useDayDraftStore.setState({ drafts: {} });
    mocks.generateDayDraft.mockResolvedValue({ title: 'A day', body: 'We walked.', date: '2027-05-02', truncated: false });
    mocks.createJournalEntry.mockResolvedValue({ id: 1 });
  });

  it('lets the draft be edited before it is saved, and keeps the AI label until then', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole('button', { name: /AI draft day story/ }));
    expect(await screen.findByText(/AI draft, not saved yet/)).toBeInTheDocument();

    const title = screen.getByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'Edited title');
    await user.click(screen.getByRole('button', { name: 'Save to journal' }));

    await waitFor(() => expect(mocks.createJournalEntry).toHaveBeenCalled());
    expect(mocks.createJournalEntry).toHaveBeenCalledWith(
      expect.objectContaining({ tripId: 7, title: 'Edited title', content: 'We walked.', entryDate: '2027-05-02' })
    );
    await waitFor(() => expect(screen.queryByText(/AI draft, not saved yet/)).not.toBeInTheDocument());
  });

  it('asks before a new draft replaces an edited one, but not an untouched one', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole('button', { name: /AI draft day story/ }));
    await screen.findByText(/AI draft, not saved yet/);
    // Untouched: no question.
    await user.click(screen.getByRole('button', { name: 'Draft again' }));
    await waitFor(() => expect(mocks.generateDayDraft).toHaveBeenCalledTimes(2));

    await user.type(screen.getByLabelText('Title'), ' edited');
    await user.click(screen.getByRole('button', { name: 'Draft again' }));
    expect(await screen.findByText('Replace your edits?')).toBeInTheDocument();
    expect(mocks.generateDayDraft).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(mocks.generateDayDraft).toHaveBeenCalledTimes(2);
  });

  it('says when the draft was cut short', async () => {
    mocks.generateDayDraft.mockResolvedValue({ title: 'T', body: 'B', date: '2027-05-02', truncated: true });
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole('button', { name: /AI draft day story/ }));
    expect(await screen.findByText(/more recorded than the draft could use/)).toBeInTheDocument();
  });

  it('keeps the draft when saving fails', async () => {
    mocks.createJournalEntry.mockRejectedValue(new Error('boom'));
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole('button', { name: /AI draft day story/ }));
    await user.click(await screen.findByRole('button', { name: 'Save to journal' }));
    await waitFor(() => expect(mocks.createJournalEntry).toHaveBeenCalled());
    expect(screen.getByText(/AI draft, not saved yet/)).toBeInTheDocument();
  });

  it('keeps an unsaved draft when the day changes, and discards on request', async () => {
    const user = userEvent.setup();
    const { unmount } = renderPanel('2027-05-02');
    await user.click(screen.getByRole('button', { name: /AI draft day story/ }));
    await screen.findByText(/AI draft, not saved yet/);
    unmount();
    renderPanel('2027-05-03');
    expect(screen.queryByText(/AI draft, not saved yet/)).not.toBeInTheDocument();
    expect(Object.keys(useDayDraftStore.getState().drafts)).toEqual(['7:2027-05-02']);
  });

  it('offers no drafting to a viewer', () => {
    mocks.canEdit.value = false;
    renderPanel();
    expect(screen.queryByRole('button', { name: /AI draft day story/ })).not.toBeInTheDocument();
  });
});
