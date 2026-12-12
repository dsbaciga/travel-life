/**
 * The PWA share-target stash, shared by the service worker (which writes it) and
 * the app (which reads and deletes it). Pure helpers only: no DOM, no React.
 *
 * Any website can POST to the share path, so everything here is a limit or a
 * check. The stash only parks the payload; the user confirms in the sheet.
 */

export const SHARE_PATH = '/share-target';
export const SHARE_CACHE = 'share-target-stash';
/** A stash older than this is treated as gone. */
export const SHARE_TTL_MS = 15 * 60 * 1000;
export const SHARE_MAX_FILES = 5;
export const SHARE_MAX_FILE_BYTES = 25 * 1024 * 1024;
export const SHARE_MAX_TOTAL_BYTES = 60 * 1024 * 1024;
export const SHARE_MAX_TEXT = 60_000;
export const SHARE_MAX_URL = 2048;
export const SHARE_MAX_TITLE = 300;
/** Most stashes kept at once; the oldest go first, so a hostile page cannot fill storage. */
export const SHARE_MAX_STASHES = 3;

export type ShareErrorCode = 'too-large' | 'nothing' | 'unsupported';

export interface StashedFileMeta {
  name: string;
  type: string;
  size: number;
}

export interface StashMeta {
  createdAt: number;
  title: string;
  text: string;
  url: string;
  files: StashedFileMeta[];
}

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidShareId(id: string | null | undefined): id is string {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

const ALLOWED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.csv'];
const ALLOWED_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'text/csv',
];

/** True for the file types the sheet can do something with. */
export function isAllowedShareFile(file: { name: string; type: string }): boolean {
  const lower = file.name.toLowerCase();
  return (
    ALLOWED_TYPES.includes(file.type.toLowerCase()) ||
    ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))
  );
}

export function stashRequestUrl(id: string, part: 'meta' | number): string {
  return `${SHARE_PATH}-stash/${id}/${part === 'meta' ? 'meta' : `file-${part}`}`;
}

/** True when the stash has outlived its time to live. */
export function isStashExpired(meta: Pick<StashMeta, 'createdAt'>, now = Date.now()): boolean {
  return !Number.isFinite(meta.createdAt) || now - meta.createdAt > SHARE_TTL_MS;
}

/** Trims text fields and drops files that are of a type or size the sheet will not take. */
export function sanitizeShare(input: {
  title?: unknown;
  text?: unknown;
  url?: unknown;
  files: Array<{ name: string; type: string; size: number }>;
}): { title: string; text: string; url: string; keep: number[]; error?: ShareErrorCode } {
  const str = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const title = str(input.title, SHARE_MAX_TITLE);
  const text = str(input.text, SHARE_MAX_TEXT);
  const rawUrl = str(input.url, SHARE_MAX_URL);
  const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';

  const keep: number[] = [];
  let total = 0;
  let sawTooLarge = false;
  input.files.forEach((file, index) => {
    if (!isAllowedShareFile(file) || file.size <= 0) return;
    if (file.size > SHARE_MAX_FILE_BYTES || total + file.size > SHARE_MAX_TOTAL_BYTES) {
      sawTooLarge = true;
      return;
    }
    if (keep.length >= SHARE_MAX_FILES) return;
    total += file.size;
    keep.push(index);
  });

  if (keep.length === 0 && !text && !url) {
    return { title, text, url, keep, error: sawTooLarge ? 'too-large' : input.files.length > 0 ? 'unsupported' : 'nothing' };
  }
  return { title, text, url, keep };
}

/** Plain-language text for the error code the service worker puts in the redirect. */
export function describeShareError(code: string | null): string {
  switch (code) {
    case 'too-large':
      return 'That was too large to share. Files can be up to 25 MB.';
    case 'unsupported':
      return 'That file type can\'t be read. Share a PDF, a photo or a CSV.';
    case 'nothing':
      return 'Nothing came through with that share.';
    case 'lost':
      return 'That share didn\'t reach the app. Open Add and choose the file or paste the link.';
    default:
      return 'Nothing was shared.';
  }
}
