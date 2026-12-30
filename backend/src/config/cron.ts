import cron from 'node-cron';
import tripService from '../services/trip.service';
import pushNotificationService from '../services/pushNotification.service';
import emailIngestService from '../services/emailIngest.service';
import { pdfImportService } from '../services/pdfImport.service';
import scheduledBackupService from '../services/scheduledBackup.service';
import googleDriveScheduledBackupService from '../services/googleDriveScheduledBackup.service';
import { runCityBackfill } from '../services/cityBackfill.service';
import config from './index';
import logger from './logger';

/**
 * Initializes all cron jobs for the application
 */
export function initCronJobs(): void {
  // Hourly trip status auto-update. Each trip starts and ends on the date where it is, and
  // midnight comes at a different hour in each timezone.
  cron.schedule('0 * * * *', async () => {
    try {
      const updatedCount = await tripService.autoUpdateGlobalTripStatuses();
      if (updatedCount > 0) {
        logger.info(`Successfully auto-updated status for ${updatedCount} trips.`);
      }
    } catch (error) {
      logger.error('Error during trip status auto-update cron job:', error);
    }
  });

  // Hourly "trip starts tomorrow" push notification reminders.
  // No-op when web push (VAPID env vars) is not configured.
  cron.schedule('0 * * * *', async () => {
    try {
      const notified = await pushNotificationService.sendTripStartReminders();
      if (notified > 0) {
        logger.info(`Sent trip-start push reminders for ${notified} trip(s).`);
      }
    } catch (error) {
      logger.error('Error during trip-start push reminder cron job:', error);
    }
  });

  // Hourly booking-deadline reminders (cancellation cutoffs, check-in windows,
  // payment due dates). No-op when web push is not configured.
  cron.schedule('15 * * * *', async () => {
    try {
      const notified = await pushNotificationService.sendDeadlineReminders();
      if (notified > 0) {
        logger.info(`Sent booking-deadline push reminders for ${notified} deadline(s).`);
      }
    } catch (error) {
      logger.error('Error during booking-deadline push reminder cron job:', error);
    }
  });

  // Hourly recovery of jobs stuck mid-processing. index.ts also runs both of
  // these once at boot; scheduling them means a job that hangs while the process
  // stays up (an LLM/IMAP call that never returns, a killed worker) is recovered
  // within the hour instead of waiting for the next restart.
  cron.schedule('30 * * * *', async () => {
    try {
      await pdfImportService.resetStaleParsing();
    } catch (error) {
      logger.error('Error during stale PDF import reset cron job:', error);
    }

    if (emailIngestService.isConfigured()) {
      try {
        await emailIngestService.resetStaleProcessing();
      } catch (error) {
        logger.error('Error during stale email ingest reset cron job:', error);
      }
    }
  });

  // Poll the saved-link ingest mailbox.
  // No-op when IMAP_USER / IMAP_PASSWORD are not configured.
  if (emailIngestService.isConfigured()) {
    cron.schedule(config.imap.pollCron, async () => {
      try {
        const handled = await emailIngestService.pollOnce();
        if (handled > 0) {
          logger.info(`Processed ${handled} message(s) from the link ingest mailbox.`);
        }
      } catch (error) {
        logger.error('Error during email ingest cron job:', error);
      }
    });
    logger.info(`Email link ingest enabled (schedule: ${config.imap.pollCron}).`);
  } else {
    logger.info('Email link ingest disabled (IMAP not configured).');
  }

  // Scheduled backups to BACKUP_DIR (opt-in via BACKUP_SCHEDULE_ENABLED=true).
  if (config.scheduledBackup.enabled) {
    cron.schedule(config.scheduledBackup.cron, async () => {
      try {
        const result = await scheduledBackupService.runScheduledBackups();
        logger.info(
          `Scheduled backup finished: ${result.lastSuccessCount} ok, ${result.lastFailureCount} failed.`
        );
      } catch (error) {
        logger.error('Error during scheduled backup cron job:', error);
      }
    });
    logger.info(`Scheduled backups enabled (schedule: ${config.scheduledBackup.cron}).`);
  }

  // Hourly check for users with automatic Google Drive backups on. A single query when nobody has.
  cron.schedule('10 * * * *', async () => {
    try {
      const result = await googleDriveScheduledBackupService.runDueBackups();
      if (result.attempted > 0) {
        logger.info(`Google Drive scheduled backups: ${result.succeeded} ok, ${result.failed} failed.`);
      }
    } catch (error) {
      logger.error('Error during Google Drive scheduled backup cron job:', error);
    }
  });

  // Fill in the city of places that have none (address text first, then a slow reverse
  // geocode, one request a second). Resumable and idempotent; each run is bounded, so a big
  // backlog drains over several runs. Not awaited: it never delays startup.
  if (config.cityBackfill.enabled) {
    const runBackfill = () => {
      runCityBackfill().catch((error) => logger.error('City backfill run failed:', error));
    };
    cron.schedule('*/30 * * * *', runBackfill);
    setTimeout(runBackfill, 60_000).unref();
  }

  // Run once on startup to ensure data is fresh
  logger.info('Performing initial trip status update on startup...');
  tripService.autoUpdateGlobalTripStatuses()
    .then(count => logger.info(`Initial trip status update complete. ${count} trips updated.`))
    .catch(err => logger.error('Initial trip status update failed:', err));

  logger.info('Cron jobs initialized.');
}
