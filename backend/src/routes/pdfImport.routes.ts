import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { pdfImportController } from '../controllers/pdfImport.controller';
import { authenticate } from '../middleware/auth';
import { aiLimiter } from '../middleware/rateLimit';

const router = Router();
router.use(authenticate);

// PDF upload triggers an LLM parsing pass — share the per-user aiLimiter
// (default 20/hour) so a single account can't drain the shared LLM quota.
// Must be applied AFTER `authenticate` (above) so it keys off req.user.id.

// The file type is decided from the bytes in the service (PDF, or a JPEG, PNG,
// WebP or HEIC image), never from the client's MIME type or file name, so no
// fileFilter here. Images are further limited to 10 MB there.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB
});

// Wrap multer to return proper 400/413 errors instead of letting them bubble to the 500 handler
function uploadSingle(req: Request, res: Response, next: NextFunction): void {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) { next(); return; }
    if (err instanceof multer.MulterError) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      res.status(status).json({ status: 'error', message: err.message });
      return;
    }
    next(err);
  });
}

// IMPORTANT: Static sub-paths must be registered before parameterized /:id

/**
 * @openapi
 * /api/pdf-imports/upload:
 *   post:
 *     summary: Import bookings from a PDF or a screenshot
 *     description: >
 *       Multipart field `file`: a PDF, or a JPEG, PNG, WebP or HEIC image (25 MB; images 10 MB).
 *       The type is checked from the file's bytes. Reading happens in the background; poll
 *       `GET /api/pdf-imports/{id}`. Optional field `tripId` hints which of the user's trips it belongs to.
 *       Shares the AI rate limit. 400 for an unsupported file, 409 when the user already has an import
 *       waiting or being read, 413 when too large, 422 for an unreadable image, 503 when AI is not set up.
 *     responses:
 *       201: { description: The import record, with queuePosition }
 */
router.post('/upload', aiLimiter, uploadSingle, pdfImportController.uploadPdf);

/**
 * @openapi
 * /api/pdf-imports/text:
 *   post:
 *     summary: Import bookings from pasted text (an email, a confirmation page)
 *     description: >
 *       JSON `{ text, tripId? }`, text 1 to 50,000 characters. Same queue, rate limit, 409 busy rule,
 *       cancel and reparse as an upload; returns the same payload. The text is stored as a .txt file.
 *     responses:
 *       201: { description: The import record, with queuePosition }
 */
router.post('/text', aiLimiter, pdfImportController.submitText);
router.get('/pending/count', pdfImportController.getPendingCount);
router.get('/pending', pdfImportController.getPendingEntities);
router.put('/pending/:id', pdfImportController.updatePendingEntity);
router.post('/pending/:id/accept', pdfImportController.acceptPendingEntity);
router.post('/pending/:id/reject', pdfImportController.rejectPendingEntity);
router.get('/', pdfImportController.getPdfImports);
router.get('/:id', pdfImportController.getPdfImportById);

/**
 * @openapi
 * /api/pdf-imports/{id}/trip-suggestion:
 *   get:
 *     summary: Title and dates to pre-fill "Create a trip from this"
 *     description: >
 *       Computed from the import's pending items. Dates are the bookings' local calendar days
 *       (YYYY-MM-DD), not UTC days; they and the title can be null or generic and are for the user to confirm.
 *     responses:
 *       200: { description: "{ title, startDate, endDate }" }
 */
router.get('/:id/trip-suggestion', pdfImportController.suggestTrip);

/**
 * @openapi
 * /api/pdf-imports/{id}/accept-all:
 *   post:
 *     summary: Accept the pending items of one import into one trip
 *     description: >
 *       Body: exactly one of `tripId` (an existing trip of the user) or `newTrip` `{ title, startDate, endDate }`
 *       (made through the normal trip service), plus optional `items` `[{ id, overrides? }]` to accept only
 *       those. Returns 200 with per-item results (`accepted`, `already_accepted`, `skipped`, `failed`), so it
 *       is safe to retry and a double click never creates a duplicate. 409 while another accept-all for the
 *       same import is running. If a new trip ends up with no accepted item it is removed again
 *       (`tripId: null`).
 *     responses:
 *       200: { description: "{ tripId, tripCreated, accepted, failed, results[] }" }
 */
router.post('/:id/accept-all', pdfImportController.acceptAll);
// Reparse re-invokes the LLM, so it shares the same per-user budget.
router.post('/:id/reparse', aiLimiter, pdfImportController.reparseImport);
router.delete('/:id', pdfImportController.deletePdfImport);

export default router;
