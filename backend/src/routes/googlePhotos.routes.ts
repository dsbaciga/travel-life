import { Router } from 'express';
import googlePhotosController from '../controllers/googlePhotos.controller';
import { authenticate, authenticateMedia } from '../middleware/auth';
import { importBatchLimiter } from '../middleware/rateLimit';

const router = Router();

// Preview thumbnail proxy supports httpOnly cookie auth for browser <img> elements
router.get('/picker/preview', authenticateMedia, googlePhotosController.getPreviewThumbnail);

// All remaining Google Photos routes require standard Bearer authentication
router.use(authenticate);

// Connecting the account lives in /api/google-auth.

// Picker API session lifecycle
router.post('/picker/session', googlePhotosController.createPickerSession);
router.get('/picker/session/:sessionId', googlePhotosController.getPickerSession);
router.delete('/picker/session/:sessionId', googlePhotosController.deletePickerSession);
router.get('/picker/session/:sessionId/items', googlePhotosController.listPickedItems);

// Local download import into a trip
router.post('/import', importBatchLimiter, googlePhotosController.importPhotos);

export default router;
