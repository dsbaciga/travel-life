/**
 * Backup Integrity Service Tests
 *
 * Test cases:
 * - BIN-001: A correctly signed backup is verified and parsed
 * - BIN-002: A tampered backup is refused, and the message names a different JWT_SECRET as a cause
 * - BIN-003: A backup with no signature is refused unless ALLOW_UNSIGNED_BACKUP_RESTORE=true
 * - BIN-004: An unsupported algorithm or a non-hex signature is refused
 */
import { describe, it, expect, afterEach } from '@jest/globals';

jest.mock('../../config/database', () => ({ __esModule: true, default: {} }));
// The schema itself is covered by the restore tests; here it only needs to strip `integrity`.
jest.mock('../../types/backup.types', () => ({
  ...jest.requireActual<Record<string, unknown>>('../../types/backup.types'),
  BackupDataSchema: {
    parse: ({ integrity: _integrity, ...rest }: Record<string, unknown>) => rest,
  },
}));

import { signBackup, verifyAndParseBackup } from '../backupIntegrity.service';
import { BACKUP_VERSION } from '../../types/backup.types';

const baseBackup = () => ({
  version: BACKUP_VERSION,
  exportDate: '2026-12-13T00:00:00.000Z',
  user: { username: 'alice', email: 'alice@example.com' },
  trips: [],
});

describe('verifyAndParseBackup', () => {
  afterEach(() => {
    delete process.env.ALLOW_UNSIGNED_BACKUP_RESTORE;
  });

  it('BIN-001: verifies and parses a signed backup, after a JSON round trip', () => {
    const wire = JSON.parse(JSON.stringify(signBackup(baseBackup())));
    const parsed = verifyAndParseBackup(wire, 1);
    expect(parsed.version).toBe(BACKUP_VERSION);
    expect(parsed).not.toHaveProperty('integrity');
  });

  it('BIN-002: refuses a tampered backup and mentions JWT_SECRET', () => {
    const signed = JSON.parse(JSON.stringify(signBackup(baseBackup())));
    signed.user.username = 'mallory';
    expect(() => verifyAndParseBackup(signed, 1)).toThrow(/integrity check.*JWT_SECRET/);
  });

  it('BIN-003: refuses an unsigned backup unless the operator allows it', () => {
    expect(() => verifyAndParseBackup(baseBackup(), 1)).toThrow(/no integrity signature/);
    process.env.ALLOW_UNSIGNED_BACKUP_RESTORE = 'true';
    expect(verifyAndParseBackup(baseBackup(), 1).version).toBe(BACKUP_VERSION);
  });

  it('BIN-004: refuses an unsupported algorithm and a malformed signature', () => {
    expect(() =>
      verifyAndParseBackup({ ...baseBackup(), integrity: { algorithm: 'md5', signature: 'ab' } }, 1)
    ).toThrow(/Unsupported integrity algorithm/);
    expect(() =>
      verifyAndParseBackup({ ...baseBackup(), integrity: { algorithm: 'hmac-sha256', signature: 'zz' } }, 1)
    ).toThrow(/valid integrity signature/);
  });
});
