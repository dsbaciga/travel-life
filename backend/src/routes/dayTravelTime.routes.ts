import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { travelTimesLimiter } from '../middleware/rateLimit';
import { dayTravelTimeController } from '../controllers/dayTravelTime.controller';

/**
 * @openapi
 * /api/trips/{tripId}/travel-times:
 *   post:
 *     summary: Travel time between coordinate pairs, for the gaps between a day's items (view access)
 *     tags: [Trips]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [pairs]
 *             properties:
 *               pairs:
 *                 type: array
 *                 minItems: 1
 *                 maxItems: 20
 *                 items:
 *                   type: object
 *                   required: [from, to]
 *                   properties:
 *                     from: { type: object, properties: { latitude: { type: number }, longitude: { type: number } } }
 *                     to: { type: object, properties: { latitude: { type: number }, longitude: { type: number } } }
 *     responses:
 *       200:
 *         description: One result per pair, in order. Short hops are walked, longer ones driven; source says route or estimate.
 *       400: { description: Invalid or too many pairs }
 *       404: { description: Trip not found }
 */
// mergeParams to access :tripId from the parent mount path
const router = Router({ mergeParams: true });
router.use(authenticate);
router.post('/', travelTimesLimiter, dayTravelTimeController.getTravelTimes);

export default router;
