import { Router } from 'express';
import { libraryController } from '../controllers/library.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

/**
 * @openapi
 * /api/library/summary:
 *   get:
 *     summary: Counts, the next trip, and the newest photos and places for the Library page
 *     description: >
 *       Each count follows the same rule as the page it links to (places on completed trips, meals
 *       on trips shared with the user, and so on), so the numbers agree.
 *     tags: [Library]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: The Library summary }
 *       401: { description: Not signed in }
 */
router.get('/summary', libraryController.getSummary);

export default router;
