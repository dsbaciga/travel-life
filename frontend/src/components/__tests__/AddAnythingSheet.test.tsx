/**
 * Add anything sheet
 *
 * - AAS-001: A pasted link is recognised and saved to the Inbox, with no trip by default
 * - AAS-002: Pasted booking text is sent to the text import and tracked
 * - AAS-003: A PDF is uploaded with the chosen trip
 * - AAS-004: A 404 from the server reads as a clear message and keeps the sheet open
 * - AAS-005: Without AI the booking action is blocked and links to its settings
 * - AAS-006: A booking waits while another import is still being read
 * - AAS-007: A CSV needs a trip and opens the import wizard with the file
 * - AAS-012: A 409 shows the server's own message and keeps the sheet open
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import toast from 'react-hot-toast';

vi.mock('../../services/pdfImport.service', () => ({
  default: { uploadFile: vi.fn(), uploadPdf: vi.fn(), importText: vi.fn() },
}));
vi.mock('../../services/savedLink.service', () => ({
  default: { createSavedLink: vi.fn() },
}));
vi.mock('../../services/trip.service', () => ({
  default: { getTrips: vi.fn().mockResolvedValue({ trips: [{ id: 4, title: 'Lisbon' }] }) },
}));
vi.mock('../../services/user.service', () => ({
  default: { getLlmSettings: vi.fn() },
}));
vi.mock('../BulkImportModal', () => ({
  default: ({ tripId, initialFile }: { tripId: number; initialFile?: File }) => (
    <div data-testid="csv-wizard">{`trip ${tripId} file ${initialFile?.name}`}</div>
  ),
}));

import AddAnythingSheet from '../AddAnythingSheet';
import pdfImportService from '../../services/pdfImport.service';
import savedLinkService from '../../services/savedLink.service';
import userService from '../../services/user.service';
import { useAddAnythingStore, type AddAnythingPrefill } from '../../store/addAnythingStore';
import { usePdfImportTrackerStore } from '../../store/pdfImportTrackerStore';

const imports = vi.mocked(pdfImportService);
const links = vi.mocked(savedLinkService);
const user = vi.mocked(userService);

function open(prefill?: AddAnythingPrefill) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AddAnythingSheet />
      </MemoryRouter>
    </QueryClientProvider>
  );
  act(() => useAddAnythingStore.getState().open(prefill));
}
import { act } from '@testing-library/react';

const BOOKING = 'Your reservation is confirmed. Check in from 3pm at Hotel Sol, 12 Rua Augusta, Lisbon.';

beforeEach(() => {
  vi.clearAllMocks();
  useAddAnythingStore.setState({ isOpen: false, prefill: null });
  usePdfImportTrackerStore.setState({ tracked: [] });
  user.getLlmSettings.mockResolvedValue({ llmApiKeySet: true, llmBaseUrl: null, llmModel: null, llmConfigured: true, aiAvailable: true });
});

describe('AddAnythingSheet', () => {
  it('saves a pasted link to the Inbox (AAS-001)', async () => {
    links.createSavedLink.mockResolvedValue({} as never);
    open({ url: 'https://example.com/cafe' });
    expect(screen.getByText('Link')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save link' }));
    await waitFor(() =>
      expect(links.createSavedLink).toHaveBeenCalledWith({ url: 'https://example.com/cafe', tripId: null, notes: undefined })
    );
    await waitFor(() => expect(useAddAnythingStore.getState().isOpen).toBe(false));
  });

  it('sends booking text to the text import and tracks it (AAS-002)', async () => {
    imports.importText.mockResolvedValue({ id: 11 } as never);
    open({ text: BOOKING });
    expect(screen.getByText(/Text, such as a booking email/)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Work it out from the dates' })).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Lisbon' });
    fireEvent.click(screen.getByRole('button', { name: 'Read it' }));
    await waitFor(() => expect(imports.importText).toHaveBeenCalledWith(BOOKING, undefined));
    expect(usePdfImportTrackerStore.getState().tracked[0].id).toBe(11);
  });

  it('uploads a PDF with the chosen trip (AAS-003)', async () => {
    imports.uploadFile.mockResolvedValue({ id: 12 } as never);
    const pdf = new File(['x'], 'hotel.pdf', { type: 'application/pdf' });
    open({ file: pdf });
    await screen.findByRole('option', { name: 'Lisbon' });
    fireEvent.change(screen.getByLabelText(/Trip/), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read it' }));
    await waitFor(() => expect(imports.uploadFile).toHaveBeenCalledWith(pdf, 4));
    expect(usePdfImportTrackerStore.getState().tracked[0].name).toBe('hotel.pdf');
  });

  it('explains a 404 and stays open (AAS-004)', async () => {
    const errorSpy = vi.spyOn(toast, 'error').mockImplementation(() => '');
    imports.importText.mockRejectedValue(Object.assign(new Error('x'), { isAxiosError: true, response: { status: 404, data: {} } }));
    open({ text: BOOKING });
    fireEvent.click(screen.getByRole('button', { name: 'Read it' }));
    await waitFor(() => expect(errorSpy).toHaveBeenCalledWith(expect.stringMatching(/can't read pasted text yet/)));
    expect(useAddAnythingStore.getState().isOpen).toBe(true);
  });

  it('shows the server message on a 409 and keeps the sheet open (AAS-012)', async () => {
    const errorSpy = vi.spyOn(toast, 'error').mockImplementation(() => '');
    imports.importText.mockRejectedValue(
      Object.assign(new Error('x'), {
        isAxiosError: true,
        response: { status: 409, data: { message: 'Another booking is being read by the model.' } },
      })
    );
    open({ text: BOOKING, tripId: 4 });
    fireEvent.click(screen.getByRole('button', { name: 'Read it' }));
    await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Another booking is being read by the model.'));
    expect(useAddAnythingStore.getState().isOpen).toBe(true);
  });

  it('blocks reading when AI is not configured and links to settings (AAS-005)', async () => {
    user.getLlmSettings.mockResolvedValue({ llmApiKeySet: false, llmBaseUrl: null, llmModel: null, llmConfigured: false, aiAvailable: false });
    open({ text: BOOKING });
    const link = await screen.findByRole('link', { name: /Set up AI in Settings/ });
    expect(link).toHaveAttribute('href', '/settings?tab=integrations');
    expect(screen.getByRole('button', { name: 'Read it' })).toBeDisabled();
  });

  it('waits while another import is being read (AAS-006)', () => {
    usePdfImportTrackerStore.setState({ tracked: [{ id: 1, name: 'a.pdf', startedAt: Date.now() }] });
    open({ text: BOOKING });
    expect(screen.getByRole('button', { name: 'Read it' })).toBeDisabled();
    expect(screen.getByText(/still waiting or being read/)).toBeInTheDocument();
  });

  it('needs a trip for a CSV, then opens the wizard with the file (AAS-007)', async () => {
    const csv = new File(['a,b'], 'stops.csv', { type: 'text/csv' });
    open({ file: csv });
    await screen.findByRole('option', { name: 'Lisbon' });
    const go = screen.getByRole('button', { name: 'Choose columns' });
    expect(go).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Trip/), { target: { value: '4' } });
    expect(go).toBeEnabled();
    fireEvent.click(go);
    expect(await screen.findByTestId('csv-wizard')).toHaveTextContent('trip 4 file stops.csv');
    expect(useAddAnythingStore.getState().isOpen).toBe(false);
  });
});

describe('AddAnythingSheet edits and shares', () => {
  it('saves the edited link, not the prefilled one (AAS-008)', async () => {
    links.createSavedLink.mockResolvedValue({} as never);
    open({ url: 'https://old.example/a' });
    fireEvent.change(screen.getByLabelText(/paste a link or text/i), { target: { value: 'https://new.example/b' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save link' }));
    await waitFor(() =>
      expect(links.createSavedLink).toHaveBeenCalledWith({ url: 'https://new.example/b', tripId: null, notes: undefined })
    );
  });

  it('cannot submit once the text is cleared (AAS-009)', () => {
    open({ url: 'https://old.example/a' });
    fireEvent.change(screen.getByLabelText(/paste a link or text/i), { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    expect(links.createSavedLink).not.toHaveBeenCalled();
  });

  it('keeps the words shared with a link as the note (AAS-010)', async () => {
    links.createSavedLink.mockResolvedValue({} as never);
    open({ url: 'https://example.com/cafe', text: 'Best coffee in town', title: 'Cafe Sol' });
    expect(screen.getByLabelText(/paste a link or text/i)).toHaveValue('Best coffee in town\nhttps://example.com/cafe');
    fireEvent.click(screen.getByRole('button', { name: 'Save link' }));
    await waitFor(() =>
      expect(links.createSavedLink).toHaveBeenCalledWith({
        url: 'https://example.com/cafe',
        tripId: null,
        notes: 'Cafe Sol - Best coffee in town',
      })
    );
  });

  it('reads a link dropped inside the sheet (AAS-011)', () => {
    open();
    const zone = screen.getByText('Drop a PDF, photo or CSV here').closest('div')!.parentElement!;
    fireEvent.drop(zone, {
      dataTransfer: {
        files: [],
        getData: (type: string) => (type === 'text/uri-list' ? 'https://dropped.example/x' : ''),
      },
    });
    expect(screen.getByLabelText(/paste a link or text/i)).toHaveValue('https://dropped.example/x');
  });
});
