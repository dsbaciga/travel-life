import { Router } from 'express';
import googleAuthController from '../controllers/googleAuth.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

/**
 * @openapi
 * /api/google-auth/callback:
 *   get:
 *     summary: Google OAuth callback
 *     description: >
 *       Public. Google redirects here after the consent screen; the user is identified by a
 *       single-use state bound to a cookie, not by an Authorization header. Always answers with a
 *       redirect to Settings carrying `google_auth` (connected or error) and, when relevant, `reason`.
 *     tags: [Google]
 *     parameters:
 *       - in: query
 *         name: code
 *         schema: { type: string }
 *       - in: query
 *         name: state
 *         schema: { type: string }
 *       - in: query
 *         name: error
 *         schema: { type: string }
 *     responses:
 *       302:
 *         description: Redirect to Settings
 */
router.get('/callback', googleAuthController.handleCallback);

router.use(authenticate);

/**
 * @openapi
 * /api/google-auth/settings:
 *   get:
 *     summary: Get the Google account connection status
 *     description: Credential status, redirect URI, connected account email and which features are connected. Never returns secrets or tokens.
 *     tags: [Google]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Google account settings
 *       401:
 *         description: Unauthorized
 *   put:
 *     summary: Save or clear the Google OAuth Client ID and Client Secret
 *     description: Changing or clearing the credentials disconnects the Google account and turns automatic Drive backups off.
 *     tags: [Google]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               clientId: { type: string, nullable: true }
 *               clientSecret: { type: string, nullable: true }
 *     responses:
 *       200:
 *         description: Updated Google account settings
 *       400:
 *         description: Validation failed
 *       401:
 *         description: Unauthorized
 */
router.get('/settings', googleAuthController.getSettings);
router.put('/settings', googleAuthController.updateSettings);

/**
 * @openapi
 * /api/google-auth/url:
 *   post:
 *     summary: Start connecting Google Photos and/or Google Drive
 *     description: Returns the Google consent URL (PKCE S256, incremental scopes) and sets the `google_oauth_state` cookie.
 *     tags: [Google]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [features]
 *             properties:
 *               features:
 *                 type: array
 *                 items: { type: string, enum: [photos, drive] }
 *               returnTo:
 *                 type: string
 *                 enum: [integrations, backup]
 *                 default: integrations
 *     responses:
 *       200:
 *         description: "{ url }"
 *       400:
 *         description: Invalid request, or credentials not saved yet
 *       401:
 *         description: Unauthorized
 */
router.post('/url', googleAuthController.getAuthUrl);

/**
 * @openapi
 * /api/google-auth/disconnect:
 *   post:
 *     summary: Disconnect the Google account
 *     description: Revokes the Google grant for every feature, clears tokens and turns automatic Drive backups off. The Client ID and Secret stay.
 *     tags: [Google]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Updated Google account settings
 *       401:
 *         description: Unauthorized
 */
router.post('/disconnect', googleAuthController.disconnect);

export default router;
