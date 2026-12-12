import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { asyncHandler } from '../http/asyncHandler';
import { authenticate } from '../middleware/auth';
import quickCaptureService from '../services/quickCapture.service';

const router = Router();

const quickCaptureLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many quick-capture requests. Wait a moment and try again.',
  standardHeaders: true,
  legacyHeaders: false,
});

const parseBodySchema = z.object({
  text: z.string().trim().min(1).max(500),
  todayKey: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  defaultCurrency: z
    .string()
    .regex(/^[A-Za-z]{3}$/)
    .optional(),
});

router.use(authenticate);
router.use(quickCaptureLimiter);

router.post('/parse', asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ status: 'error', message: 'Unauthorized' });
    return;
  }

  const parsedBody = parseBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ status: 'error', message: 'Invalid quick-capture input' });
    return;
  }

  const result = await quickCaptureService.parseWithLlm(userId, parsedBody.data);
  res.json({ status: 'success', data: result });
}));

export default router;
