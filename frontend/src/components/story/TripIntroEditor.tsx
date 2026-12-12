import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import journalEntryService from '../../services/journalEntry.service';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { useChronicleLeaveGuard } from '../chronicle/useChronicleLeaveGuard';
import { getApiErrorMessage } from '../../lib/errors';
import { invalidateTripItems } from '../../lib/invalidateTripItems';
import MarkdownEditor from '../MarkdownEditor';
import MarkdownRenderer from '../MarkdownRenderer';
import Notice from '../ui/Notice';
import Icon from '../ui/Icon';

export const INTRO_ENTRY_TITLE = 'Introduction';

interface TripIntroEditorProps {
  tripId: number;
  /** The saved trip-level entry, if there is one. */
  existing: { id: number; content: string } | null;
}

/**
 * The introduction on the story page, for people who can edit the trip: write it, or have AI
 * draft it from the day entries, edit it, then save it as the trip's undated journal entry.
 * Nothing is saved until "Save introduction".
 */
export default function TripIntroEditor({ tripId, existing }: TripIntroEditorProps) {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const { isSubmitting: isSaving, run } = useSubmitLock();
  const [text, setText] = useState<string | null>(null);
  const [fromAi, setFromAi] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [isDrafting, setIsDrafting] = useState(false);

  const editing = text !== null;
  const dirty = editing && text !== (existing?.content ?? '');
  useChronicleLeaveGuard(dirty, false, confirm);

  const startEditing = () => {
    setFromAi(false);
    setTruncated(false);
    setText(existing?.content ?? '');
  };

  const draft = async () => {
    if (isDrafting) return;
    if (existing && !editing) {
      const replace = await confirm({
        title: 'Replace your introduction?',
        message: 'A new AI draft opens in the editor. Saving it replaces the introduction you have now.',
        confirmLabel: 'Draft a new one',
        cancelLabel: 'Keep mine',
        variant: 'warning',
      });
      if (!replace) return;
    }
    if (dirty) {
      const replace = await confirm({
        title: 'Replace your edits?',
        message: 'A new AI draft replaces the text you have in the editor.',
        confirmLabel: 'Replace with draft',
        cancelLabel: 'Keep editing',
        variant: 'warning',
      });
      if (!replace) return;
    }
    setIsDrafting(true);
    try {
      const result = await journalEntryService.generateTripIntro(tripId);
      setText(result.summary);
      setFromAi(true);
      setTruncated(result.truncated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't draft the introduction. Try again."));
    } finally {
      setIsDrafting(false);
    }
  };

  const save = () =>
    run(async () => {
      const content = (text ?? '').trim();
      if (!content) return;
      try {
        if (existing) {
          await journalEntryService.updateJournalEntry(existing.id, { content });
        } else {
          await journalEntryService.createJournalEntry({
            tripId,
            title: INTRO_ENTRY_TITLE,
            content,
            entryDate: null,
            entryType: 'trip',
          });
        }
        await invalidateTripItems(queryClient, tripId);
        await queryClient.invalidateQueries({ queryKey: ['journal', tripId] });
        toast.success('Introduction saved');
        setText(null);
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't save the introduction. Your text is still here. Try again."));
      }
    });

  if (!editing) {
    return (
      <section aria-label="Introduction" className="space-y-2" data-testid="trip-intro">
        {existing && (
          <div className="journal-prose text-charcoal dark:text-warm-gray">
            <MarkdownRenderer content={existing.content} />
          </div>
        )}
        <div className="flex flex-wrap gap-2 print:hidden">
          <button type="button" onClick={startEditing} className="btn-ghost-sm">
            <Icon name="edit" size={16} />
            {existing ? 'Edit introduction' : 'Write introduction'}
          </button>
          <button type="button" onClick={draft} disabled={isDrafting} className="btn-ghost-sm">
            <Icon name="sparkle" size={16} />
            {isDrafting ? 'Drafting…' : 'Draft trip introduction'}
          </button>
        </div>
        <ConfirmDialogComponent />
      </section>
    );
  }

  return (
    <section aria-label="Introduction" className="panel space-y-3 print:hidden" data-testid="trip-intro-editor">
      {fromAi && (
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary-700 dark:text-gold">
          <Icon name="sparkle" size={14} />
          AI draft, not saved yet
        </div>
      )}
      {truncated && (
        <Notice tone="warning">
          Your journal had more than the draft could use, so parts of the trip may be missing. Check the text
          before you save.
        </Notice>
      )}
      <MarkdownEditor label="Introduction" value={text ?? ''} onChange={setText} rows={8} />
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={draft} disabled={isDrafting || isSaving} className="btn-ghost-sm">
          <Icon name="sparkle" size={16} />
          {isDrafting ? 'Drafting…' : 'Draft again'}
        </button>
        <button type="button" onClick={() => setText(null)} disabled={isSaving} className="btn-ghost-sm">
          Discard
        </button>
        <button
          type="button"
          onClick={save}
          disabled={isSaving || !(text ?? '').trim()}
          className="btn btn-secondary btn-sm"
        >
          {isSaving ? 'Saving…' : 'Save introduction'}
        </button>
      </div>
      <ConfirmDialogComponent />
    </section>
  );
}
