import prisma from '../config/database';
import { verifyTripAccessWithPermission } from './_shared/tripAccess';
import openingHoursService, { type VisitVerdict } from './openingHours.service';

/** What the opening hours say about one activity's planned visit. UNKNOWN verdicts are never returned. */
export interface ActivityOpeningCheck extends VisitVerdict {
  activityId: number;
  status: 'OPEN' | 'CLOSED';
}

interface CheckableActivity {
  id: number;
  startTime: Date | null;
  endTime: Date | null;
  allDay: boolean;
  timezone: string | null;
  location: { openingHours: string | null; timezone: string | null } | null;
}

/**
 * The verdict for each activity whose place has opening hours, judged in the place's time zone
 * (then the activity's, then the trip's; with none of them the activity is skipped rather than
 * read in UTC). openingHours.service is the only thing that decides what the hours mean.
 */
export function buildOpeningChecks(
  activities: readonly CheckableActivity[],
  tripTimezone: string | null
): ActivityOpeningCheck[] {
  const checks: ActivityOpeningCheck[] = [];
  for (const activity of activities) {
    const hours = activity.location?.openingHours;
    const zone = activity.location?.timezone || activity.timezone || tripTimezone;
    if (!hours || !zone || !activity.startTime || activity.allDay) continue;

    const verdict = openingHoursService.evaluateVisit(hours, activity.startTime, activity.endTime, zone);
    if (verdict.status === 'UNKNOWN') continue;
    checks.push({ ...verdict, status: verdict.status, activityId: activity.id });
  }
  return checks;
}

class OpeningChecksService {
  /** View access is enough: the verdicts only restate data the viewer can already read. */
  async getTripOpeningChecks(userId: number, tripId: number): Promise<{ checks: ActivityOpeningCheck[] }> {
    await verifyTripAccessWithPermission(userId, tripId, 'view');

    const [trip, activities] = await Promise.all([
      prisma.trip.findUnique({ where: { id: tripId }, select: { timezone: true } }),
      prisma.activity.findMany({
        where: { tripId, locationId: { not: null }, startTime: { not: null }, location: { openingHours: { not: null } } },
        select: {
          id: true,
          startTime: true,
          endTime: true,
          allDay: true,
          timezone: true,
          location: { select: { openingHours: true, timezone: true } },
        },
      }),
    ]);

    return { checks: buildOpeningChecks(activities, trip?.timezone ?? null) };
  }
}

export default new OpeningChecksService();
