import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import tripService from '../../services/trip.service';
import type { ValidationIssue } from '../../types/trip';
import Icon from '../ui/Icon';
import {
  activeIssues,
  attentionTarget,
  categoryTarget,
  splitIssueId,
  TRAVEL_DOCUMENTS_PATH,
  type AttentionTarget,
} from '../../utils/chronicleAttention';
import type { EssentialsSection } from '../../utils/chronicleUrlState';
import type { ChronicleLens } from '../../utils/dayChronicle';

export interface ChronicleAttentionCardProps {
  tripId: number;
  /** The trip's days in order, for linking an issue to a day. */
  days: string[];
  /** The day a block sits on, or null when it is not in the stream. */
  blockDay: (key: string) => string | null;
  onSelectBlock: (day: string, key: string) => void;
  onSelectDay: (day: string) => void;
  /** Show the whole-trip stream narrowed to one lens. */
  onShowLens: (lens: ChronicleLens) => void;
  /** Open the Places or Essentials view (at a section). */
  onOpenView: (view: 'places' | 'essentials', section?: EssentialsSection) => void;
}

/**
 * "N things need attention": the trip's health-check issues in the Plan phase, each linking to the
 * block, day, view or lens it is about, and each dismissable with the same API the overview uses.
 */
export default function ChronicleAttentionCard({
  tripId,
  days,
  blockDay,
  onSelectBlock,
  onSelectDay,
  onShowLens,
  onOpenView,
}: ChronicleAttentionCardProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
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
      // The Dismiss button leaves with its issue; focus goes to the card's own button.
      toggleRef.current?.focus();
    },
    onError: () => toast.error("Couldn't dismiss that. Try again."),
  });

  const issues = activeIssues(data?.issuesByCategory);
  // Nothing to show while loading, on a failed check, or when the trip is clean.
  if (isError || issues.length === 0) return null;

  // A block that is not in the stream falls back to the lens that lists that kind of item.
  const resolve = (issue: ValidationIssue): AttentionTarget => {
    const target = attentionTarget(issue, days);
    if (target.kind === 'block' && !blockDay(target.key)) return categoryTarget(issue.category, days);
    return target;
  };

  const follow = (issue: ValidationIssue) => {
    const target = resolve(issue);
    switch (target.kind) {
      case 'block': {
        const day = blockDay(target.key);
        if (day) onSelectBlock(day, target.key);
        return;
      }
      case 'day':
        onSelectDay(target.day);
        return;
      case 'lens':
        onShowLens(target.lens);
        return;
      case 'view':
        onOpenView(target.view, target.section);
        return;
      case 'documents':
        navigate(TRAVEL_DOCUMENTS_PATH);
        return;
      case 'none':
        return;
    }
  };

  const linkLabel = (issue: ValidationIssue): string | null => {
    const target = resolve(issue);
    if (target.kind === 'block') return 'Show in plan';
    if (target.kind === 'day') return 'Go to day';
    if (target.kind === 'none') return null;
    return target.label;
  };

  return (
    <div
      className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2 dark:border-amber-700/60 dark:bg-amber-900/10"
      data-testid="chronicle-attention"
    >
      <button
        ref={toggleRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={listId}
        className="focus-ring flex min-h-[36px] w-full items-center justify-between gap-2 rounded-lg text-left"
      >
        <span className="text-sm font-semibold text-amber-800 dark:text-amber-200">
          {issues.length} {issues.length === 1 ? 'thing needs' : 'things need'} attention
        </span>
        <Icon name={open ? 'expand' : 'chevronRight'} size={16} className="text-amber-800 dark:text-amber-200" />
      </button>
      {open && (
        <ul id={listId} className="space-y-2" aria-label="Things that need attention">
          {issues.map((issue) => (
            <li
              key={issue.id}
              className="rounded-xl border border-amber-200 dark:border-amber-800/50 bg-white dark:bg-navy-900 p-2.5 space-y-1.5"
            >
              <p className="text-sm text-charcoal dark:text-white">{issue.message}</p>
              {issue.suggestion && <p className="text-xs text-slate dark:text-dusk-400">{issue.suggestion}</p>}
              <div className="flex items-center gap-3">
                {linkLabel(issue) && (
                  <button
                    type="button"
                    onClick={() => follow(issue)}
                    aria-label={`${linkLabel(issue)}: ${issue.message}`}
                    className="btn-link-sm"
                  >
                    {linkLabel(issue)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismiss.mutate(issue)}
                  disabled={dismiss.isPending}
                  aria-label={`Dismiss: ${issue.message}`}
                  className="btn-link-sm !text-slate dark:!text-dusk-400"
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
