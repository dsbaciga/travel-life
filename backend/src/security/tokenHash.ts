import crypto from 'crypto';

/**
 * SHA-256 (hex) of a secret token, for storing or looking it up without keeping
 * the token itself. For long random tokens only; passwords go through bcrypt.
 */
export const hashToken = (token: string): string =>
  crypto.createHash('sha256').update(token).digest('hex');
