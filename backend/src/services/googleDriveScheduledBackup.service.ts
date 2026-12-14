import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import googleDriveService, { scheduleTimezone } from './googleDrive.service';
import pushNotificationService from './pushNotification.service';
import { findGoogleDriveAutoBackupUsers, getUserIntegrations } from './_shared/userSettings';

export interface BackupSchedule {
  frequency: string;
  /** 0-23 in `timezone`. */
  hour: number;
  /** 0 (Sunday) to 6, used when weekly. */
  dayOfWeek: number;
  /** An IANA zone name the runtime knows. */
  timezone: string;
}

function shiftDate(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The most recent scheduled moment at or before `now`: today's or yesterday's chosen hour (daily),
 * or the last chosen weekday at that hour (weekly), in the schedule's own timezone. Each local day
 * has exactly one such moment, so a repeated hour (clocks going back) or a skipped one (clocks going
 * forward) still gives one backup a day.
 */
export function latestScheduledAt(now: Date, schedule: BackupSchedule): Date {
  const { timezone, hour } = schedule;
  const weekly = schedule.frequency === 'weekly';
  const today = formatInTimeZone(now, timezone, 'yyyy-MM-dd');
  const weekday = Number(formatInTimeZone(now, timezone, 'i')) % 7; // ISO 7 (Sunday) -> 0
  const daysBack = weekly ? (weekday - schedule.dayOfWeek + 7) % 7 : 0;
  const hh = String(hour).padStart(2, '0');

  const momentOn = (offsetDays: number) =>
    fromZonedTime(`${shiftDate(today, -offsetDays)}T${hh}:00:00`, timezone);

  const moment = momentOn(daysBack);
  return moment.getTime() <= now.getTime() ? moment : momentOn(daysBack + (weekly ? 7 : 1));
}

/**
 * Due means the latest scheduled moment has passed and no backup has covered it yet, so missed
 * times are caught up once however long the server was down.
 */
export function isBackupDue(now: Date, lastScheduledAt: Date | null, schedule: BackupSchedule): boolean {
  return lastScheduledAt === null || lastScheduledAt.getTime() < latestScheduledAt(now, schedule).getTime();
}

let running = false;

class GoogleDriveScheduledBackupService {
  /**
   * Back up every user whose automatic backup is due, one after another, so one failure never
   * blocks another. Does nothing while a previous run is still going.
   */
  async runDueBackups(now: Date = new Date()): Promise<{ attempted: number; succeeded: number; failed: number }> {
    const result = { attempted: 0, succeeded: 0, failed: 0 };
    if (running) return result;
    running = true;
    try {
      const users = await findGoogleDriveAutoBackupUsers();
      for (const user of users) {
        const schedule: BackupSchedule = {
          frequency: user.frequency,
          hour: user.hour,
          dayOfWeek: user.dayOfWeek,
          timezone: scheduleTimezone(user.timezone),
        };
        try {
          if (!isBackupDue(now, user.lastScheduledAt, schedule)) continue;
          if (googleDriveService.isBusy(user.userId)) continue;
        } catch (error) {
          logger.warn(
            `[GoogleDriveSchedule] Couldn't work out the schedule for user ${user.userId}: ${
              error instanceof Error ? error.name : 'unknown error'
            }`
          );
          continue;
        }

        result.attempted++;
        try {
          await googleDriveService.runBackup(user.userId, 'scheduled');
          result.succeeded++;
        } catch (error) {
          result.failed++;
          logger.warn(
            `[GoogleDriveSchedule] Backup failed for user ${user.userId}: ${
              error instanceof AppError ? error.message : 'unexpected error'
            }`
          );
          await this.alertOnFirstFailure(user.userId, user.lastBackupStatus);
        }
      }
    } finally {
      running = false;
    }
    return result;
  }

  /**
   * One alert when automatic backups start failing, not one every hour. An expired connection has
   * its own alert from googleAuth.service, so it is skipped here.
   */
  private async alertOnFirstFailure(userId: number, previousStatus: string | null): Promise<void> {
    if (previousStatus !== null && previousStatus !== 'success') return;
    try {
      const integrations = await getUserIntegrations(userId);
      if (integrations.googleDriveLastBackupStatus !== 'failed') return;
      await pushNotificationService.sendToUser(userId, {
        title: 'Google Drive backup failed',
        body: "Your automatic backup couldn't be saved to Google Drive. We'll try again in an hour.",
        url: '/settings?tab=backup',
        tag: 'google-drive-backup-failed',
      });
    } catch (error) {
      logger.warn(
        `[GoogleDriveSchedule] Couldn't send the failure alert to user ${userId}: ${
          error instanceof Error ? error.name : 'unknown error'
        }`
      );
    }
  }
}

export const googleDriveScheduledBackupService = new GoogleDriveScheduledBackupService();
export default googleDriveScheduledBackupService;
