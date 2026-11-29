import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import type { TabId } from '../trip-detail/tripDetailTabs';
import type { EntityType } from '../../types/entityLink';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import lodgingService from '../../services/lodging.service';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import journalEntryService from '../../services/journalEntry.service';
import { convertDateTimeLocalToISO, formatTimeInTimezone } from '../../utils/timezone';
import { getApiErrorMessage } from '../../lib/errors';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import LinkPanel from '../LinkPanel';
import Icon from '../ui/Icon';

interface ChronicleInspectorProps {
  tripId: number;
  block: ChronicleBlock | null;
  dayKey: string;
  defaultCurrency: string;
  onOpenLegacyTab: (tab: TabId, editId?: number) => void;
  onDeleted?: () => void;
}

const TYPE_LABELS: Record<ChronicleBlock['entityType'], string> = {
  activity: 'Activity',
  transportation: 'Transport',
  lodging: 'Stay',
  food: 'Food',
  journal: 'Journal',
  expense: 'Expense',
};

const LINKABLE_ENTITY_TYPE: Partial<Record<ChronicleBlock['entityType'], EntityType>> = {
  activity: 'ACTIVITY',
  transportation: 'TRANSPORTATION',
  lodging: 'LODGING',
  journal: 'JOURNAL_ENTRY',
};

function extractTimeHHMM(iso: string | null, timezone: string): string {
  if (!iso) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone,
    }).formatToParts(new Date(iso));
    const h = parts.find((p) => p.type === 'hour')?.value;
    const m = parts.find((p) => p.type === 'minute')?.value;
    if (h && m) return `${h}:${m}`;
  } catch {
    // Fallback below
  }
  return '';
}

/**
 * In-place Inspector panel for the Living Trip Chronicle.
 * Supports viewing details, inline editing, deleting, and opening LinkPanel
 * without jumping away to legacy CRUD tabs.
 */
export default function ChronicleInspector({
  tripId,
  block,
  dayKey,
  defaultCurrency,
  onOpenLegacyTab,
  onDeleted,
}: ChronicleInspectorProps) {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [isEditing, setIsEditing] = useState(false);
  const [showLinks, setShowLinks] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Editable fields
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(dayKey);
  const [time, setTime] = useState('');
  const [cost, setCost] = useState('');
  const [notes, setNotes] = useState('');
  const [rating, setRating] = useState<number>(5);

  useEffect(() => {
    setIsEditing(false);
    setShowLinks(false);
    if (!block) return;
    setTitle(block.title.replace(/^(Check-in|Check-out|Staying):\s*/, ''));
    setDate(dayKey);
    setTime(extractTimeHHMM(block.time, block.timezone));
    setCost(block.cost != null ? String(block.cost) : '');
    setNotes(block.notes ?? '');
    setRating(block.rating ?? 5);
  }, [block, dayKey]);

  if (!block) {
    return (
      <div className="p-6 rounded-xl border border-dashed border-gray-300 dark:border-dusk-700 text-center text-xs text-slate dark:text-dusk-400">
        Select any block in the stream to inspect, edit, or link entities.
      </div>
    );
  }

  const linkEntityType = LINKABLE_ENTITY_TYPE[block.entityType];

  const invalidateBlockQueries = async () => {
    const map: Record<ChronicleBlock['entityType'], string[]> = {
      activity: ['activities', 'budget'],
      transportation: ['transportation', 'budget'],
      lodging: ['lodging', 'budget'],
      food: ['foodLog'],
      journal: ['journal'],
      expense: ['expenses', 'budget'],
    };
    await Promise.all(
      map[block.entityType].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key, tripId] })
      )
    );
  };

  const handleSave = async () => {
    if (isSaving || !title.trim()) return;
    setIsSaving(true);
    try {
      const numericCost = cost.trim() ? Number(cost) : null;
      const isoStart =
        date && time
          ? convertDateTimeLocalToISO(`${date}T${time}`, block.timezone)
          : date
            ? convertDateTimeLocalToISO(`${date}T09:00`, block.timezone)
            : undefined;

      if (block.entityType === 'activity') {
        await activityService.updateActivity(block.entityId, {
          name: title.trim(),
          startTime: isoStart,
          allDay: !time,
          cost: numericCost,
          notes: notes.trim() || null,
        });
      } else if (block.entityType === 'transportation') {
        await transportationService.updateTransportation(block.entityId, {
          departureTime: isoStart,
          cost: numericCost,
          notes: notes.trim() || null,
        });
      } else if (block.entityType === 'lodging') {
        await lodgingService.updateLodging(block.entityId, {
          name: title.trim(),
          checkInDate: isoStart,
          cost: numericCost,
          notes: notes.trim() || null,
        });
      } else if (block.entityType === 'food') {
        await foodLogService.updateEntry(tripId, block.entityId, {
          restaurantName: title.trim(),
          rating,
          notes: notes.trim() || null,
        });
      } else if (block.entityType === 'journal') {
        await journalEntryService.updateJournalEntry(block.entityId, {
          title: title.trim(),
          content: notes.trim() || title.trim(),
          entryDate: date || null,
        });
      } else if (block.entityType === 'expense') {
        await expenseService.updateExpense(tripId, block.entityId, {
          description: title.trim(),
          amount: numericCost ?? 0,
          date: date || null,
          notes: notes.trim() || null,
        });
      }

      await invalidateBlockQueries();
      toast.success('Updated');
      setIsEditing(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not save changes'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: `Delete ${TYPE_LABELS[block.entityType]}?`,
      message: `"${block.title}" will be permanently removed from this trip.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      if (block.entityType === 'activity') {
        await activityService.deleteActivity(block.entityId);
      } else if (block.entityType === 'transportation') {
        await transportationService.deleteTransportation(block.entityId);
      } else if (block.entityType === 'lodging') {
        await lodgingService.deleteLodging(block.entityId);
      } else if (block.entityType === 'food') {
        await foodLogService.deleteEntry(tripId, block.entityId);
      } else if (block.entityType === 'journal') {
        await journalEntryService.deleteJournalEntry(block.entityId);
      } else if (block.entityType === 'expense') {
        await expenseService.deleteExpense(tripId, block.entityId);
      }

      await invalidateBlockQueries();
      toast.success('Deleted');
      onDeleted?.();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete item'));
    }
  };

  return (
    <div className="p-4 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 text-primary-600 dark:text-gold">
          {TYPE_LABELS[block.entityType]}
        </span>
        <div className="flex items-center gap-2">
          {!isEditing && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-xs font-semibold text-charcoal dark:text-white hover:border-primary-400 dark:hover:border-gold/50"
            >
              Edit
            </button>
          )}
          {linkEntityType && (
            <button
              type="button"
              onClick={() => setShowLinks(true)}
              className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 text-xs font-semibold text-charcoal dark:text-white hover:border-primary-400 dark:hover:border-gold/50 inline-flex items-center gap-1"
            >
              <Icon name="link" size={14} />
              <span>Links</span>
            </button>
          )}
        </div>
      </div>

      {isEditing ? (
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate dark:text-dusk-400 mb-1">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input w-full text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-slate dark:text-dusk-400 mb-1">
                Day
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="input w-full text-xs"
              />
            </div>

            {block.entityType !== 'journal' && block.entityType !== 'food' && block.entityType !== 'expense' && (
              <div>
                <label className="block font-semibold text-slate dark:text-dusk-400 mb-1">
                  Time
                </label>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="input w-full text-xs"
                />
              </div>
            )}

            {block.entityType === 'food' && (
              <div>
                <label className="block font-semibold text-slate dark:text-dusk-400 mb-1">
                  Rating
                </label>
                <select
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="input w-full text-xs"
                >
                  {[5, 4, 3, 2, 1].map((r) => (
                    <option key={r} value={r}>
                      {r} Stars
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {block.entityType !== 'journal' && block.entityType !== 'food' && (
            <div>
              <label className="block font-semibold text-slate dark:text-dusk-400 mb-1">
                Cost ({block.currency ?? defaultCurrency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                className="input w-full text-xs"
              />
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate dark:text-dusk-400 mb-1">
              {block.entityType === 'journal' ? 'Entry' : 'Notes'}
            </label>
            <textarea
              rows={block.entityType === 'journal' ? 4 : 3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="input w-full text-xs"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-100 dark:border-dusk-700">
            <button
              type="button"
              onClick={handleDelete}
              className="text-xs font-semibold text-red-700 dark:text-red-300 hover:underline"
            >
              Delete
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="btn btn-secondary text-xs py-1.5 px-3"
                disabled={isSaving}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="btn btn-primary text-xs py-1.5 px-3"
                disabled={isSaving}
              >
                {isSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div>
            <h3 className="font-display font-bold text-base text-charcoal dark:text-white">
              {block.title}
            </h3>
            {block.subtitle && (
              <p className="text-xs text-slate dark:text-dusk-400 mt-0.5">{block.subtitle}</p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-gray-100 dark:border-dusk-700">
            <div>
              <dt className="text-slate dark:text-dusk-400">Time</dt>
              <dd className="font-semibold text-charcoal dark:text-white mt-0.5">
                {block.time
                  ? formatTimeInTimezone(block.time, block.timezone)
                  : 'All day'}
              </dd>
            </div>
            <div>
              <dt className="text-slate dark:text-dusk-400">Cost</dt>
              <dd className="font-semibold text-charcoal dark:text-white mt-0.5">
                {block.cost != null
                  ? `${block.currency ?? defaultCurrency} ${block.cost.toLocaleString()}`.trim()
                  : '—'}
              </dd>
            </div>
            {block.confirmationNumber && (
              <div className="col-span-2">
                <dt className="text-slate dark:text-dusk-400">Confirmation</dt>
                <dd className="font-mono font-semibold text-charcoal dark:text-white mt-0.5">
                  {block.confirmationNumber}
                </dd>
              </div>
            )}
          </dl>

          {block.notes && (
            <div className="pt-2 border-t border-gray-100 dark:border-dusk-700">
              <div className="text-xs font-semibold text-slate dark:text-dusk-400 mb-1">Notes</div>
              <p className="text-xs text-charcoal dark:text-warm-gray whitespace-pre-wrap leading-relaxed">
                {block.notes}
              </p>
            </div>
          )}

          <div className="pt-2 border-t border-gray-100 dark:border-dusk-700 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={handleDelete}
              className="font-semibold text-red-700 dark:text-red-300 hover:underline"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => onOpenLegacyTab(block.legacyTab, block.entityId)}
              className="font-semibold text-primary-600 dark:text-teal-300 hover:underline"
            >
              Open full form →
            </button>
          </div>
        </>
      )}

      {showLinks && linkEntityType && (
        <LinkPanel
          tripId={tripId}
          entityType={linkEntityType}
          entityId={block.entityId}
          onClose={() => setShowLinks(false)}
          onUpdate={() => {
            queryClient.invalidateQueries({ queryKey: ['locationLinks', tripId] });
          }}
        />
      )}

      <ConfirmDialogComponent />
    </div>
  );
}
