import { Router } from 'express';
import googlePhotosController from '../controllers/googlePhotos.controller';
import { authenticate, authenticateMedia } from '../middleware/auth';
import { externalApiLimiter } from '../middleware/rateLimit';

const router = Router();

// Public OAuth callback — Google redirects here without an Authorization header;
// user identity is bound to the single-use PKCE/state parameter.
router.get('/auth/callback', googlePhotosController.handleCallback);

// Preview thumbnail proxy supports httpOnly cookie auth for browser <img> elements
router.get('/picker/preview', authenticateMedia, googlePhotosController.getPreviewThumbnail);

// All remaining Google Photos routes require standard Bearer authentication
router.use(authenticate);

// Settings & OAuth management
router.get('/settings', googlePhotosController.getSettings);
router.put('/settings', googlePhotosController.updateSettings);
router.post('/auth/url', googlePhotosController.getAuthUrl);
router.post('/auth/disconnect', googlePhotosController.disconnect);

// Picker API session lifecycle
router.post('/picker/session', googlePhotosController.createPickerSession);
router.get('/picker/session/:sessionId', googlePhotosController.getPickerSession);
router.delete('/picker/session/:sessionId', googlePhotosController.deletePickerSession);
router.get('/picker/session/:sessionId/items', googlePhotosController.listPickedItems);

// Local download import into a trip
router.post('/import', externalApiLimiter, googlePhotosController.importPhotos);

export default router;
