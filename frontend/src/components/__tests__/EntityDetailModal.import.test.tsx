/**
 * EntityDetailModal: the file an item was imported from.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({ getPdfImportById: vi.fn() }));
vi.mock('../../services/pdfImport.service', () => ({ default: mocks }));

import EntityDetailModal from '../EntityDetailModal';

const pdfImport = {
  id: 5,
  userId: 1,
  originalName: 'Hotel booking.pdf',
  storedPath: 'pdfs/1/abc.pdf',
  fileSizeBytes: 2048,
  status: 'PARSED',
  createdAt: '2026-12-01T10:00:00.000Z',
};

function renderModal() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <EntityDetailModal isOpen onClose={vi.fn()} tripId={1} entityType="PDF_IMPORT" entityId={5} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('EntityDetailModal for an import', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the file and a link to open it, with nothing to edit', async () => {
    mocks.getPdfImportById.mockResolvedValue(pdfImport);
    renderModal();
    expect(await screen.findByText('Hotel booking.pdf')).toBeInTheDocument();
    expect(mocks.getPdfImportById).toHaveBeenCalledWith(5);
    expect(screen.getByRole('link', { name: 'Open the file' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/uploads\/pdfs\/1\/abc\.pdf$/)
    );
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('offers pasted text as a download', async () => {
    mocks.getPdfImportById.mockResolvedValue({ ...pdfImport, storedPath: 'pdfs/1/abc.txt' });
    renderModal();
    expect(await screen.findByRole('link', { name: 'Download the text' })).toBeInTheDocument();
  });

  it('says why when someone else imported the file', async () => {
    mocks.getPdfImportById.mockRejectedValue({ isAxiosError: true, response: { status: 404 } });
    renderModal();
    expect(await screen.findByText('Only the person who imported this file can open it.')).toBeInTheDocument();
  });

  it('keeps the plain message for any other failure', async () => {
    mocks.getPdfImportById.mockRejectedValue({ isAxiosError: true, response: { status: 500 } });
    renderModal();
    expect(await screen.findByText("Couldn't load details. Try again.")).toBeInTheDocument();
  });
});
