import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import tripService from '../../services/trip.service';
import type { ValidationIssue } from '../../types/trip';
import type { TabId } from '../trip-detail/tripDetailTabs';
import { activeIssues, attentionTarget, splitIssueId } from '../../utils/chronicleAttention';

export interface ChronicleAttentionCardProps {
  tripId: number;
  /** The trip's days in order, for linking an issue to a day. */
  days: string[];
  /** The day a block sits on, or null when it is not in the stream. */
  blockDay: (key: string) => string | null;
  onSelectBlock: (day: string, key: string) => void;
  onSelectDay: (day: string) => void;
  onOpenLegacyTab: (tab: TabId) => void;
}

/**
 * "N things need attention": the trip's health-check issues in the Plan phase, each linking to the
 * block, day or tab it is about, and each dismissable with the same API the overview uses.
 */
export default function ChronicleAttentionCard({
  tripId,
  days,
  blockDay,
  onSelectBlock,
  onSelectDay,
  onOpenLegacyTab,
}: ChronicleAttentionCardProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const queryKey = ['tripValidation', tripId];

  const { data, isError } = useQuery({
    queryKey,
    queryFn: () => tripService.validateTrip(tripId),
  });

  const dismiss = useMutation({
    mutationFn: (issue: ValidationIssue) => {
      const { issueType, issueKey } = splitIssueId(issue.id);
      return tripService.dismissValidationIssue(tripId, issueType, issueKey, issue.category);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
    onError: () => toast.error("Couldn't dismiss that. Try again."),
  });

  const issues = activeIssues(data?.issuesByCategory);
  // Nothing to show while loading, on a failed check, or when the trip is clean.
  if (isError || issues.length === 0) return null;

  const follow = (issue: ValidationIssue) => {
    const target = attentionTarget(issue, days);
    if (target.kind === 'block') {
      const day = blockDay(target.key);
      if (day) {
        onSelectBlock(day, target.key);
        return;
      }
      onOpenLegacyTab('activities');
      return;
    }
    if (target.kind === 'day') {
      onSelectDay(target.day);
      return;
    }
    onOpenLegacyTab(target.tab);
  };

  const linkLabel = (issue: ValidationIssue): string => {
    const target = attentionTarget(issue, days);
    if (target.kind === 'block') return blockDay(target.key) ? 'Show in plan' : 'Open activities';
    if (target.kind === 'day') return 'Go to day';
    return target.label;
  };

  return (
    <div
      className="rounded-2xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-900/10 p-3.5 space-y-2"
      data-testid="chronicle-attention"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-left min-h-[32px]"
      >
        <span className="text-xs font-semibold text-amber-800 dark:text-amber-200">
          {issues.length} {issues.length === 1 ? 'thing needs' : 'things need'} attention
        </span>
        <span aria-hidden="true" className="text-xs text-amber-800 dark:text-amber-200">
          {open ? '▾' : '▸'}
        </span>
      </button>
      {open && (
        <ul className="space-y-2" aria-label="Things that need attention">
          {issues.map((issue) => (
            <li
              key={issue.id}
              className="rounded-xl border border-amber-200 dark:border-amber-800/50 bg-white dark:bg-navy-900 p-2.5 space-y-1.5"
            >
              <p className="text-xs text-charcoal dark:text-white">{issue.message}</p>
              {issue.suggestion && <p className="text-[11px] text-slate dark:text-dusk-400">{issue.suggestion}</p>}
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => follow(issue)}
                  className="font-semibold text-primary-600 dark:text-teal-300 hover:underline min-h-[32px]"
                >
                  {linkLabel(issue)}
                </button>
                <button
                  type="button"
                  onClick={() => dismiss.mutate(issue)}
                  disabled={dismiss.isPending}
                  aria-label={`Dismiss: ${issue.message}`}
                  className="font-semibold text-slate dark:text-dusk-400 hover:underline min-h-[32px] disabled:opacity-50"
                >
                  Dismiss
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
