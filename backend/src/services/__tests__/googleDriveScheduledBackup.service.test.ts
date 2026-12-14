/**
 * Google Drive Scheduled Backup Service Tests
 *
 * Test cases:
 * - GDS-001: Daily schedule gives today's hour once it has passed, else yesterday's, in the user's zone
 * - GDS-002: Weekly schedule gives the last chosen weekday
 * - GDS-003: isBackupDue catches up once after downtime, including a late backup hour
 * - GDS-004: A failed backup is due again the next hour; a successful one is not
 * - GDS-005: An unknown timezone name runs in UTC
 * - GDS-006: Spring-forward and fall-back days still give exactly one backup per day
 * - GDS-007: One user's failure does not stop the others, and the failure alert is sent only on a transition
 * - GDS-008: A user whose backup is already running is skipped, and a second run overlapping the first does nothing
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

jest.mock('../googleDrive.service', () => ({
  __esModule: true,
  default: { runBackup: jest.fn(), isBusy: jest.fn() },
  scheduleTimezone: jest.requireActual<typeof import('../googleDrive.service')>('../googleDrive.service').scheduleTimezone,
}));
jest.mock('../pushNotification.service', () => ({ __esModule: true, default: { sendToUser: jest.fn() } }));
jest.mock('../_shared/userSettings', () => ({
  findGoogleDriveAutoBackupUsers: jest.fn(),
  getUserIntegrations: jest.fn(),
}));
jest.mock('../backup.service', () => ({ __esModule: true, default: {} }));
jest.mock('../restore.service', () => ({ __esModule: true, default: {} }));
jest.mock('../../config/database', () => ({ __esModule: true, default: {} }));

import googleDriveService from '../googleDrive.service';
import pushNotificationService from '../pushNotification.service';
import { findGoogleDriveAutoBackupUsers, getUserIntegrations } from '../_shared/userSettings';
import { AppError } from '../../errors/errors';
import googleDriveScheduledBackupService, { isBackupDue, latestScheduledAt } from '../googleDriveScheduledBackup.service';

const mockedRun = googleDriveService.runBackup as jest.MockedFunction<typeof googleDriveService.runBackup>;
const mockedBusy = googleDriveService.isBusy as jest.MockedFunction<typeof googleDriveService.isBusy>;
const mockedUsers = findGoogleDriveAutoBackupUsers as jest.MockedFunction<typeof findGoogleDriveAutoBackupUsers>;
const mockedGet = getUserIntegrations as jest.MockedFunction<typeof getUserIntegrations>;
const mockedPush = pushNotificationService.sendToUser as jest.MockedFunction<typeof pushNotificationService.sendToUser>;

const daily = (hour: number, timezone: string) => ({ frequency: 'daily', hour, dayOfWeek: 0, timezone });
const iso = (value: string) => new Date(value);

describe('latestScheduledAt', () => {
  it('GDS-001: daily, in the user zone', () => {
    // 03:00 in New York in December is 08:00Z.
    expect(latestScheduledAt(iso('2026-12-13T09:00:00Z'), daily(3, 'America/New_York')).toISOString()).toBe('2026-12-13T08:00:00.000Z');
    expect(latestScheduledAt(iso('2026-12-13T07:00:00Z'), daily(3, 'America/New_York')).toISOString()).toBe('2026-12-12T08:00:00.000Z');
    // Tokyo is a day ahead of the UTC clock here.
    expect(latestScheduledAt(iso('2026-12-13T20:00:00Z'), daily(3, 'Asia/Tokyo')).toISOString()).toBe('2026-12-13T18:00:00.000Z');
  });

  it('GDS-002: weekly, the last chosen weekday (Wednesday = 3)', () => {
    const schedule = { frequency: 'weekly', hour: 2, dayOfWeek: 3, timezone: 'UTC' };
    // 2026-12-13 is a Sunday; the Wednesday before is 2026-12-09.
    expect(latestScheduledAt(iso('2026-12-13T12:00:00Z'), schedule).toISOString()).toBe('2026-12-09T02:00:00.000Z');
    // On the Wednesday before the hour, it is still the week before.
    expect(latestScheduledAt(iso('2026-12-09T01:00:00Z'), schedule).toISOString()).toBe('2026-12-02T02:00:00.000Z');
    expect(latestScheduledAt(iso('2026-12-09T02:00:00Z'), schedule).toISOString()).toBe('2026-12-09T02:00:00.000Z');
    // Sunday as the chosen day.
    expect(latestScheduledAt(iso('2026-12-13T12:00:00Z'), { ...schedule, dayOfWeek: 0 }).toISOString()).toBe('2026-12-13T02:00:00.000Z');
  });
});

describe('isBackupDue', () => {
  const schedule = daily(23, 'UTC');

  it('GDS-003: a switched-on schedule waits for its next moment, and a late hour is caught up the next morning', () => {
    const switchedOn = iso('2026-12-13T10:00:00Z');
    expect(isBackupDue(iso('2026-12-13T22:10:00Z'), switchedOn, schedule)).toBe(false);
    expect(isBackupDue(iso('2026-12-13T23:10:00Z'), switchedOn, schedule)).toBe(true);
    // Server was down through 23:00; the next tick (04:10) still catches it up, once.
    expect(isBackupDue(iso('2026-12-14T04:10:00Z'), switchedOn, schedule)).toBe(true);
    expect(isBackupDue(iso('2026-12-14T05:10:00Z'), iso('2026-12-14T04:10:00Z'), schedule)).toBe(false);
  });

  it('GDS-003b: never run before means due', () => {
    expect(isBackupDue(iso('2026-12-13T10:00:00Z'), null, schedule)).toBe(true);
  });

  it('GDS-004: a failed run leaves the schedule unmoved, so the next hour tries again', () => {
    const last = iso('2026-12-12T23:10:00Z');
    expect(isBackupDue(iso('2026-12-13T23:10:00Z'), last, schedule)).toBe(true);
    expect(isBackupDue(iso('2026-12-14T00:10:00Z'), last, schedule)).toBe(true);
    expect(isBackupDue(iso('2026-12-14T00:10:00Z'), iso('2026-12-13T23:10:00Z'), schedule)).toBe(false);
  });

  it('GDS-005: an unknown zone name runs in UTC', async () => {
    mockedUsers.mockResolvedValue([
      { userId: 1, frequency: 'daily', hour: 3, dayOfWeek: 0, lastScheduledAt: iso('2026-12-12T03:10:00Z'), lastBackupStatus: 'success', timezone: 'Mars/Olympus' },
    ]);
    mockedBusy.mockReturnValue(false);
    mockedRun.mockResolvedValue({} as never);
    const result = await googleDriveScheduledBackupService.runDueBackups(iso('2026-12-13T03:10:00Z'));
    expect(result).toEqual({ attempted: 1, succeeded: 1, failed: 0 });
  });

  it.each([
    ['America/New_York', '2026-03-05', '2026-03-12', 2], // spring forward 2026-03-08, hour 02 does not exist
    ['America/New_York', '2026-10-29', '2026-11-05', 1], // fall back 2026-11-01, hour 01 happens twice
    ['Europe/Paris', '2026-03-26', '2026-04-02', 2],
    ['Europe/Paris', '2026-10-22', '2026-10-29', 2],
    ['Australia/Lord_Howe', '2026-10-01', '2026-10-08', 2],
  ])('GDS-006: %s around a clock change gives one backup a day', (timezone, from, to, hour) => {
    const schedule = daily(hour, timezone);
    const perDay = new Map<string, number>();
    const start = new Date(`${from}T00:10:00Z`);
    let last: Date | null = start; // switched on at the start, so the first moment is the next one
    // Hourly ticks at minute 10, as the cron does.
    for (let t = Date.parse(`${from}T00:10:00Z`); t < Date.parse(`${to}T00:10:00Z`); t += 3_600_000) {
      const now = new Date(t);
      if (isBackupDue(now, last, schedule)) {
        last = now;
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
        perDay.set(day, (perDay.get(day) ?? 0) + 1);
      }
    }
    const counts = [...perDay.values()];
    expect(Math.max(...counts)).toBe(1);
    expect(counts.length).toBeGreaterThanOrEqual(6);
  });
});

describe('runDueBackups', () => {
  const user = (userId: number, lastBackupStatus: string | null = 'success') => ({
    userId,
    frequency: 'daily',
    hour: 3,
    dayOfWeek: 0,
    lastScheduledAt: iso('2026-12-11T03:10:00Z'),
    lastBackupStatus,
    timezone: 'UTC',
  });
  const now = iso('2026-12-13T03:10:00Z');

  beforeEach(() => {
    jest.resetAllMocks();
    mockedBusy.mockReturnValue(false);
  });

  it('GDS-007: one failure does not stop the next user, and the first failure sends one alert', async () => {
    mockedUsers.mockResolvedValue([user(1), user(2), user(3, 'failed')]);
    mockedRun.mockRejectedValueOnce(new AppError('Google Drive is busy.', 503));
    mockedRun.mockResolvedValueOnce({} as never);
    mockedRun.mockRejectedValueOnce(new AppError('Google Drive is busy.', 503));
    mockedGet.mockResolvedValue({ googleDriveLastBackupStatus: 'failed' } as never);

    const result = await googleDriveScheduledBackupService.runDueBackups(now);

    expect(result).toEqual({ attempted: 3, succeeded: 1, failed: 2 });
    // User 1 went success -> failed: alert. User 3 was already failing: none.
    expect(mockedPush).toHaveBeenCalledTimes(1);
    expect(mockedPush.mock.calls[0][0]).toBe(1);
  });

  it('GDS-007b: no failure alert when the failure was an expired connection', async () => {
    mockedUsers.mockResolvedValue([user(1)]);
    mockedRun.mockRejectedValueOnce(new AppError('Google access expired.', 409));
    mockedGet.mockResolvedValue({ googleDriveLastBackupStatus: 'auth_expired' } as never);
    await googleDriveScheduledBackupService.runDueBackups(now);
    expect(mockedPush).not.toHaveBeenCalled();
  });

  it('GDS-008: skips a busy user, and an overlapping run does nothing', async () => {
    mockedUsers.mockResolvedValue([user(1), user(2)]);
    mockedBusy.mockImplementation((id: number) => id === 1);
    let release: () => void = () => undefined;
    mockedRun.mockImplementation(() => new Promise((resolve) => { release = () => resolve({} as never); }));

    const first = googleDriveScheduledBackupService.runDueBackups(now);
    await new Promise((resolve) => setImmediate(resolve));
    const second = await googleDriveScheduledBackupService.runDueBackups(now);
    expect(second).toEqual({ attempted: 0, succeeded: 0, failed: 0 });

    release();
    expect(await first).toEqual({ attempted: 1, succeeded: 1, failed: 0 });
    expect(mockedRun).toHaveBeenCalledTimes(1);
    expect(mockedRun).toHaveBeenCalledWith(2, 'scheduled');
  });
});
