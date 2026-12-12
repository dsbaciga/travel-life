/**
 * Pure helpers behind the "Add anything" sheet: what a dropped, pasted or shared
 * payload is, which handling fits it, and the plain-language messages for the
 * ways an import can be refused. No React and no network, so the rules are
 * testable on their own.
 */

import { isAxiosError } from 'axios';
import { getApiErrorMessage } from '../lib/errors';

/** Largest PDF or photo the importer accepts (matches the upload dialog). */
export const ADD_MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Largest CSV (matches `IMPORT_MAX_FILE_BYTES` in `utils/csvImport`). */
export const ADD_MAX_CSV_BYTES = 1024 * 1024;
/** Longest pasted text the server reads. */
export const ADD_MAX_TEXT_CHARS = 50_000;
/** Pasted text shorter than this is not treated as a booking unless the user says so. */
export const ADD_MIN_BOOKING_TEXT_CHARS = 40;

/** What the user can choose to do with the thing they added. */
export type AddKind = 'booking' | 'link' | 'csv';

/** What the thing was recognised as, for the "We recognised" line. */
export type AddSource = 'pdf' | 'image' | 'csv' | 'link' | 'text' | 'unsupported' | 'empty';

/** What reaches the sheet: a file, a link, text, or a mix (a phone share sends all three). */
export interface AddAnythingPayload {
  file?: File | null;
  /** Further files that came with the first. Only one is read at a time. */
  extraFiles?: number;
  text?: string;
  url?: string;
  title?: string;
}

export interface Classification {
  source: AddSource;
  /** Suggested handling, or null when nothing can be done with the payload as it is. */
  kind: AddKind | null;
  /** The handlings the user may switch between. */
  available: AddKind[];
  /** Short label for what was recognised. */
  label: string;
  /** Why the payload cannot be used as it is, in plain words. */
  problem?: string;
}

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

/** `accept` list for the file picker. */
export const ADD_FILE_ACCEPT = '.pdf,application/pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,image/*,.csv,text/csv';

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
}

export function isPdfFile(file: Pick<File, 'name' | 'type'>): boolean {
  return file.type === 'application/pdf' || extensionOf(file.name) === '.pdf';
}

export function isImageFile(file: Pick<File, 'name' | 'type'>): boolean {
  return IMAGE_TYPES.includes(file.type.toLowerCase()) || IMAGE_EXTENSIONS.includes(extensionOf(file.name));
}

export function isCsvFile(file: Pick<File, 'name' | 'type'>): boolean {
  return extensionOf(file.name) === '.csv' || file.type === 'text/csv';
}

/** The first http(s) URL in `text`, trimmed of trailing punctuation, or null. */
export function findUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return null;
  const cleaned = match[0].replace(/[).,;:!?\]]+$/, '');
  return parseHttpUrl(cleaned);
}

/** The URL if `text` is nothing but one http(s) address; otherwise null. */
export function asSingleUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  return parseHttpUrl(trimmed);
}

function parseHttpUrl(candidate: string): string | null {
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** Splits a shared payload into the link and the words around it. */
export function normalizePayload(payload: AddAnythingPayload): AddAnythingPayload {
  const text = payload.text?.trim() ?? '';
  const explicitUrl = payload.url ? parseHttpUrl(payload.url.trim()) : null;
  // Android sends the link inside `text` and leaves `url` empty.
  const url = explicitUrl ?? (text ? asSingleUrl(text) : null);
  return { ...payload, text, url: url ?? undefined };
}

/** Works out what the payload is and which handling to suggest. */
export function classifyPayload(raw: AddAnythingPayload): Classification {
  const payload = normalizePayload(raw);
  const { file } = payload;

  if (file) {
    if (isPdfFile(file)) {
      if (file.size > ADD_MAX_FILE_BYTES) {
        return { source: 'pdf', kind: null, available: [], label: 'PDF', problem: 'This PDF is larger than 25 MB. Try a smaller copy.' };
      }
      return { source: 'pdf', kind: 'booking', available: ['booking'], label: 'PDF, a booking or ticket' };
    }
    if (isImageFile(file)) {
      if (file.size > ADD_MAX_FILE_BYTES) {
        return { source: 'image', kind: null, available: [], label: 'Photo', problem: 'This photo is larger than 25 MB. Try a smaller copy.' };
      }
      return { source: 'image', kind: 'booking', available: ['booking'], label: 'Photo or screenshot of a booking' };
    }
    if (isCsvFile(file)) {
      if (file.size > ADD_MAX_CSV_BYTES) {
        return { source: 'csv', kind: null, available: [], label: 'CSV', problem: 'This CSV is larger than 1 MB. Split it into smaller files.' };
      }
      return { source: 'csv', kind: 'csv', available: ['csv'], label: 'CSV spreadsheet of places, stays or transport' };
    }
    return {
      source: 'unsupported',
      kind: null,
      available: [],
      label: 'Unknown file',
      problem: 'This file type can\'t be read. Use a PDF, a photo (JPEG, PNG, WebP or HEIC) or a CSV.',
    };
  }

  if (payload.url) {
    return { source: 'link', kind: 'link', available: ['link'], label: 'Link' };
  }

  const text = payload.text ?? '';
  if (!text) {
    return { source: 'empty', kind: null, available: [], label: 'Nothing yet' };
  }
  const embedded = findUrl(text);
  if (text.length > ADD_MAX_TEXT_CHARS) {
    return {
      source: 'text',
      kind: null,
      available: [],
      label: 'Text',
      problem: `This text is longer than ${ADD_MAX_TEXT_CHARS.toLocaleString()} characters. Paste just the booking part.`,
    };
  }
  if (text.length >= ADD_MIN_BOOKING_TEXT_CHARS) {
    return {
      source: 'text',
      kind: 'booking',
      available: embedded ? ['booking', 'link'] : ['booking'],
      label: 'Text, such as a booking email',
    };
  }
  // Short text: probably a note or a half-pasted link, so do not assume a booking.
  return embedded
    ? { source: 'text', kind: 'link', available: ['link', 'booking'], label: 'Text with a link' }
    : {
        source: 'text',
        kind: null,
        available: ['booking'],
        label: 'Short text',
        problem: 'This is too short to read as a booking. Paste the whole confirmation, or a link to save.',
      };
}

/** The address to save when the payload is handled as a link. */
export function linkUrlOf(raw: AddAnythingPayload): string | null {
  const payload = normalizePayload(raw);
  return payload.url ?? (payload.text ? findUrl(payload.text) : null);
}

/** A note to keep with a saved link: the page title or words shared with it, minus the address. */
export function linkNotesOf(raw: AddAnythingPayload): string | undefined {
  const payload = normalizePayload(raw);
  const url = linkUrlOf(payload);
  const parts = [payload.title?.trim(), payload.text && url ? payload.text.replace(url, '').trim() : '']
    .filter((part): part is string => Boolean(part) && part !== url);
  const unique = parts.filter((part, index) => parts.indexOf(part) === index);
  const notes = unique.join(' - ').slice(0, 1000);
  return notes || undefined;
}

/** Text handed to the importer, or null if the payload has none. */
export function bookingTextOf(raw: AddAnythingPayload): string | null {
  const text = normalizePayload(raw).text ?? '';
  return text ? text : null;
}

/**
 * What the sheet's textarea starts with. A phone share can carry a link and words
 * separately; both go in, so the words are kept and become the link's note.
 */
export function initialSheetText(prefill: { url?: string; text?: string } | null | undefined): string {
  const url = prefill?.url?.trim() ?? '';
  const text = prefill?.text?.trim() ?? '';
  if (url && text && !text.includes(url)) return `${text}\n${url}`;
  return text || url;
}

/** Checks the pick against what the payload allows, falling back to the suggestion. */
export function resolveKind(classification: Classification, chosen: AddKind | null): AddKind | null {
  if (chosen && classification.available.includes(chosen)) return chosen;
  return classification.kind ?? classification.available[0] ?? null;
}

// ---------- Drag and paste detection ----------

interface TransferLike {
  types?: ReadonlyArray<string> | DOMStringList | null;
  items?: ArrayLike<{ kind: string; type: string }> | null;
}

function typeList(transfer: TransferLike | null | undefined): string[] {
  return transfer?.types ? Array.from(transfer.types as ArrayLike<string>) : [];
}

/** True while the drag carries files from outside the page. */
export function dragHasFiles(transfer: TransferLike | null | undefined): boolean {
  return typeList(transfer).includes('Files');
}

/** True while the drag carries a link (from the address bar or another page). */
export function dragHasUrl(transfer: TransferLike | null | undefined): boolean {
  return typeList(transfer).includes('text/uri-list');
}

/** True when every file in the drag is an image, as far as the browser says before the drop. */
export function dragIsImagesOnly(transfer: TransferLike | null | undefined): boolean {
  const items = transfer?.items ? Array.from(transfer.items) : [];
  const fileItems = items.filter((item) => item.kind === 'file');
  return fileItems.length > 0 && fileItems.every((item) => item.type.startsWith('image/'));
}

/** First http(s) address in a `text/uri-list` payload (lines starting with # are comments). */
export function urlFromUriList(list: string): string | null {
  for (const line of list.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const url = parseHttpUrl(trimmed);
      if (url) return url;
    }
  }
  return null;
}

/** True for elements the user types into, where a paste belongs to the field. */
export function isEditableElement(element: Element | null | undefined): boolean {
  if (!element) return false;
  const tag = element.tagName.toLowerCase();
  if (tag === 'input') {
    const type = (element as HTMLInputElement).type;
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'image', 'range', 'color'].includes(type);
  }
  if (tag === 'textarea' || tag === 'select') return true;
  return (element as HTMLElement).isContentEditable === true;
}

/** True while a modal dialog is on screen. The sheet's own host ignores drags and pastes then. */
export function isDialogOpen(doc: Document = document): boolean {
  return doc.querySelector('[aria-modal="true"], dialog[open]') !== null;
}

/** True on a trip's Photos view, where dropped images belong to the gallery. */
export function isTripPhotosView(pathname: string, search: string): boolean {
  return /^\/trips\/[^/]+\/?$/.test(pathname) && new URLSearchParams(search).get('view') === 'photos';
}

// ---------- Errors ----------

/** The status code of a rejected API call, or null. */
function statusOf(err: unknown): number | null {
  return isAxiosError(err) && err.response ? err.response.status : null;
}

/**
 * Plain-language message for a failed import call. The import endpoints for
 * photos and pasted text are newer than the PDF one, so a 404 or 415 usually
 * means a server that predates them rather than a missing record.
 */
export function describeImportError(err: unknown, what: 'file' | 'text' | 'image' | 'pdf'): string {
  const status = statusOf(err);
  if (status === 404) {
    return what === 'text'
      ? 'This server can\'t read pasted text yet. Update Travel Life, or upload the booking as a PDF.'
      : what === 'image'
        ? 'This server can\'t read photos yet. Update Travel Life, or upload the booking as a PDF.'
        : 'This server can\'t read that. Update Travel Life, or try a PDF.';
  }
  if (status === 415) {
    return 'That file type can\'t be read. Use a PDF, or a JPEG, PNG, WebP or HEIC photo.';
  }
  if (status === 400) {
    return getApiErrorMessage(err, 'The server couldn\'t use that. Check the file or text and try again.');
  }
  if (status === 409) {
    return getApiErrorMessage(err, 'Another booking is being read. Try again when it finishes.');
  }
  if (status === 413) {
    return 'That is too large to upload. Try a smaller file.';
  }
  return getApiErrorMessage(err, 'Couldn\'t send that. Try again.');
}
