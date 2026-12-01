import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { searchController } from '../controllers/search.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Rate limiting for search endpoint - prevents abuse of expensive search queries
const searchLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // 30 requests per minute per IP
  message: 'Too many searches. Wait a few minutes and try again.',
  standardHeaders: true,
  legacyHeaders: false,
});

// All search routes require authentication
router.use(authenticate);
router.use(searchLimiter);
/**
 * @openapi
 * /api/search:
 *   get:
 *     summary: Global search across the user's trips and everything in them
 *     description: >
 *       Case-insensitive substring search over trips, places, journal entries, photo captions, trip
 *       series, activities, transportation (from/to text, carrier, flight or vehicle number,
 *       confirmation), lodging (name, confirmation), custom items, food log entries (restaurant, dish)
 *       and expenses (description). Only trips the user owns are searched. Each result carries a `url`
 *       that opens the item in the app.
 *     tags: [Search]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: q
 *         required: true
 *         schema:
 *           type: string
 *         description: Search query string
 *       - in: query
 *         name: type
 *         schema:
 *           type: string
 *           enum: [all, trip, location, photo, journal, trip-series, activity, transportation, lodging, custom, food, expense]
 *           default: all
 *         description: Limit the search to one result type
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 20
 *         description: Maximum results overall (with type=all each type gets a small share)
 *     responses:
 *       200:
 *         description: Results, newest first, wrapped in the standard envelope
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 data:
 *                   type: object
 *                   properties:
 *                     total:
 *                       type: integer
 *                     results:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           id:
 *                             type: integer
 *                           type:
 *                             type: string
 *                             enum: [trip, location, photo, journal, trip-series, activity, transportation, lodging, custom, food, expense]
 *                           tripId:
 *                             type: integer
 *                             description: Set for everything that lives inside a trip
 *                           tripTitle:
 *                             type: string
 *                           title:
 *                             type: string
 *                           subtitle:
 *                             type: string
 *                             description: Date in the item's own timezone, plus city or detail
 *                           url:
 *                             type: string
 *                             description: "In-app link, e.g. /trips/3?tab=lodging&edit=9 or /trips/3?tab=photos&photo=10"
 *                           thumbnail:
 *                             type: string
 *                           date:
 *                             type: string
 *                             format: date-time
 *       400:
 *         description: Missing search query
 *       401:
 *         description: Unauthorized
 */
router.get('/', searchController.globalSearch);

export default router;
