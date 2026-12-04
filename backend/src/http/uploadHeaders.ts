import type { Response } from 'express';
import { extname } from 'path';

/**
 * Extensions an upload may be rendered inline as. `express.static` and
 * `res.sendFile` derive `Content-Type` from the extension, and uploads share the
 * app's origin, so a stored file that the browser would treat as a document or
 * script (`.html`, `.svg`, `.js`, ...) is stored XSS. New uploads are named
 * after their detected type (`photo.service.ts`); this covers files stored
 * before that, and anything placed in the directory by a restore.
 */
export const INLINE_UPLOAD_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.heic', '.heif', '.tif', '.tiff', '.dng',
  '.mp4', '.mov', '.m4v', '.avi', '.mkv', '.webm', '.mpg', '.mpeg', '.3gp', '.3g2',
  '.pdf',
]);

/**
 * Forces non-inline upload extensions to download as `application/octet-stream`
 * so browsers cannot interpret stored `.html`, `.svg`, or `.js` files as
 * active content on the app's origin.
 *
 * @param res - Express response whose headers are updated before sending the file
 * @param filePath - Filesystem path of the upload being served
 */
export function applyUploadContentHeaders(res: Response, filePath: string): void {
  if (!INLINE_UPLOAD_EXTENSIONS.has(extname(filePath).toLowerCase())) {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment');
  }
}
