import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { openingChecksController } from '../controllers/openingChecks.controller';

/**
 * @openapi
 * /api/trips/{tripId}/opening-checks:
 *   get:
 *     summary: Whether each planned activity falls inside its place's opening hours
 *     description: >
 *       For every activity with a start time whose place has opening hours the service can fully
 *       read, returns OPEN or CLOSED at the start, judged in the place's time zone. A CLOSED
 *       verdict says whether the place is shut all day (weekday) or opens later (opensAt); an
 *       OPEN one says when it closes (closesAt, null when it never does) and whether the visit
 *       runs past closing. Hours that cannot be read with certainty are left out. View access
 *       is enough.
 *     tags: [Trips]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: tripId
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: The verdicts
 *       404: { description: Trip not found }
 */
const router = Router({ mergeParams: true });
router.use(authenticate);
router.get('/', openingChecksController.getTripOpeningChecks);

export default router;
