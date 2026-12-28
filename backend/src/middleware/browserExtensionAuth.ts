import { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/errors';
import browserExtensionService from '../services/browserExtension.service';
import { BrowserExtensionPrincipal } from '../types/browserExtension.types';

declare global {
  namespace Express {
    interface Request {
      browserExtension?: BrowserExtensionPrincipal;
    }
  }
}

/**
 * Authenticates the browser extension by its own token.
 *
 * Deliberately sets `req.browserExtension` and never `req.user`: everything that
 * reads `req.user` treats it as a signed-in session, and this token is not one.
 */
export const authenticateBrowserExtension = async (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(
        "This browser isn't connected. Connect it again from Settings in Travel Life.",
        401
      );
    }

    req.browserExtension = await browserExtensionService.authenticateToken(
      authHeader.substring(7)
    );
    next();
  } catch (error) {
    // Anything else (a database fault) stays a 500, so the extension does not
    // take a passing outage for a revoked token.
    next(error);
  }
};
