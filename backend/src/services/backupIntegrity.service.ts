import crypto from 'crypto';
import config from '../config';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import { BackupDataSchema, type BackupData } from '../types/backup.types';

/**
 * Compute an HMAC-SHA256 signature over the given data using the JWT secret.
 * The data should NOT contain the integrity field itself.
 */
export function computeBackupHmac(data: unknown): string {
  return crypto.createHmac('sha256', config.jwt.secret).update(JSON.stringify(data)).digest('hex');
}

/**
 * Returns the backup with its `integrity` field attached. Every backup written
 * by this application (manual download or scheduled file) must go through this,
 * because restore rejects files without a valid signature.
 */
export function signBackup<T extends object>(data: T) {
  return {
    ...data,
    integrity: {
      algorithm: 'hmac-sha256' as const,
      signature: computeBackupHmac(data),
    },
  };
}

/**
 * Check the integrity signature of a backup file and parse it. Used by the local restore and the
 * Google Drive restore, so both apply the same rules.
 *
 * The signature is MANDATORY. A backup file is fully attacker-controlled input that is written
 * straight into the user's records (including file paths that later reach fs.unlink()), so an
 * unsigned file must not be trusted.
 *
 * ESCAPE HATCH: backups created before HMAC signing was introduced carry no `integrity` field.
 * Rather than locking users out of their own old backups permanently, an operator can set
 * ALLOW_UNSIGNED_BACKUP_RESTORE=true to accept them. This is deliberately an env var and not a
 * request flag, which would let any caller opt out of the check. Restore the old backup once,
 * then re-export to get a signed file and unset it.
 *
 * @throws AppError 400 when the signature is missing, malformed or wrong, or the data is not a valid backup
 */
export function verifyAndParseBackup(rawBackupData: unknown, userId: number): BackupData {
  const allowUnsigned = process.env.ALLOW_UNSIGNED_BACKUP_RESTORE === 'true';
  const raw = rawBackupData as { integrity?: { algorithm?: unknown; signature?: unknown } } | null | undefined;

  if (raw && raw.integrity) {
    const { integrity, ...dataWithoutIntegrity } = raw;

    if (integrity.algorithm !== 'hmac-sha256') {
      throw new AppError(`Unsupported integrity algorithm: ${String(integrity.algorithm)}`, 400);
    }

    if (typeof integrity.signature !== 'string' || !/^[0-9a-fA-F]+$/.test(integrity.signature)) {
      throw new AppError('This backup is missing a valid integrity signature.', 400);
    }

    const expectedSignature = computeBackupHmac(dataWithoutIntegrity);

    const sigBuffer = Buffer.from(integrity.signature, 'hex');
    const expectedBuffer = Buffer.from(expectedSignature, 'hex');
    if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
      throw new AppError(
        "This backup didn't pass its integrity check. It may have been changed after it was made, or it may come from a server with a different JWT_SECRET.",
        400
      );
    }
  } else if (allowUnsigned) {
    logger.warn(
      'Restoring UNSIGNED backup — ALLOW_UNSIGNED_BACKUP_RESTORE is enabled. ' +
        'Unset it once legacy backups have been re-exported.',
      { userId }
    );
  } else {
    logger.warn('Rejected restore of a backup with no integrity signature', { userId });
    throw new AppError(
      'This backup has no integrity signature and cannot be restored. Backups created by this ' +
        'application are signed; re-export a fresh backup, or ask an administrator to set ' +
        'ALLOW_UNSIGNED_BACKUP_RESTORE=true to restore a legacy unsigned file.',
      400
    );
  }

  // Zod strips the integrity field
  return BackupDataSchema.parse(rawBackupData);
}

export default { computeBackupHmac, signBackup, verifyAndParseBackup };
