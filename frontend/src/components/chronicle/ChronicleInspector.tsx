import { useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import type { TabId } from '../trip-detail/tripDetailTabs';
import type { EntityType } from '../../types/entityLink';
import type { UpdateActivityInput } from '../../types/activity';
import type { UpdateTransportationInput } from '../../types/transportation';
import type { UpdateLodgingInput } from '../../types/lodging';
import type { UpdateFoodLogEntryInput } from '../../types/foodLog';
import type { UpdateJournalEntryInput } from '../../types/journalEntry';
import type { UpdateExpenseInput } from '../../types/expense';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import lodgingService from '../../services/lodging.service';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import journalEntryService from '../../services/journalEntry.service';
import {
  convertDateTimeLocalToISO,
  convertISOToDateTimeLocal,
  formatTimeInTimezone,
} from '../../utils/timezone';
import { getApiErrorMessage } from '../../lib/errors';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { tripCitiesQueryKey } from '../../hooks/usePlaces';
import LinkPanel from '../LinkPanel';
import CurrencySelect from '../CurrencySelect';
import PlacePicker from '../PlacePicker';
import Icon from '../ui/Icon';
import { placeLabel } from '../../utils/placeFromGeocode';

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

/** The values the edit form holds. Compared against the seed to find what changed. */
interface FormState {
  name: string;
  dish: string;
  date: string;
  time: string;
  cost: string;
  currency: string;
  notes: string;
  rating: number;
  /** The item's place (a transport's start), or null. */
  locationId: number | null;
  /** Transport only: where the journey ends. */
  endLocationId: number | null;
}

/** Which inputs a block offers. Only inputs that actually save are shown. */
function getFieldSupport(block: ChronicleBlock) {
  const type = block.entityType;
  const isStaying = block.stayRole === 'staying';
  return {
    name: type !== 'transportation',
    dish: type === 'food',
    day: !isStaying,
    time: (type === 'activity' || type === 'transportation' || type === 'lodging') && !isStaying,
    rating: type === 'food',
    cost: type === 'activity' || type === 'transportation' || type === 'lodging' || type === 'expense',
    place: type !== 'expense',
    endPlace: type === 'transportation',
  };
}

function buildInitialForm(
  block: ChronicleBlock,
  dayKey: string,
  defaultCurrency: string
): FormState {
  const raw = block.raw ?? {
    name: block.title,
    notes: block.notes,
    cost: block.cost,
    currency: block.currency,
    start: block.time,
  };
  const local = raw.start ? convertISOToDateTimeLocal(raw.start, block.timezone) : null;
  // The shared helper can render midnight as 24:00 with the 24-hour clock.
  const localTime = local ? local.slice(11, 16).replace(/^24/, '00') : '';
  return {
    name: raw.name,
    dish: raw.dish ?? '',
    date: local ? local.slice(0, 10) : (raw.dateOnly ?? dayKey),
    // An all-day activity keeps a start instant but has no time of day to edit.
    time: block.entityType === 'activity' && block.allDay ? '' : localTime,
    cost: raw.cost != null ? String(raw.cost) : '',
    currency: raw.currency ?? defaultCurrency,
    notes: raw.notes ?? '',
    rating: block.rating ?? 5,
    locationId: raw.locationId ?? null,
    endLocationId: raw.endLocationId ?? null,
  };
}

function sameForm(a: FormState, b: FormState): boolean {
  return (Object.keys(a) as Array<keyof FormState>).every((key) => a[key] === b[key]);
}

/** Query keys that change when a block is saved or deleted. Matches the keys the trip page reads. */
function queryKeysFor(entityType: ChronicleBlock['entityType'], tripId: number): unknown[][] {
  const money: unknown[][] = [
    ['expenses', tripId],
    ['budget-summary', tripId],
    ['settle-up', tripId],
  ];
  // An item's place decides where it sits in the by-city view.
  const cities: unknown[][] = [[...tripCitiesQueryKey(tripId)]];
  switch (entityType) {
    case 'activity':
      return [['activities', tripId], ...money, ...cities];
    case 'transportation':
      return [['transportation', tripId], ...money, ...cities];
    case 'lodging':
      return [['lodging', tripId], ...money, ...cities];
    case 'food':
      return [['food-log'], ...cities];
    case 'journal':
      return [['journal', tripId], ...cities];
    case 'expense':
      return [...money, ['trip', tripId]];
  }
}

/**
 * In-place Inspector panel for the Living Trip Chronicle.
 * Supports viewing details, inline editing, deleting, and opening LinkPanel
 * without jumping away to legacy CRUD tabs.
 *
 * Saving sends only the fields the user changed, so opening a block and
 * saving it untouched never rewrites cost, dates or names.
 */
export default function ChronicleInspector(props: ChronicleInspectorProps) {
  if (!props.block) {
    return (
      <div className="p-6 rounded-xl border border-dashed border-gray-300 dark:border-dusk-700 text-center text-xs text-slate dark:text-dusk-400">
        Select a block in the stream to see its details, edit it or link places.
      </div>
    );
  }
  // Keyed by block so selecting another block starts from a clean form.
  return <InspectorBody key={props.block.key} {...props} block={props.block} />;
}

function InspectorBody({
  tripId,
  block,
  dayKey,
  defaultCurrency,
  onOpenLegacyTab,
  onDeleted,
}: Omit<ChronicleInspectorProps, 'block'> & { block: ChronicleBlock }) {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const { isSubmitting, run } = useSubmitLock();
  const uid = useId();
  const [isEditing, setIsEditing] = useState(false);
  const [showLinks, setShowLinks] = useState(false);

  const initial = buildInitialForm(block, dayKey, defaultCurrency);
  const [seed, setSeed] = useState(initial);
  const [form, setForm] = useState(initial);

  // A background refetch can hand us new values for the same block. Take them
  // only when the user has no unsaved edits, so typing is never discarded.
  if (!sameForm(initial, seed)) {
    setSeed(initial);
    if (sameForm(form, seed)) setForm(initial);
  }

  const fields = getFieldSupport(block);
  const linkEntityType = LINKABLE_ENTITY_TYPE[block.entityType];
  const typeLabel = TYPE_LABELS[block.entityType];
  const typeNoun = typeLabel.toLowerCase();
  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const invalidateBlockQueries = async () => {
    await Promise.all(
      queryKeysFor(block.entityType, tripId).map((queryKey) =>
        queryClient.invalidateQueries({ queryKey })
      )
    );
  };

  const buildCostChanges = () => {
    const costChanged = form.cost.trim() !== seed.cost.trim();
    const currencyChanged = form.currency !== seed.currency;
    if (!costChanged && !currencyChanged) return {};
    if (costChanged) {
      return { cost: form.cost.trim() ? Number(form.cost) : null, currency: form.currency || null };
    }
    return { currency: form.currency || null };
  };

  const dateTimeChanged = form.date !== seed.date || form.time !== seed.time;
  const toIso = () =>
    convertDateTimeLocalToISO(`${form.date}T${form.time || '00:00'}`, block.timezone);

  /** Builds the update for the block's entity, holding only what changed. */
  const saveChanges = async (): Promise<boolean> => {
    const nameChanged = form.name !== seed.name;
    const notesChanged = form.notes !== seed.notes;
    const placeChanged = form.locationId !== seed.locationId;
    const notesValue = form.notes.trim() || null;
    const name = form.name.trim();

    if (block.entityType === 'activity') {
      const payload: UpdateActivityInput = {};
      if (nameChanged) payload.name = name;
      if (dateTimeChanged) {
        payload.startTime = toIso();
        payload.allDay = !form.time;
      }
      if (notesChanged) payload.notes = notesValue;
      if (placeChanged) payload.locationId = form.locationId;
      Object.assign(payload, buildCostChanges());
      if (Object.keys(payload).length === 0) return true;
      await activityService.updateActivity(block.entityId, payload);
    } else if (block.entityType === 'transportation') {
      const payload: UpdateTransportationInput = {};
      if (dateTimeChanged) payload.departureTime = toIso();
      if (notesChanged) payload.notes = notesValue;
      if (placeChanged) payload.fromLocationId = form.locationId;
      if (form.endLocationId !== seed.endLocationId) payload.toLocationId = form.endLocationId;
      Object.assign(payload, buildCostChanges());
      if (Object.keys(payload).length === 0) return true;
      await transportationService.updateTransportation(block.entityId, payload);
    } else if (block.entityType === 'lodging') {
      const payload: UpdateLodgingInput = {};
      if (nameChanged) payload.name = name;
      if (dateTimeChanged && block.stayRole === 'check-out') payload.checkOutDate = toIso();
      if (dateTimeChanged && block.stayRole === 'check-in') payload.checkInDate = toIso();
      if (notesChanged) payload.notes = notesValue;
      if (placeChanged) payload.locationId = form.locationId;
      Object.assign(payload, buildCostChanges());
      if (Object.keys(payload).length === 0) return true;
      await lodgingService.updateLodging(block.entityId, payload);
    } else if (block.entityType === 'food') {
      const payload: UpdateFoodLogEntryInput = {};
      if (nameChanged) payload.restaurantName = name;
      if (form.dish !== seed.dish) payload.dish = form.dish.trim();
      if (form.rating !== seed.rating) payload.rating = form.rating;
      if (form.date !== seed.date) payload.date = form.date || null;
      if (notesChanged) payload.notes = notesValue;
      if (placeChanged) payload.locationId = form.locationId;
      if (Object.keys(payload).length === 0) return true;
      await foodLogService.updateEntry(tripId, block.entityId, payload);
    } else if (block.entityType === 'journal') {
      const payload: UpdateJournalEntryInput = {};
      if (nameChanged) payload.title = name || null;
      if (notesChanged) {
        // An entry needs some content; fall back to the title when the text is cleared.
        const content = form.notes.trim() || name;
        if (!content) {
          toast.error('Add a title or some text before saving.');
          return false;
        }
        payload.content = content;
      }
      if (form.date !== seed.date) payload.entryDate = form.date || null;
      if (placeChanged) payload.locationId = form.locationId;
      if (Object.keys(payload).length === 0) return true;
      await journalEntryService.updateJournalEntry(block.entityId, payload);
    } else if (block.entityType === 'expense') {
      const payload: UpdateExpenseInput = {};
      if (nameChanged) payload.description = name;
      if (form.cost.trim() !== seed.cost.trim() || form.currency !== seed.currency) {
        if (!form.cost.trim() || !Number.isFinite(Number(form.cost))) {
          toast.error('Enter an amount for this expense.');
          return false;
        }
        const costChanges = buildCostChanges();
        if (costChanges.cost != null) payload.amount = costChanges.cost;
        if ('currency' in costChanges) payload.currency = costChanges.currency;
      }
      if (form.date !== seed.date) payload.date = form.date || null;
      if (notesChanged) payload.notes = notesValue;
      if (Object.keys(payload).length === 0) return true;
      await expenseService.updateExpense(tripId, block.entityId, payload);
    }
    return true;
  };

  const handleSave = () =>
    run(async () => {
      if (fields.name && block.entityType !== 'journal' && !form.name.trim()) {
        toast.error(
          block.entityType === 'food' ? 'Add a restaurant name.' : 'Add a title before saving.'
        );
        return;
      }
      try {
        const saved = await saveChanges();
        if (!saved) return;
        await invalidateBlockQueries();
        toast.success('Saved');
        setIsEditing(false);
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't save your changes. Try again."));
      }
    });

  const handleCancel = () => {
    setForm(seed);
    setIsEditing(false);
  };

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: `Delete ${typeNoun}?`,
      message: `"${block.title}" is removed from this trip. You can't undo this.`,
      confirmLabel: `Delete ${typeNoun}`,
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
      toast.success(`Deleted ${typeNoun}`);
      onDeleted?.();
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Couldn't delete this ${typeNoun}. Try again.`));
    }
  };

  const whenLabel =
    block.stayRole === 'check-out' ? 'Check-out' : block.stayRole === 'check-in' ? 'Check-in' : '';
  const dayLabel = whenLabel ? `${whenLabel} day` : 'Day';
  const timeLabel = whenLabel ? `${whenLabel} time` : 'Time';
  const labelClass = 'block font-semibold text-slate dark:text-dusk-400 mb-1';
  const displayCost = block.raw?.cost ?? block.cost;
  const displayCurrency = block.raw?.currency ?? block.currency ?? defaultCurrency;

  return (
    <div className="p-4 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 text-primary-600 dark:text-gold">
          {typeLabel}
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
          {fields.name && (
            <div>
              <label htmlFor={`${uid}-name`} className={labelClass}>
                {block.entityType === 'food'
                  ? 'Restaurant'
                  : block.entityType === 'expense'
                    ? 'Description'
                    : 'Title'}
              </label>
              <input
                id={`${uid}-name`}
                type="text"
                value={form.name}
                onChange={(e) => setField('name', e.target.value)}
                className="input w-full text-xs"
              />
            </div>
          )}

          {fields.dish && (
            <div>
              <label htmlFor={`${uid}-dish`} className={labelClass}>
                Dish
              </label>
              <input
                id={`${uid}-dish`}
                type="text"
                value={form.dish}
                onChange={(e) => setField('dish', e.target.value)}
                className="input w-full text-xs"
              />
            </div>
          )}

          {(fields.day || fields.time || fields.rating) && (
            <div className="grid grid-cols-2 gap-2">
              {fields.day && (
                <div>
                  <label htmlFor={`${uid}-day`} className={labelClass}>
                    {dayLabel}
                  </label>
                  <input
                    id={`${uid}-day`}
                    type="date"
                    value={form.date}
                    onChange={(e) => setField('date', e.target.value)}
                    className="input w-full text-xs"
                  />
                </div>
              )}

              {fields.time && (
                <div>
                  <label htmlFor={`${uid}-time`} className={labelClass}>
                    {timeLabel}
                  </label>
                  <input
                    id={`${uid}-time`}
                    type="time"
                    value={form.time}
                    onChange={(e) => setField('time', e.target.value)}
                    className="input w-full text-xs"
                  />
                </div>
              )}

              {fields.rating && (
                <div>
                  <label htmlFor={`${uid}-rating`} className={labelClass}>
                    Rating
                  </label>
                  <select
                    id={`${uid}-rating`}
                    value={form.rating}
                    onChange={(e) => setField('rating', Number(e.target.value))}
                    className="input w-full text-xs"
                  >
                    {[5, 4, 3, 2, 1].map((r) => (
                      <option key={r} value={r}>
                        {r} {r === 1 ? 'star' : 'stars'}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {fields.cost && (
            <div>
              <label htmlFor={`${uid}-cost`} className={labelClass}>
                Cost
              </label>
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <input
                  id={`${uid}-cost`}
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.cost}
                  onChange={(e) => setField('cost', e.target.value)}
                  className="input w-full text-xs"
                />
                <CurrencySelect
                  value={form.currency}
                  onChange={(code) => setField('currency', code)}
                  allowEmpty={false}
                  className="input text-xs"
                  aria-label="Currency"
                />
              </div>
            </div>
          )}

          {fields.place && (
            <div>
              <label htmlFor={`${uid}-place`} className={labelClass}>
                {fields.endPlace ? 'From place' : 'Place'}
              </label>
              <PlacePicker
                id={`${uid}-place`}
                tripId={tripId}
                value={form.locationId}
                onChange={(placeId) => setField('locationId', placeId)}
              />
            </div>
          )}

          {fields.endPlace && (
            <div>
              <label htmlFor={`${uid}-end-place`} className={labelClass}>
                To place
              </label>
              <PlacePicker
                id={`${uid}-end-place`}
                tripId={tripId}
                value={form.endLocationId}
                onChange={(placeId) => setField('endLocationId', placeId)}
              />
            </div>
          )}

          <div>
            <label htmlFor={`${uid}-notes`} className={labelClass}>
              {block.entityType === 'journal' ? 'Entry' : 'Notes'}
            </label>
            <textarea
              id={`${uid}-notes`}
              rows={block.entityType === 'journal' ? 4 : 3}
              value={form.notes}
              onChange={(e) => setField('notes', e.target.value)}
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
                onClick={handleCancel}
                className="btn btn-secondary text-xs py-1.5 px-3"
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="btn btn-primary text-xs py-1.5 px-3"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Saving…' : 'Save'}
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
                {displayCost != null
                  ? `${displayCurrency} ${displayCost.toLocaleString()}`.trim()
                  : 'Not set'}
              </dd>
            </div>
            {(block.place || block.endPlace) && (
              <div className="col-span-2">
                <dt className="text-slate dark:text-dusk-400">Place</dt>
                <dd className="font-semibold text-charcoal dark:text-white mt-0.5">
                  {[block.place, block.endPlace]
                    .filter((place): place is NonNullable<typeof place> => Boolean(place))
                    .map((place) => placeLabel(place))
                    .join(' to ')}
                </dd>
              </div>
            )}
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
