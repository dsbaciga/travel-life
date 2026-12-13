import { Router } from 'express';
import multer from 'multer';
import googleMapsController from '../controllers/googleMaps.controller';
import { authenticate, authenticateMedia } from '../middleware/auth';
import { externalApiLimiter, importBatchLimiter } from '../middleware/rateLimit';

const router = Router();

const takeoutUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max for Takeout JSON/CSV
});

// 2D Map Tiles proxy supports httpOnly cookie auth for Leaflet <img> tile requests
router.get('/tiles/:mapType/:theme/:z/:x/:y', authenticateMedia, googleMapsController.getTile);

// All remaining Google Maps endpoints require Bearer authentication
router.use(authenticate);

// Settings & validation
router.get('/settings', googleMapsController.getSettings);
router.put('/settings', googleMapsController.updateSettings);
router.delete('/settings/key', googleMapsController.clearKey);
router.post('/settings/test', externalApiLimiter, googleMapsController.testConnection);

// Takeout saved places import (preview + commit)
router.post('/import/takeout/preview', externalApiLimiter, takeoutUpload.single('file'), googleMapsController.previewTakeout);
router.post('/import/takeout/commit', importBatchLimiter, googleMapsController.commitTakeout);

export default router;
