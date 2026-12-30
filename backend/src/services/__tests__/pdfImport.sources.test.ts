/**
 * Imports from screenshots and pasted text, next to PDFs: the type is decided
 * from the bytes, text is stored as .txt, and reparse picks the reader from
 * what was stored.
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockPdfImportCreate = jest.fn();
const mockPdfImportUpdate = jest.fn();
const mockPdfImportUpdateMany = jest.fn();
const mockPdfImportFindFirst = jest.fn();
const mockPdfImportDelete = jest.fn();
const mockTripFindFirst = jest.fn();
const mockPendingFindMany = jest.fn();
const mockPendingCreate = jest.fn<(...a: unknown[]) => Promise<unknown>>();
const mockWriteFileSync = jest.fn();
const mockUnlinkSync = jest.fn();
const mockReadFile = jest.fn<(path: string, enc?: string) => Promise<Buffer | string>>();

jest.mock('../../config/database', () => ({
  __esModule: true,
  default: {
    pdfImport: {
      create: (...a: unknown[]) => mockPdfImportCreate(...a),
      update: (...a: unknown[]) => mockPdfImportUpdate(...a),
      updateMany: (...a: unknown[]) => mockPdfImportUpdateMany(...a),
      findFirst: (...a: unknown[]) => mockPdfImportFindFirst(...a),
      findMany: jest.fn(async () => []),
    },
    pendingEntity: { deleteMany: jest.fn(async () => ({ count: 0 })), create: (...a: unknown[]) => mockPendingCreate(...a), findMany: (...a: unknown[]) => mockPendingFindMany(...a) },
    trip: { findFirst: (...a: unknown[]) => mockTripFindFirst(...a), findMany: jest.fn() },
    entityLink: { findMany: jest.fn(async () => []) },
    $transaction: (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ pdfImport: { delete: (...a: unknown[]) => mockPdfImportDelete(...a) } }),
  },
}));

jest.mock('fs', () => ({
  ...jest.requireActual<typeof import('fs')>('fs'),
  mkdirSync: jest.fn(),
  writeFileSync: (...a: unknown[]) => mockWriteFileSync(...a),
  unlinkSync: (...a: unknown[]) => mockUnlinkSync(...a),
}));
jest.mock('fs/promises', () => ({
  ...jest.requireActual<typeof import('fs/promises')>('fs/promises'),
  readFile: (path: string, enc?: string) => mockReadFile(path, enc),
}));
jest.mock('../../config/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

// file-type is ESM-only; stub a signature sniffer (see receiptScan.service.test.ts).
jest.mock(
  'file-type',
  () => ({
    __esModule: true,
    fileTypeFromBuffer: async (buf: Buffer) => {
      if (buf.subarray(0, 4).toString('hex') === '89504e47') return { mime: 'image/png', ext: 'png' };
      if (buf.subarray(0, 3).toString('hex') === 'ffd8ff') return { mime: 'image/jpeg', ext: 'jpg' };
      if (buf.subarray(0, 3).toString('ascii') === 'GIF') return { mime: 'image/gif', ext: 'gif' };
      return undefined;
    },
  }),
  { virtual: true }
);

// Real sniffing, but no real image decoding.
const mockNormalise = jest.fn<(b: Buffer) => Promise<Buffer>>();
jest.mock('../receiptScan.service', () => {
  const actual = jest.requireActual<typeof import('../receiptScan.service')>('../receiptScan.service');
  return { ...actual, normaliseImage: (b: Buffer) => mockNormalise(b) };
});

const mockResolveLlm = jest.fn<() => Promise<unknown>>();
const mockParseDocument = jest.fn<(...a: unknown[]) => Promise<{ entities: [] }>>();
const mockParseText = jest.fn<(...a: unknown[]) => Promise<{ entities: [] }>>();
const mockParseImage = jest.fn<(...a: unknown[]) => Promise<{ entities: [] }>>();
const mockExtractText = jest.fn<(p: string) => Promise<string>>();
jest.mock('../pdfParser.service', () => ({
  pdfParserService: {
    resolveLlm: () => mockResolveLlm(),
    extractText: (p: string) => mockExtractText(p),
    parseDocument: (...a: unknown[]) => mockParseDocument(...a),
    parseText: (...a: unknown[]) => mockParseText(...a),
    parseImage: (...a: unknown[]) => mockParseImage(...a),
  },
}));

import { pdfImportService } from '../pdfImport.service';
import { pdfParseQueue } from '../pdfParseQueue';

const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64)]);
const file = (buffer: Buffer, originalname: string, mimetype: string) => ({
  originalname,
  buffer,
  size: buffer.length,
  mimetype,
});
const flush = () => new Promise((r) => setImmediate(r));
const settle = async () => {
  for (let i = 0; i < 15; i++) await flush();
};
const storedPathOf = () => (mockPdfImportCreate.mock.calls[0][0] as { data: { storedPath: string } }).data.storedPath;

let nextId = 1;
beforeEach(() => {
  jest.clearAllMocks();
  pdfParseQueue.reset();
  nextId = 1;
  mockResolveLlm.mockResolvedValue({ baseUrl: 'http://llm.test/v1', apiKey: null, model: 'm', maxTokens: 100 });
  mockPdfImportCreate.mockImplementation(async (args: unknown) => ({ id: nextId++, ...(args as { data: object }).data }));
  mockPdfImportUpdate.mockResolvedValue({});
  mockPdfImportUpdateMany.mockResolvedValue({ count: 1 });
  mockNormalise.mockResolvedValue(Buffer.from('jpeg-bytes'));
  mockParseDocument.mockResolvedValue({ entities: [] });
  mockParseText.mockResolvedValue({ entities: [] });
  mockParseImage.mockResolvedValue({ entities: [] });
  mockExtractText.mockResolvedValue('pdf text');
  mockTripFindFirst.mockResolvedValue({ id: 7 });
  mockReadFile.mockImplementation(async (_path, enc) => (enc ? 'stored text' : Buffer.from('img')));
});

describe('upload type sniffing', () => {
  it('stores a PNG as a downscaled JPEG and reads it with the image reader', async () => {
    await pdfImportService.uploadAndProcess(1, file(PNG, 'booking.png', 'image/png'));
    await settle();
    expect(storedPathOf()).toMatch(/^pdfs\/1\/.+\.jpg$/);
    expect(mockNormalise).toHaveBeenCalledWith(PNG);
    expect(mockWriteFileSync.mock.calls[0][1]).toEqual(Buffer.from('jpeg-bytes'));
    expect(mockParseImage).toHaveBeenCalledTimes(1);
    expect(mockParseDocument).not.toHaveBeenCalled();
  });

  it('trusts the bytes, not the claimed type: an image sent as application/pdf is an image', async () => {
    await pdfImportService.uploadAndProcess(1, file(PNG, 'ticket.pdf', 'application/pdf'));
    await settle();
    expect(storedPathOf()).toMatch(/\.jpg$/);
    expect(mockParseImage).toHaveBeenCalled();
  });

  it('keeps a real PDF as a PDF whatever its name says', async () => {
    await pdfImportService.uploadAndProcess(1, file(Buffer.from('%PDF-1.7 x'), 'photo.png', 'image/png'));
    await settle();
    expect(storedPathOf()).toMatch(/\.pdf$/);
    expect(mockParseDocument).toHaveBeenCalled();
    expect(mockNormalise).not.toHaveBeenCalled();
  });

  it.each([
    ['a script renamed to .pdf', Buffer.from('<?php echo 1; ?>'), 'a.pdf', 'application/pdf'],
    ['an unsupported image type (GIF)', Buffer.from('GIF89a....'), 'a.png', 'image/png'],
    ['an empty file', Buffer.alloc(0), 'a.pdf', 'application/pdf'],
  ])('refuses %s and does not hold the user place in line', async (_label, buffer, name, mime) => {
    await expect(pdfImportService.uploadAndProcess(1, file(buffer, name, mime))).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(pdfParseQueue.hasUser(1)).toBe(false);
    expect(mockPdfImportCreate).not.toHaveBeenCalled();
  });

  it('refuses an image over 10 MB with 413', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)]);
    await expect(pdfImportService.uploadAndProcess(1, file(big, 'big.png', 'image/png'))).rejects.toMatchObject({
      statusCode: 413,
    });
    expect(mockPdfImportCreate).not.toHaveBeenCalled();
  });

  it('refuses a trip hint that belongs to someone else', async () => {
    mockTripFindFirst.mockResolvedValue(null);
    await expect(
      pdfImportService.uploadAndProcess(1, file(Buffer.from('%PDF-1.7'), 'a.pdf', 'application/pdf'), 99)
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(pdfParseQueue.hasUser(1)).toBe(false);
  });

  it('refuses a second import while one is waiting (409), same as a PDF', async () => {
    mockParseImage.mockImplementation(() => new Promise(() => undefined));
    await pdfImportService.uploadAndProcess(1, file(PNG, 'a.png', 'image/png'));
    await expect(pdfImportService.submitText(1, 'hello')).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('pasted text', () => {
  it('stores a .txt file with a friendly name and reads it with the text reader', async () => {
    const text = '\n  Your booking at Hotel Lisboa\nCheck-in 2027-03-12';
    const record = await pdfImportService.submitText(1, text);
    await settle();
    expect(storedPathOf()).toMatch(/^pdfs\/1\/.+\.txt$/);
    expect(record.originalName).toBe('Pasted text: Your booking at Hotel Lisboa');
    expect(mockWriteFileSync.mock.calls[0][1]).toEqual(Buffer.from(text, 'utf8'));
    expect(mockPdfImportCreate.mock.calls[0][0]).toMatchObject({ data: { fileSizeBytes: Buffer.byteLength(text) } });
    expect(mockParseText).toHaveBeenCalledTimes(1);
    expect(mockParseDocument).not.toHaveBeenCalled();
  });

  it('refuses a trip hint that is not the user own', async () => {
    mockTripFindFirst.mockResolvedValue(null);
    await expect(pdfImportService.submitText(1, 'x', 5)).rejects.toMatchObject({ statusCode: 404 });
    expect(mockPdfImportCreate).not.toHaveBeenCalled();
  });

  it('refuses when no AI is configured', async () => {
    mockResolveLlm.mockResolvedValue(null);
    await expect(pdfImportService.submitText(1, 'x')).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe('reparse and delete choose by stored type', () => {
  const record = (storedPath: string) => ({
    id: 50,
    userId: 2,
    status: 'PARSE_FAILED',
    storedPath,
    originalName: 'Pasted text: x',
  });

  it('reparses a .txt import with the text reader', async () => {
    mockPdfImportFindFirst.mockResolvedValue(record('pdfs/2/a.txt'));
    mockReadFile.mockResolvedValue('stored words');
    await pdfImportService.reparseImport(2, 50);
    await settle();
    expect(mockParseText).toHaveBeenCalledWith('stored words', 'Pasted text: x', expect.objectContaining({ userId: 2 }));
    expect(mockParseDocument).not.toHaveBeenCalled();
  });

  it('reparses a .jpg import with the image reader, sending the stored bytes as base64', async () => {
    mockPdfImportFindFirst.mockResolvedValue(record('pdfs/2/a.jpg'));
    mockReadFile.mockResolvedValue(Buffer.from('abc'));
    await pdfImportService.reparseImport(2, 50);
    await settle();
    expect(mockParseImage).toHaveBeenCalledWith(Buffer.from('abc').toString('base64'), 'Pasted text: x', expect.anything());
  });

  it.each(['pdfs/2/a.txt', 'pdfs/2/a.jpg', 'pdfs/2/a.pdf'])('delete removes the stored file %s', async (path) => {
    mockPdfImportFindFirst.mockResolvedValue(record(path));
    await pdfImportService.deletePdfImport(2, 50);
    expect(mockUnlinkSync).toHaveBeenCalledTimes(1);
    expect(String(mockUnlinkSync.mock.calls[0][0]).replace(/\\/g, '/')).toMatch(new RegExp(`${path}$`));
    expect(mockPdfImportDelete).toHaveBeenCalled();
  });

  it("will not delete or reparse another user's import", async () => {
    mockPdfImportFindFirst.mockResolvedValue(null); // findFirst is scoped by userId
    await expect(pdfImportService.deletePdfImport(3, 50)).rejects.toMatchObject({ statusCode: 404 });
    await expect(pdfImportService.reparseImport(3, 50)).rejects.toMatchObject({ statusCode: 404 });
    expect(mockUnlinkSync).not.toHaveBeenCalled();
  });
});

describe('getPendingEntities', () => {
  const entity = (extra: object) => ({
    id: 1, status: 'PENDING', matchedTripId: null, matchedTrip: null,
    parsedData: { checkInDate: '2027-04-11', checkOutDate: '2027-04-15' }, ...extra,
  });

  it('matches a trip created after the import was read', async () => {
    mockPendingFindMany.mockResolvedValue([entity({})] as never);
    mockTripFindFirst.mockResolvedValue({ id: 9, title: 'Lisbon' } as never);
    const [found] = await pdfImportService.getPendingEntities(1, {});
    expect(found).toMatchObject({ matchedTripId: 9, matchedTrip: { id: 9, title: 'Lisbon' } });
  });

  it('leaves stored matches and finished entries alone', async () => {
    mockTripFindFirst.mockClear();
    mockPendingFindMany.mockResolvedValue([entity({ matchedTripId: 3 }), entity({ status: 'ACCEPTED' })] as never);
    const found = await pdfImportService.getPendingEntities(1, {});
    expect(found.map((e) => e.matchedTripId)).toEqual([3, null]);
    expect(mockTripFindFirst).not.toHaveBeenCalled();
  });
});

describe('saving what was read', () => {
  it('saves items one at a time in the order read, and carries on after one fails', async () => {
    const saved: string[] = [];
    let running = 0;
    mockPendingCreate.mockImplementation(async (args) => {
      expect(++running).toBe(1);
      const { name } = (args as { data: { parsedData: { name: string } } }).data.parsedData;
      if (name === 'first') await flush();
      running--;
      if (name === 'broken') throw new Error('db');
      saved.push(name);
    });
    const entities = ['first', 'broken', 'last'].map((name) => ({ type: 'ACTIVITY', confidence: 1, data: { name } }));
    mockParseText.mockResolvedValue({ entities } as never);
    await pdfImportService.submitText(1, 'x', 7);
    await settle();
    expect(saved).toEqual(['first', 'last']);
    expect(mockPdfImportUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'PARSED' }) })
    );
  });
});
