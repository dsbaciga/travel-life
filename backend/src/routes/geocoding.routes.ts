import { Router } from 'express';
import googleMapsController from '../controllers/googleMaps.controller';
import { authenticate } from '../middleware/auth';
import { externalApiLimiter } from '../middleware/rateLimit';

const router = Router();

router.use(authenticate);

router.get('/search', googleMapsController.searchPlaces);
router.get('/reverse', googleMapsController.reverseGeocode);
router.post('/resolve-google-url', externalApiLimiter, googleMapsController.resolveGoogleUrl);

export default router;
