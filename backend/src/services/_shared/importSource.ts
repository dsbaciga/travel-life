import { extname } from 'path';
import { AppError } from '../../errors/errors';
import { detectReceiptMime, RECEIPT_MAX_BYTES } from '../receiptScan.service';

/** What an import was made from. Decided from the file's bytes, then from its stored extension. */
export type ImportSourceKind = 'pdf' | 'image' | 'text';

export const IMPORT_IMAGE_MAX_BYTES = RECEIPT_MAX_BYTES;

export const UNSUPPORTED_IMPORT_FILE_MESSAGE =
  "That file isn't a PDF or an image we can read. Upload a PDF, or a JPEG, PNG, WebP or HEIC screenshot.";

const STORED_EXTENSION: Record<ImportSourceKind, string> = { pdf: '.pdf', image: '.jpg', text: '.txt' };

/** The extension a stored source file of this kind gets (images are re-encoded as JPEG). */
export function storedExtensionFor(kind: ImportSourceKind): string {
  return STORED_EXTENSION[kind];
}

/** Which kind a stored file is, from its extension. Unknown extensions are old PDF imports. */
export function sourceKindFromPath(storedPath: string): ImportSourceKind {
  const ext = extname(storedPath).toLowerCase();
  if (ext === '.txt') return 'text';
  if (ext === '.jpg' || ext === '.jpeg') return 'image';
  return 'pdf';
}

/**
 * Works out what an uploaded file is from its bytes. The client's MIME type
 * and file name are never consulted: a renamed file must not get through.
 *
 * @throws AppError 400 for anything that is not a PDF or a supported image,
 *   413 for an image over the size limit
 */
export async function detectImportKind(buffer: Buffer | undefined): Promise<ImportSourceKind> {
  if (!buffer || buffer.length === 0) {
    throw new AppError("That file didn't upload. Try again.", 400);
  }
  if (buffer.subarray(0, 4).toString('ascii') === '%PDF') return 'pdf';
  if (await detectReceiptMime(buffer)) {
    if (buffer.length > IMPORT_IMAGE_MAX_BYTES) {
      throw new AppError('That image is too large (10 MB maximum).', 413);
    }
    return 'image';
  }
  throw new AppError(UNSUPPORTED_IMPORT_FILE_MESSAGE, 400);
}

/** A short, readable name for a pasted-text import: "Pasted text: Your booking at Hotel Lisboa". */
export function friendlyTextName(text: string): string {
  const firstLine = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .find((line) => line.length > 0);
  if (!firstLine) return 'Pasted text';
  const snippet = firstLine.length > 50 ? `${firstLine.slice(0, 49).trimEnd()}…` : firstLine;
  return `Pasted text: ${snippet}`;
}
