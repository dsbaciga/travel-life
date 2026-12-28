import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { authenticateBrowserExtension } from '../middleware/browserExtensionAuth';
import {
  browserExtensionConnectionController,
  browserExtensionController,
} from '../controllers/browserExtension.controller';

/**
 * Browser extension routes, mounted at /api/browser-extension.
 *
 * Two authentication schemes share this prefix, so it is applied route by route
 * and never with router.use(): `/connections` is the web app's (a signed-in
 * session), the rest is the extension's (its own `tlx_` token).
 */
const router = Router();

/**
 * @openapi
 * /api/browser-extension/connections:
 *   get:
 *     summary: List the browsers connected to your account, newest first
 *     tags: [Browser Extension]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "[{ id, name, createdAt, lastUsedAt }]"
 *       401:
 *         description: Unauthorized
 *   post:
 *     summary: Connect a browser and get its token, which is shown only in this response
 *     tags: [Browser Extension]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *                 maxLength: 100
 *                 default: Chrome
 *     responses:
 *       201:
 *         description: "{ id, name, createdAt, lastUsedAt, token }"
 *       400:
 *         description: Validation error, or 10 browsers are already connected
 *       401:
 *         description: Unauthorized
 */
router.get('/connections', authenticate, browserExtensionConnectionController.getConnections);
router.post('/connections', authenticate, browserExtensionConnectionController.createConnection);

/**
 * @openapi
 * /api/browser-extension/connections/{id}:
 *   delete:
 *     summary: Disconnect a browser
 *     tags: [Browser Extension]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Disconnected
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Not found
 */
router.delete(
  '/connections/:id',
  authenticate,
  browserExtensionConnectionController.deleteConnection
);

/**
 * @openapi
 * /api/browser-extension/context:
 *   get:
 *     summary: The account and the trips the extension can save links to
 *     description: >
 *       Trips you own or can edit, not archived. The trip you are on first (in
 *       progress, or planned with today in its dates), then upcoming by start
 *       date, undated, past (newest first) and cancelled last. `userId` is the
 *       stable identifier of the account.
 *     tags: [Browser Extension]
 *     security:
 *       - browserExtensionToken: []
 *     responses:
 *       200:
 *         description: "{ userId, username, trips: [{ id, title, startDate, endDate, status }] }"
 *       401:
 *         description: Unknown or revoked token
 */
router.get('/context', authenticateBrowserExtension, browserExtensionController.getContext);

/**
 * @openapi
 * /api/browser-extension/links:
 *   post:
 *     summary: Save a link to the inbox or to a trip
 *     tags: [Browser Extension]
 *     security:
 *       - browserExtensionToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [url]
 *             properties:
 *               url:
 *                 type: string
 *                 format: uri
 *                 maxLength: 2048
 *               tripId:
 *                 type: integer
 *                 nullable: true
 *                 description: Omit or null to leave the link in the inbox
 *               title:
 *                 type: string
 *                 maxLength: 1000
 *               notes:
 *                 type: string
 *     responses:
 *       201:
 *         description: The saved link
 *       400:
 *         description: Validation error, or URL rejected as internal/private
 *       401:
 *         description: Unknown or revoked token
 *       403:
 *         description: You can view this trip but not edit it
 *       404:
 *         description: Trip not found
 */
router.post('/links', authenticateBrowserExtension, browserExtensionController.createLink);

/**
 * @openapi
 * /api/browser-extension/connection:
 *   delete:
 *     summary: The extension disconnects itself
 *     tags: [Browser Extension]
 *     security:
 *       - browserExtensionToken: []
 *     responses:
 *       200:
 *         description: Disconnected
 *       401:
 *         description: Unknown or revoked token
 */
router.delete(
  '/connection',
  authenticateBrowserExtension,
  browserExtensionController.revokeOwnConnection
);

export default router;
