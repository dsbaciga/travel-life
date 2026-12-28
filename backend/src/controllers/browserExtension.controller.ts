import { Request } from 'express';
import '../middleware/browserExtensionAuth';
import browserExtensionService from '../services/browserExtension.service';
import savedLinkService from '../services/savedLink.service';
import { createConnectionSchema, BrowserExtensionPrincipal } from '../types/browserExtension.types';
import { createSavedLinkSchema } from '../types/savedLink.types';
import { createCrudController } from '../prisma/crudHelpers';
import { asyncHandler } from '../http/asyncHandler';
import { parseId } from '../http/parseId';
import { AppError } from '../errors/errors';

/** Managed by the signed-in user from Settings. */
export const browserExtensionConnectionController = createCrudController({
  service: browserExtensionService,
  handlers: {
    getConnections: {
      method: 'getConnections',
      buildArgs: (userId) => [userId],
    },
    createConnection: {
      method: 'createConnection',
      statusCode: 201,
      bodySchema: createConnectionSchema,
      // The service rechecks the token's password version under a row lock.
      buildArgs: (userId, req, body) => [userId, body, req.user?.passwordVersion ?? 0],
    },
    deleteConnection: {
      method: 'deleteConnection',
      buildArgs: (userId, req) => [userId, parseId(req.params.id)],
    },
  },
});

function requireExtension(req: Request): BrowserExtensionPrincipal {
  if (!req.browserExtension) {
    throw new AppError('This browser isn\'t connected.', 401);
  }
  return req.browserExtension;
}

/**
 * Called by the extension itself. Hand-written because `createCrudController`
 * takes its user from `req.user`, which these routes never set.
 */
export const browserExtensionController = {
  getContext: asyncHandler(async (req, res) => {
    const { userId } = requireExtension(req);
    const data = await browserExtensionService.getContext(userId);
    res.json({ status: 'success', data });
  }),

  createLink: asyncHandler(async (req, res) => {
    const { userId } = requireExtension(req);
    const data = await savedLinkService.createSavedLink(
      userId,
      createSavedLinkSchema.parse(req.body)
    );
    res.status(201).json({ status: 'success', data });
  }),

  revokeOwnConnection: asyncHandler(async (req, res) => {
    const { userId, connectionId } = requireExtension(req);
    const data = await browserExtensionService.deleteConnection(userId, connectionId);
    res.json({ status: 'success', data });
  }),
};
