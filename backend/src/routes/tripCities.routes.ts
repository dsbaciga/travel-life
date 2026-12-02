import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { tripCitiesController } from '../controllers/tripCities.controller';

/**
 * @openapi
 * /api/trips/{tripId}/cities:
 *   get:
 *     summary: The trip's places grouped by city, with the items at each place
 *     description: >
 *       Groups the trip's places by (countryCode, city); places with an unknown city go into one
 *       group with city null, always last. Cities are ordered by the earliest dated item they
 *       hold (activity start, lodging check-in, custom item start, journal day, transport
 *       departure or arrival, photo taken time). For each place it lists the activities,
 *       lodgings, custom items, food log entries, journal entries and transportation (as start
 *       and/or end) that point at it, plus the photo count and up to four photo ids for
 *       thumbnails. A place nothing points at has saved true. View access is enough.
 *     tags: [Locations]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: tripId
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: City groups in trip order
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status: { type: string, example: success }
 *                 data:
 *                   type: object
 *                   properties:
 *                     cities:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           key: { type: string }
 *                           city: { type: string, nullable: true }
 *                           countryCode: { type: string, nullable: true }
 *                           firstDate: { type: string, format: date-time, nullable: true }
 *                           itemCount: { type: integer }
 *                           photoCount: { type: integer }
 *                           places:
 *                             type: array
 *                             items:
 *                               type: object
 *                               properties:
 *                                 place: { type: object, description: "id, parentId, name, address, city, countryCode, latitude, longitude, categoryId, isFavorite, excludeFromMap" }
 *                                 saved: { type: boolean }
 *                                 firstDate: { type: string, format: date-time, nullable: true }
 *                                 activities: { type: array, items: { type: object } }
 *                                 lodgings: { type: array, items: { type: object } }
 *                                 customItems: { type: array, items: { type: object } }
 *                                 foodLogEntries: { type: array, items: { type: object } }
 *                                 journalEntries: { type: array, items: { type: object } }
 *                                 transportation: { type: array, items: { type: object } }
 *                                 photoCount: { type: integer }
 *                                 photoIds: { type: array, items: { type: integer } }
 *       404: { description: Trip not found }
 */
const router = Router({ mergeParams: true });
router.use(authenticate);
router.get('/', tripCitiesController.getTripCities);

export default router;
