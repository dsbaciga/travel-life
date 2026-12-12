/**
 * Add anything: classification, drag/paste detection and error messages
 *
 * - AAN-001: PDFs and photos are bookings; CSVs need a trip; sizes and unknown types are refused
 * - AAN-002: A lone URL is a link; long text is a booking; short text is not assumed to be one
 * - AAN-003: A shared payload keeps its link, and the words around it become the note
 * - AAN-004: Drags are recognised as files or links; paste ignores editable fields
 * - AAN-005: Import failures (400/404/415) give a clear message
 */
import { describe, it, expect } from 'vitest';
import {
  ADD_MAX_FILE_BYTES,
  asSingleUrl,
  bookingTextOf,
  classifyPayload,
  describeImportError,
  dragHasFiles,
  dragHasUrl,
  dragIsImagesOnly,
  isEditableElement,
  isTripPhotosView,
  linkNotesOf,
  linkUrlOf,
  resolveKind,
  urlFromUriList,
} from '../addAnything';

const file = (name: string, type: string, size = 100) => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

const httpError = (status: number, message?: string) =>
  Object.assign(new Error('x'), {
    isAxiosError: true,
    response: { status, data: message ? { message } : {} },
  });

describe('classifyPayload files (AAN-001)', () => {
  it('treats a PDF as a booking', () => {
    const c = classifyPayload({ file: file('a.pdf', 'application/pdf') });
    expect(c.source).toBe('pdf');
    expect(c.kind).toBe('booking');
  });
  it('treats a photo, including HEIC with no mime type, as a booking', () => {
    expect(classifyPayload({ file: file('a.png', 'image/png') }).source).toBe('image');
    expect(classifyPayload({ file: file('IMG_1.HEIC', '') }).kind).toBe('booking');
  });
  it('treats a CSV as csv', () => {
    const c = classifyPayload({ file: file('stops.csv', 'text/csv') });
    expect(c.kind).toBe('csv');
  });
  it('refuses oversize files and unknown types with a reason', () => {
    expect(classifyPayload({ file: file('a.pdf', 'application/pdf', ADD_MAX_FILE_BYTES + 1) }).problem).toMatch(/25 MB/);
    expect(classifyPayload({ file: file('a.csv', 'text/csv', 2 * 1024 * 1024) }).problem).toMatch(/1 MB/);
    const c = classifyPayload({ file: file('a.zip', 'application/zip') });
    expect(c.kind).toBeNull();
    expect(c.problem).toMatch(/can't be read/);
  });
});

describe('classifyPayload text (AAN-002)', () => {
  it('is empty with nothing', () => {
    expect(classifyPayload({}).source).toBe('empty');
  });
  it('treats a lone URL as a link', () => {
    const c = classifyPayload({ text: ' https://example.com/a?b=1 ' });
    expect(c.kind).toBe('link');
    expect(c.available).toEqual(['link']);
  });
  it('treats long text as a booking, offering link when it holds a URL', () => {
    const body = 'Your booking is confirmed. Check in from 3pm. Details: https://example.com/r/1 Thanks.';
    const c = classifyPayload({ text: body });
    expect(c.kind).toBe('booking');
    expect(c.available).toEqual(['booking', 'link']);
  });
  it('does not assume short text is a booking', () => {
    const c = classifyPayload({ text: 'remember sunscreen' });
    expect(c.kind).toBeNull();
    expect(c.available).toEqual(['booking']);
    expect(c.problem).toMatch(/too short/);
  });
  it('refuses text over the limit', () => {
    expect(classifyPayload({ text: 'a'.repeat(50_001) }).problem).toMatch(/50,000/);
  });
  it('rejects non-http schemes as links', () => {
    expect(asSingleUrl('javascript:alert(1)')).toBeNull();
    expect(asSingleUrl('ftp://x.test/a')).toBeNull();
  });
  it('resolveKind keeps a valid pick and falls back otherwise', () => {
    const c = classifyPayload({ text: 'Booking text that is long enough to count. https://x.test/a' });
    expect(resolveKind(c, 'link')).toBe('link');
    expect(resolveKind(c, 'csv')).toBe('booking');
  });
});

describe('shared payloads (AAN-003)', () => {
  it('finds the link in text when url is empty (Android)', () => {
    expect(linkUrlOf({ text: 'https://example.com/x' })).toBe('https://example.com/x');
  });
  it('uses title and the other words as the note, not the link itself', () => {
    const p = { title: 'Nice cafe', url: 'https://example.com/c', text: 'Nice cafe https://example.com/c worth a visit' };
    expect(linkNotesOf(p)).toContain('Nice cafe');
    expect(linkNotesOf(p)).not.toContain('https://');
  });
  it('gives booking text', () => {
    expect(bookingTextOf({ text: '  hello  ' })).toBe('hello');
    expect(bookingTextOf({})).toBeNull();
  });
});

describe('drag and paste detection (AAN-004)', () => {
  it('recognises file and link drags', () => {
    expect(dragHasFiles({ types: ['Files'] })).toBe(true);
    expect(dragHasFiles({ types: ['text/plain'] })).toBe(false);
    expect(dragHasUrl({ types: ['text/uri-list', 'text/plain'] })).toBe(true);
  });
  it('knows an images-only drag', () => {
    expect(dragIsImagesOnly({ items: [{ kind: 'file', type: 'image/png' }] })).toBe(true);
    expect(dragIsImagesOnly({ items: [{ kind: 'file', type: 'application/pdf' }] })).toBe(false);
    expect(dragIsImagesOnly({ items: [] })).toBe(false);
  });
  it('reads the first real URL from a uri-list', () => {
    expect(urlFromUriList('# comment\r\nhttps://a.test/x\r\nhttps://b.test')).toBe('https://a.test/x');
    expect(urlFromUriList('file:///etc/passwd')).toBeNull();
  });
  it('knows editable elements', () => {
    const input = document.createElement('input');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    const div = document.createElement('div');
    expect(isEditableElement(input)).toBe(true);
    expect(isEditableElement(document.createElement('textarea'))).toBe(true);
    expect(isEditableElement(checkbox)).toBe(false);
    expect(isEditableElement(div)).toBe(false);
    expect(isEditableElement(null)).toBe(false);
  });
  it('knows the trip Photos view', () => {
    expect(isTripPhotosView('/trips/5', '?view=photos')).toBe(true);
    expect(isTripPhotosView('/trips/5', '?view=places')).toBe(false);
    expect(isTripPhotosView('/dashboard', '?view=photos')).toBe(false);
  });
});

describe('describeImportError (AAN-005)', () => {
  it('explains a 404 for text and images as an old server', () => {
    expect(describeImportError(httpError(404), 'text')).toMatch(/pasted text/);
    expect(describeImportError(httpError(404), 'image')).toMatch(/photos/);
  });
  it('explains a 415', () => {
    expect(describeImportError(httpError(415), 'image')).toMatch(/JPEG, PNG, WebP or HEIC/);
  });
  it('shows the server reason for a 400', () => {
    expect(describeImportError(httpError(400, 'Text is too long'), 'text')).toBe('Text is too long');
    expect(describeImportError(httpError(400), 'text')).toMatch(/couldn't use that/);
  });
});
