import { AppError } from '../../errors/errors';

const BUSY_MESSAGE = 'A backup or restore is already running. Wait for it to finish and try again.';

const locked = new Set<number>();

export function isBackupLocked(userId: number): boolean {
  return locked.has(userId);
}

/**
 * Run one Google Drive backup or any restore at a time per user; a second one answers 409. A backup
 * reads trips one by one, so a restore replacing them halfway would leave trips out of the file.
 */
export async function withBackupLock<T>(userId: number, work: () => Promise<T>): Promise<T> {
  if (locked.has(userId)) throw new AppError(BUSY_MESSAGE, 409);
  locked.add(userId);
  try {
    return await work();
  } finally {
    locked.delete(userId);
  }
}
