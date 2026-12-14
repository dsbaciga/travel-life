import { describe, it, expect } from '@jest/globals';
import { isBackupLocked, withBackupLock } from '../backupLock';

describe('withBackupLock', () => {
  it('refuses a second run for the same user with 409, and lets other users through', async () => {
    let finish!: () => void;
    const first = withBackupLock(1, () => new Promise<void>((resolve) => (finish = resolve)));
    await expect(withBackupLock(1, async () => 'x')).rejects.toMatchObject({ statusCode: 409 });
    await expect(withBackupLock(2, async () => 'ok')).resolves.toBe('ok');
    finish();
    await first;
    expect(isBackupLocked(1)).toBe(false);
  });

  it('releases the lock when the work fails', async () => {
    await expect(withBackupLock(1, async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(isBackupLocked(1)).toBe(false);
  });
});
