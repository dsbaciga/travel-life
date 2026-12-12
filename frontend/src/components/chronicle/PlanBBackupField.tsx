import { useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import activityService from '../../services/activity.service';
import entityLinkService from '../../services/entityLink.service';
import { isPlanBLink, PLAN_B_LINK_NOTE } from '../../utils/chroniclePlanB';
import { getApiErrorMessage } from '../../lib/errors';
import { useTripEditAccess } from '../../hooks/useTripEditAccess';
import Icon from '../ui/Icon';

interface PlanBBackupFieldProps {
  tripId: number;
  activityId: number;
}

/**
 * Lets the user link a scheduled activity to an unscheduled backup activity in the
 * Triage tray (`ACTIVITY -> ACTIVITY`, `relationship: 'RELATED'`, `notes: 'plan-b'`).
 * When inclement weather is forecast for this day, the Chronicle offers a one-click swap.
 */
export default function PlanBBackupField({ tripId, activityId }: PlanBBackupFieldProps) {
  const queryClient = useQueryClient();
  const selectId = useId();
  const [busy, setBusy] = useState(false);
  const { canEdit } = useTripEditAccess(tripId);

  const { data: activities = [] } = useQuery({
    queryKey: ['activities', tripId],
    queryFn: () => activityService.getActivitiesByTrip(tripId),
  });

  const { data: outgoingLinks = [] } = useQuery({
    queryKey: ['activityPlanBLinks', tripId, activityId],
    queryFn: () => entityLinkService.getLinksFrom(tripId, 'ACTIVITY', activityId, 'ACTIVITY'),
  });

  const unscheduledCandidates = activities.filter(
    (a) => a.id !== activityId && !a.startTime
  );
  const existingLink = outgoingLinks.find(
    (l) => isPlanBLink(l) && l.sourceId === activityId
  );

  const [open, setOpen] = useState(false);

  // Linking a backup is an edit: a view-only member does not see the field.
  if (!canEdit || (unscheduledCandidates.length === 0 && !existingLink)) {
    return null;
  }

  const linkedBackup = existingLink
    ? activities.find((a) => a.id === existingLink.targetId) ?? null
    : null;

  const handleChange = async (value: string) => {
    setBusy(true);
    try {
      if (existingLink) {
        await entityLinkService.deleteLinkById(tripId, existingLink.id);
      }
      const nextId = Number(value);
      if (value && Number.isFinite(nextId)) {
        await entityLinkService.createLink(tripId, {
          sourceType: 'ACTIVITY',
          sourceId: activityId,
          targetType: 'ACTIVITY',
          targetId: nextId,
          relationship: 'RELATED',
          notes: PLAN_B_LINK_NOTE,
        });
        toast.success('Rainy-day backup saved.');
      } else if (existingLink) {
        toast.success('Rainy-day backup cleared.');
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['activityPlanBLinks', tripId, activityId] }),
        queryClient.invalidateQueries({ queryKey: ['activityLinks', tripId] }),
      ]);
      setOpen(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't update rainy-day backup."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pt-2 border-t border-gray-100 dark:border-dusk-700 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow flex items-center gap-1.5 text-slate dark:text-dusk-400">
          <Icon name="cloud" size={14} />
          Rainy-day backup (Plan B)
        </span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="btn-link-sm text-xs"
        >
          {open ? 'Done' : linkedBackup ? 'Change' : 'Set backup'}
        </button>
      </div>
      {!open && linkedBackup && (
        <p className="text-sm text-charcoal dark:text-warm-gray">{linkedBackup.name}</p>
      )}
      {open && (
        <div>
          <label htmlFor={selectId} className="sr-only">
            Choose rainy-day backup activity
          </label>
          <select
            id={selectId}
            value={existingLink ? String(existingLink.targetId) : ''}
            onChange={(e) => void handleChange(e.target.value)}
            disabled={busy}
            className="input py-1.5 text-sm"
          >
            <option value="">None (use indoor suggestions)</option>
            {unscheduledCandidates.map((act) => (
              <option key={act.id} value={act.id}>
                {act.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
