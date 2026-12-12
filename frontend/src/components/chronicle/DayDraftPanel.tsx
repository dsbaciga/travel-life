import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import journalEntryService from '../../services/journalEntry.service';
import { useDayDraftStore, dayDraftKey } from '../../store/dayDraftStore';
import { useTripEditAccess } from '../../hooks/useTripEditAccess';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { getApiErrorMessage } from '../../lib/errors';
import { invalidateTripItems } from '../../lib/invalidateTripItems';
import { UNTITLED_JOURNAL_ENTRY } from '../../utils/dayChronicle';
import MarkdownEditor from '../MarkdownEditor';
import Notice from '../ui/Notice';
import Icon from '../ui/Icon';

interface DayDraftPanelProps {
  tripId: number;
  /** YYYY-MM-DD */
  dayKey: string;
  /** The panel's header on the left: the day label, the weather chip. */
  children?: ReactNode;
}

/**
 * The Relive phase's "AI draft day story": draft a first version of the day, edit its title and
 * text, then save it to the journal or discard it. The draft is labelled as an AI draft until it
 * is saved, and says when the day held more than the model could read.
 *
 * Unsaved drafts live in `useDayDraftStore`, so changing day does not lose edits.
 */
export default function DayDraftPanel({ tripId, dayKey, children }: DayDraftPanelProps) {
  const queryClient = useQueryClient();
  const { canEdit } = useTripEditAccess(tripId);
  const draft = useDayDraftStore((state) => state.drafts[dayDraftKey(tripId, dayKey)]);
  const { setDraft, patchDraft, clearDraft } = useDayDraftStore.getState();
  const [isDrafting, setIsDrafting] = useState(false);
  const { isSubmitting: isSaving, run } = useSubmitLock();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  const handleDraft = async () => {
    if (isDrafting) return;
    if (draft?.edited) {
      const replace = await confirm({
        title: 'Replace your edits?',
        message: 'A new AI draft replaces the title and text you have edited here.',
        confirmLabel: 'Replace with draft',
        cancelLabel: 'Keep editing',
        variant: 'warning',
      });
      if (!replace) return;
    }
    setIsDrafting(true);
    try {
      const result = await journalEntryService.generateDayDraft(tripId, dayKey);
      setDraft(tripId, dayKey, { title: result.title, body: result.body, truncated: result.truncated });
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't draft the day story. Try again."));
    } finally {
      setIsDrafting(false);
    }
  };

  const handleSave = () =>
    run(async () => {
      if (!draft) return;
      try {
        await journalEntryService.createJournalEntry({
          tripId,
          title: draft.title.trim() || UNTITLED_JOURNAL_ENTRY,
          content: draft.body,
          entryDate: dayKey,
          entryType: 'daily',
        });
        await invalidateTripItems(queryClient, tripId);
        await queryClient.invalidateQueries({ queryKey: ['journal', tripId] });
        toast.success('Saved to your journal');
        clearDraft(tripId, dayKey);
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't save the story. Your draft is still here. Try again."));
      }
    });

  const canSave = !!draft && draft.body.trim().length > 0;

  return (
    <div className="panel space-y-3" data-testid="day-draft-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {children}
        {canEdit && (
          <button type="button" onClick={handleDraft} disabled={isDrafting} className="btn-ghost-sm">
            <Icon name="sparkle" size={16} />
            {isDrafting ? 'Drafting…' : draft ? 'Draft again' : 'AI draft day story'}
          </button>
        )}
      </div>
      {draft ? (
        <div className="space-y-3 rounded-xl border border-gray-200 bg-cream p-3 dark:border-dusk-700 dark:bg-navy-900">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary-700 dark:text-gold">
            <Icon name="sparkle" size={14} />
            AI draft, not saved yet
          </div>
          {draft.truncated && (
            <Notice tone="warning">
              This day had more recorded than the draft could use, so some of it may be missing. Check the text
              before you save.
            </Notice>
          )}
          <div>
            <label htmlFor={`day-draft-title-${dayKey}`} className="mb-1 block text-sm font-medium text-charcoal dark:text-warm-gray">
              Title
            </label>
            <input
              id={`day-draft-title-${dayKey}`}
              type="text"
              value={draft.title}
              maxLength={500}
              onChange={(event) => patchDraft(tripId, dayKey, { title: event.target.value })}
              className="input"
            />
          </div>
          <MarkdownEditor
            label="Story"
            value={draft.body}
            onChange={(body) => patchDraft(tripId, dayKey, { body })}
            rows={10}
          />
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => clearDraft(tripId, dayKey)} className="btn-ghost-sm" disabled={isSaving}>
              Discard
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!canSave || isSaving}
              className="btn btn-secondary btn-sm"
            >
              {isSaving ? 'Saving…' : 'Save to journal'}
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate dark:text-dusk-400">
          {canEdit
            ? "Everything from this day is below, or let AI write a first draft of the day's story."
            : 'Everything from this day is below.'}
        </p>
      )}
      <ConfirmDialogComponent />
    </div>
  );
}
