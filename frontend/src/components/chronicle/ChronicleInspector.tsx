import { forwardRef, useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import type { EntityType } from '../../types/entityLink';
import type { UpdateActivityInput } from '../../types/activity';
import type { UpdateTransportationInput } from '../../types/transportation';
import type { UpdateLodgingInput } from '../../types/lodging';
import type { UpdateFoodLogEntryInput } from '../../types/foodLog';
import type { UpdateJournalEntryInput } from '../../types/journalEntry';
import type { UpdateExpenseInput, ExpenseCategory } from '../../types/expense';
import type { Activity } from '../../types/activity';
import { EXPENSE_CATEGORIES } from '../../types/expense';
import type { UpdateCustomItemInput } from '../../types/customItem';
import { isTransportationType, type FlightTracking } from '../../types/transportation';
import flightTrackingService from '../../services/flightTracking.service';
import FlightStatusBadge from '../FlightStatusBadge';
import { isLodgingType } from '../../types/lodging';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import lodgingService from '../../services/lodging.service';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import journalEntryService from '../../services/journalEntry.service';
import customItemService from '../../services/customItem.service';
import { convertDateTimeLocalToISO, formatTimeInTimezone } from '../../utils/timezone';
import { getApiErrorMessage } from '../../lib/errors';
import { safeHref } from '../../utils/safeUrl';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { useUnsavedChangesWarning } from '../../hooks/useUnsavedChangesWarning';
import { useShowBudget } from '../../hooks/useShowBudget';
import formatCurrency from '../../utils/formatCurrency';
import { tripCitiesQueryKey } from '../../hooks/usePlaces';
import { invalidateTripItems } from '../../lib/invalidateTripItems';
import { useMealPhotos, mealPhotoFailureMessage } from '../../hooks/useMealPhotos';
import { buildSplitInput, emptySplitState, splitStateFromExpense, type SplitFormState } from '../../utils/expenseSplit';
import { ratingStars } from '../../utils/foodLog';
import {
  ExpenseConvertedAmount,
  ExpenseReceiptField,
  ExpenseSplitSection,
  ExpenseViewRows,
} from './ExpenseDetailFields';
import { useParticipantKeys } from '../../hooks/useExpenseParticipants';
import { MealActivityField, MealDiningStopRow, MealPhotosField } from './MealDetailFields';
import FoodLogPhotoStrip from '../FoodLogPhotoStrip';
import LinkPanel from '../LinkPanel';
import LinkedEntitiesDisplay from '../LinkedEntitiesDisplay';
import BookingDeadlinesSection from '../BookingDeadlinesSection';
import DietaryBadges from '../DietaryBadges';
import MarkdownEditor from '../MarkdownEditor';
import userService from '../../services/user.service';
import { useBookingDeadlineDrafts } from '../../hooks/useBookingDeadlineDrafts';
import type { DeadlineEntityType } from '../../types/bookingDeadline';
import CurrencySelect from '../CurrencySelect';
import PlacePicker from '../PlacePicker';
import Icon from '../ui/Icon';
import { OpeningHoursNote } from './ChronicleHoursChip';
import { AfterSunsetNote } from './ChronicleDaylightLine';
import type { ActivityOpeningCheck } from '../../types/openingCheck';
import type { AfterSunsetWarning } from '../../utils/chronicleDaylight';
import MarkdownRenderer from '../MarkdownRenderer';
import StarRating from '../ui/StarRating';
import EmptyState from '../EmptyState';
import { CHRONICLE_TYPES, chronicleSubtitle } from './chronicleTypes';
import FieldError from './FieldError';
import { fieldErrorProps } from './fieldErrorProps';
import { itemNoun } from './chronicleOptions';
import { chronicleDirectionsDestination } from './chronicleDirections';
import DirectionsButton from '../DirectionsButton';
import { chronicleArrival, chronicleArrivalLabel } from '../../utils/chronicleArrival';
import { placeLabel } from '../../utils/placeFromGeocode';
import {
  buildInitialForm,
  getFieldSupport,
  reinterpretInstant,
  sameForm,
  type InspectorFormState,
} from './inspectorForm';
import {
  InspectorDetailFields,
  InspectorKindFields,
  InspectorTimingFields,
} from './InspectorExtraFields';
import PlanBBackupField from './PlanBBackupField';

interface ChronicleInspectorProps {
  tripId: number;
  block: ChronicleBlock | null;
  dayKey: string;
  defaultCurrency: string;
  /** Currency the cost field starts in on an item with no cost yet. Defaults to `defaultCurrency`. */
  entryCurrency?: string;
  /** The trip's zone (resolved). What "follow the trip" means when the time zone is cleared. */
  tripTimezone?: string;
  onDeleted?: () => void;
  /**
   * Reports whether the open block has unsaved edits. A parent can use it to hold back its own
   * navigation (day changes, closing a panel) until the edits are saved or discarded.
   */
  onDirtyChange?: (dirty: boolean) => void;
  /**
   * Called with the key of the block the Inspector is still showing when the user chose to keep
   * their edits instead of switching. A parent that has already moved its selection should move it
   * back to this key. Without it the Inspector still keeps the edited block on screen.
   */
  onRevertSelection?: (key: string) => void;
  /**
   * Changes each time the parent opens Details on purpose (a row click, "Show details"). Focus moves
   * to the Details heading then, so keyboard and screen reader users land on what opened.
   */
  focusToken?: number;
  /**
   * The level of the "Details" heading (its title is one level below). 2 beside the list, deeper when
   * the panel sits under a row, so the page's outline stays in order. Default 2.
   */
  headingLevel?: 2 | 3 | 4;
  /** What the place's opening hours say about this visit, shown as a note while not editing. */
  openingCheck?: ActivityOpeningCheck | null;
  afterSunsetWarning?: AfterSunsetWarning | null;
}

/** Validation messages by form field, shown next to the field. */
type FormErrors = Partial<Record<keyof InspectorFormState, string>>;

/** The id suffix of the input for each field that can show an error. */
const FIELD_IDS: Partial<Record<keyof InspectorFormState, string>> = {
  name: 'name',
  date: 'day',
  endAt: 'end',
  arrivalAt: 'arrival',
  cost: 'cost',
  notes: 'notes',
  dish: 'dish',
};

/** The time offered when an all-day item becomes a timed one, as the full form's fallback. */
const DEFAULT_TIMED_START = '12:00';

const LINKABLE_ENTITY_TYPE: Partial<Record<ChronicleBlock['entityType'], EntityType>> = {
  activity: 'ACTIVITY',
  transportation: 'TRANSPORTATION',
  lodging: 'LODGING',
  journal: 'JOURNAL_ENTRY',
  custom: 'CUSTOM_ITEM',
};

/** Two split forms say the same thing: the same payer and method, and the same typed shares. */
function sameSplit(a: SplitFormState, b: SplitFormState): boolean {
  if (a.paidBy !== b.paidBy || a.method !== b.method) return false;
  const same = <T,>(left: Record<string, T>, right: Record<string, T>, empty: T) =>
    [...new Set([...Object.keys(left), ...Object.keys(right)])].every(
      (key) => (left[key] ?? empty) === (right[key] ?? empty)
    );
  return same(a.included, b.included, false) && same(a.amounts, b.amounts, '') && same(a.percentages, b.percentages, '');
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

function isExpenseCategory(value: string): value is ExpenseCategory {
  return EXPENSE_CATEGORIES.some((category) => category === value);
}

/** Query keys that change when a block is saved or deleted. Matches the keys the trip page reads. */
function queryKeysFor(entityType: ChronicleBlock['entityType'], tripId: number): unknown[][] {
  const money: unknown[][] = [
    ['expenses', tripId],
    ['budget-summary', tripId],
    ['settle-up', tripId],
  ];
  // An item's place decides where it sits in the Places view.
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
    case 'custom':
      return [['customItems', tripId], ...money, ...cities];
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
  const { onDirtyChange, onRevertSelection, focusToken } = props;
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Details was opened on purpose (a row click): land on its heading. Not on a plain selection
  // change, such as a map pin, which must not take focus from where the user is.
  useEffect(() => {
    if (focusToken) headingRef.current?.focus();
  }, [focusToken]);

  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  // The block on screen. It follows the parent's selection unless the form has unsaved edits.
  const [shown, setShown] = useState<ChronicleBlock | null>(props.block);
  const [dirty, setDirty] = useState(false);
  const incomingKey = props.block?.key ?? null;
  const shownKey = shown?.key ?? null;
  const following = !dirty || incomingKey === shownKey;

  // Take the parent's block (and any background refresh of it) whenever nothing would be lost.
  if (following && shown !== props.block) setShown(props.block);
  const block = following ? props.block : shown;

  const latest = useRef({ block: props.block, shownKey });
  latest.current = { block: props.block, shownKey };
  // The incoming key already asked about, so one pick never opens the dialog twice.
  // `undefined` means nothing was asked yet; `null` is the "selection cleared" case.
  const askedFor = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  // Leaving the panel leaves nothing unsaved behind, so the page stops guarding it.
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  useEffect(() => {
    if (incomingKey === shownKey) {
      askedFor.current = undefined;
      return;
    }
    if (!dirty || askedFor.current === incomingKey) return;
    askedFor.current = incomingKey;
    void confirm({
      title: 'Discard unsaved changes?',
      message: 'Your edits to this item will be lost.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      variant: 'warning',
    }).then((discard) => {
      if (discard) {
        setDirty(false);
        setShown(latest.current.block);
      } else if (latest.current.shownKey) {
        onRevertSelection?.(latest.current.shownKey);
      }
    });
  }, [incomingKey, shownKey, dirty, confirm, onRevertSelection]);

  return (
    <>
      {block ? (
        // Keyed by block so a switch the user agreed to starts from a clean form.
        <InspectorBody key={block.key} {...props} block={block} onDirtyReport={setDirty} headingRef={headingRef} />
      ) : (
        <div className="panel">
          <EmptyState.Compact
            icon="list"
            message="Pick an item in the stream to see its details, edit it or link places."
            className="py-4 text-sm"
          />
        </div>
      )}
      <ConfirmDialogComponent />
    </>
  );
}

type HeadingLevel = 2 | 3 | 4 | 5;

/** The Details badge heading, at the level the page's outline needs. */
const BadgeHeading = forwardRef<HTMLHeadingElement, { level: HeadingLevel; className: string; children: ReactNode }>(
  function BadgeHeading({ level, className, children }, ref) {
    const Tag = `h${level}` as 'h2' | 'h3' | 'h4' | 'h5';
    return (
      <Tag ref={ref} tabIndex={-1} className={className}>
        {children}
      </Tag>
    );
  }
);

function TitleHeading({ level, className, children }: { level: number; className: string; children: ReactNode }) {
  const Tag = `h${Math.min(level, 6)}` as 'h3' | 'h4' | 'h5' | 'h6';
  return <Tag className={className}>{children}</Tag>;
}

/** A flight's full status (gate, terminal, delays, baggage) with a "Refresh status" button. */
function InspectorFlightStatus({
  tripId,
  flightTracking,
}: {
  tripId: number;
  flightTracking: FlightTracking;
}) {
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitLock();

  const handleRefresh = () =>
    run(async () => {
      try {
        // The per-flight read can answer from a fresh cache; the trip refresh always asks the provider.
        await flightTrackingService.refreshFlightsForTrip(tripId);
        await queryClient.invalidateQueries({ queryKey: ['transportation', tripId] });
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't refresh the flight status. Try again."));
      }
    });

  return (
    <div className="space-y-2" data-testid="inspector-flight-status">
      <FlightStatusBadge flightTracking={flightTracking} />
      <button
        type="button"
        onClick={handleRefresh}
        disabled={isSubmitting}
        className="btn-ghost-sm"
      >
        <Icon name="sync" size={16} />
        {isSubmitting ? 'Refreshing…' : 'Refresh status'}
      </button>
    </div>
  );
}

function InspectorBody({
  tripId,
  block,
  dayKey,
  defaultCurrency,
  entryCurrency = defaultCurrency,
  tripTimezone,
  onDeleted,
  onDirtyReport,
  headingRef,
  headingLevel = 2,
  openingCheck,
  afterSunsetWarning,
}: Omit<ChronicleInspectorProps, 'block' | 'onDirtyChange' | 'onRevertSelection' | 'focusToken'> & {
  block: ChronicleBlock;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onDirtyReport: (dirty: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const { isSubmitting, run } = useSubmitLock();
  const uid = useId();
  const [isEditing, setIsEditing] = useState(false);
  const [showLinks, setShowLinks] = useState(false);
  // "Move to no day": the save clears the item's start (and end) so it waits in the Triage tray.
  const [clearDay, setClearDay] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const initial = buildInitialForm(block, dayKey, (block.raw?.cost ?? block.cost) == null ? entryCurrency : defaultCurrency);
  const [seed, setSeed] = useState(initial);
  const [form, setForm] = useState(initial);

  // Expense: who paid and the split, and the receipt. Meal: the photo edits. Held until Save, so
  // Cancel drops them. They start from the stored values each time editing opens.
  const expense = block.raw?.expense;
  const meal = block.raw?.meal;
  const [splitForm, setSplitForm] = useState<SplitFormState>(emptySplitState);
  const [splitSeed, setSplitSeed] = useState<SplitFormState>(emptySplitState);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [removeReceipt, setRemoveReceipt] = useState(false);
  const mealPhotos = useMealPhotos(meal?.photos);
  const participantKeys = useParticipantKeys(tripId, block.entityType === 'expense');
  // Set when the item saved but a follow-up (split, receipt, photos) did not, so "Saved" is not shown.
  const partialFailure = useRef(false);

  // Booking deadlines ride along with the form for the three types that carry them.
  const deadlineType: DeadlineEntityType | null =
    block.entityType === 'activity' || block.entityType === 'transportation' || block.entityType === 'lodging'
      ? block.entityType
      : null;
  const deadlines = useBookingDeadlineDrafts({
    tripId,
    entityType: deadlineType ?? 'activity',
    entityId: deadlineType ? block.entityId : null,
    active: isEditing && deadlineType !== null,
    entityTimezone: block.raw?.timezone,
    tripTimezone,
  });

  // A background refetch can hand us new values for the same block. Take them
  // only when the user has no unsaved edits, so typing is never discarded.
  if (!sameForm(initial, seed)) {
    setSeed(initial);
    if (sameForm(form, seed)) setForm(initial);
  }

  // Edit and Cancel/Save swap the controls in place, so focus goes with them instead of falling to the page.
  useEffect(() => {
    if (isEditing && !wasEditing.current) {
      formRef.current?.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea')?.focus();
    } else if (!isEditing && wasEditing.current) {
      editButtonRef.current?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  // Unsaved edits: the form differs from what was loaded, or "Move to no day" is armed.
  const extrasDirty =
    !sameSplit(splitForm, splitSeed) || receiptFile !== null || removeReceipt || mealPhotos.dirty;
  const dirty = isEditing && (!sameForm(form, seed) || clearDay || deadlines.dirty || extrasDirty);
  useEffect(() => {
    onDirtyReport(dirty);
  }, [dirty, onDirtyReport]);
  // Leaving the block (an agreed switch, or the panel closing) leaves nothing unsaved behind.
  useEffect(() => () => onDirtyReport(false), [onDirtyReport]);

  // Page unload and reload warn while edits are open.
  const warning = useUnsavedChangesWarning(
    { form, clearDay, deadlines: deadlines.dirty, extras: extrasDirty },
    isEditing
  );
  const { captureInitialValues } = warning;
  useEffect(() => {
    if (isEditing) captureInitialValues({ form: seed, clearDay: false, deadlines: false, extras: false });
  }, [isEditing, seed, captureInitialValues]);

  const showCosts = useShowBudget();
  // A hidden cost keeps its loaded value in the form, so saving never changes it.
  const support = getFieldSupport(block);
  const fields = { ...support, cost: support.cost && showCosts };
  // The viewer's dietary preferences lift matching badges first, as the activity list does.
  const { data: viewer } = useQuery({
    queryKey: ['user', 'me'],
    queryFn: () => userService.getMe(),
    enabled: block.entityType === 'activity' && Boolean(block.raw?.dietaryTags?.length),
  });
  const userDietaryPreferences = viewer?.dietaryPreferences ?? [];
  const linkEntityType = LINKABLE_ENTITY_TYPE[block.entityType];
  const typeStyle = CHRONICLE_TYPES[block.entityType];
  const typeLabel = typeStyle.label;
  const typeNoun = itemNoun(block.entityType, block.raw?.transportType);
  // The thing's own name, as the dialogs and toasts call it ("Check-out: Hotel" is the same stay).
  const itemName = block.raw?.name || block.title;
  const setField = <K extends keyof InspectorFormState>(key: K, value: InspectorFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  };

  const invalidateBlockQueries = async () => {
    await Promise.all([
      // The shared refresh keeps the Budget view and the side panel totals in step.
      invalidateTripItems(queryClient, tripId),
      ...queryKeysFor(block.entityType, tripId).map((queryKey) =>
        queryClient.invalidateQueries({ queryKey })
      ),
    ]);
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

  // The zone the typed times are read in: the one picked in the form, else the trip's.
  const formZone = form.timezone || tripTimezone || block.timezone;
  const tzChanged = form.timezone !== seed.timezone;
  // An activity or custom item is all day when the box is ticked or it has no time of day. Saved
  // as the full form does: the start at 00:00 and the end (a day) at 23:59.
  const allDayNow = fields.allDay && (form.allDay || !form.time);
  const allDayChanged = allDayNow !== seed.allDay;
  const dayTimeChanged = form.date !== seed.date || form.time !== seed.time;
  // Changing the zone keeps the wall clock and moves the instant, as the full form does.
  const startChanged = !clearDay && form.date !== '' && (dayTimeChanged || tzChanged || allDayChanged);
  const endChanged =
    !clearDay &&
    (form.endAt !== seed.endAt || ((tzChanged || allDayChanged) && form.endAt !== ''));
  const toIso = () =>
    convertDateTimeLocalToISO(`${form.date}T${allDayNow ? '00:00' : form.time || '00:00'}`, formZone);
  const endIso = () =>
    form.endAt
      ? convertDateTimeLocalToISO(allDayNow ? `${form.endAt.slice(0, 10)}T23:59` : form.endAt, formZone)
      : null;
  const text = (value: string) => value.trim() || null;
  const textChanged = (key: keyof InspectorFormState) => form[key] !== seed[key];
  /** Shows the problems next to their fields and moves focus to the first one. */
  const failWith = (found: FormErrors) => {
    setErrors(found);
    const first = (Object.keys(found) as Array<keyof InspectorFormState>)[0];
    const target = first ? FIELD_IDS[first] : undefined;
    if (target) window.setTimeout(() => document.getElementById(`${uid}-${target}`)?.focus(), 0);
  };

  /** Builds the update for the block's entity, holding only what changed. */
  const saveChanges = async (): Promise<boolean> => {
    const nameChanged = form.name !== seed.name;
    const notesChanged = form.notes !== seed.notes;
    const placeChanged = form.locationId !== seed.locationId;
    const notesValue = form.notes.trim() || null;
    const name = form.name.trim();

    if (fields.time && !clearDay) {
      if (seed.date && !form.date) {
        failWith({ date: 'Pick a day to save this.' });
        return false;
      }
      if (!form.date && (form.time || form.endAt || form.arrivalAt)) {
        failWith({ date: 'Pick a day before setting a time.' });
        return false;
      }
      if (form.date && form.endAt && endIso() && endIso()! <= toIso()) {
        failWith({ endAt: 'The end time has to be after the start.' });
        return false;
      }
      if (
        block.entityType === 'transportation' &&
        form.date &&
        form.arrivalAt &&
        convertDateTimeLocalToISO(form.arrivalAt, form.arrivalTimezone || formZone) < toIso()
      ) {
        failWith({ arrivalAt: "The arrival can't be before the departure." });
        return false;
      }
    }

    if (block.entityType === 'activity') {
      const payload: UpdateActivityInput = {};
      if (nameChanged) payload.name = name;
      if (startChanged) {
        payload.startTime = toIso();
        payload.allDay = allDayNow;
      }
      if (clearDay) {
        payload.startTime = null;
        payload.allDay = false;
        if (seed.endAt) payload.endTime = null;
      }
      if (endChanged) payload.endTime = endIso();
      if (tzChanged) payload.timezone = form.timezone || null;
      if (textChanged('category')) payload.category = text(form.category);
      if (textChanged('description')) payload.description = text(form.description);
      if (textChanged('bookingUrl')) payload.bookingUrl = text(form.bookingUrl);
      if (textChanged('bookingReference')) payload.bookingReference = text(form.bookingReference);
      if (notesChanged) payload.notes = notesValue;
      if (placeChanged) payload.locationId = form.locationId;
      if (form.parentId !== seed.parentId) payload.parentId = form.parentId;
      if (!sameTags(form.dietaryTags, seed.dietaryTags)) {
        payload.dietaryTags = form.dietaryTags.length > 0 ? form.dietaryTags : null;
      }
      Object.assign(payload, buildCostChanges());
      if (Object.keys(payload).length === 0) return true;
      await activityService.updateActivity(block.entityId, payload);
    } else if (block.entityType === 'transportation') {
      const payload: UpdateTransportationInput = {};
      if (startChanged) payload.departureTime = toIso();
      if (clearDay) {
        payload.departureTime = null;
        if (seed.arrivalAt) payload.arrivalTime = null;
      }
      if (tzChanged) payload.startTimezone = form.timezone || null;
      // An arrival with no zone of its own follows the departure zone, so it moves with it.
      const arrivalZone = form.arrivalTimezone || formZone;
      const arrivalZoneChanged = form.arrivalTimezone !== seed.arrivalTimezone;
      const arrivalFollowsZone = tzChanged && !form.arrivalTimezone && form.arrivalAt !== '';
      if (arrivalZoneChanged) payload.endTimezone = form.arrivalTimezone || null;
      if (
        !clearDay &&
        (form.arrivalAt !== seed.arrivalAt ||
          arrivalFollowsZone ||
          (arrivalZoneChanged && form.arrivalAt !== ''))
      ) {
        payload.arrivalTime = form.arrivalAt
          ? convertDateTimeLocalToISO(form.arrivalAt, arrivalZone)
          : null;
      }
      if (textChanged('transportType') && isTransportationType(form.transportType)) {
        payload.type = form.transportType;
      }
      if (textChanged('fromName')) payload.fromLocationName = text(form.fromName);
      if (textChanged('toName')) payload.toLocationName = text(form.toName);
      if (textChanged('carrier')) payload.carrier = text(form.carrier);
      if (textChanged('vehicleNumber')) payload.vehicleNumber = text(form.vehicleNumber);
      if (textChanged('confirmationNumber')) payload.confirmationNumber = text(form.confirmationNumber);
      if (notesChanged) payload.notes = notesValue;
      if (placeChanged) payload.fromLocationId = form.locationId;
      if (form.endLocationId !== seed.endLocationId) payload.toLocationId = form.endLocationId;
      if (form.loyaltyProgramId !== seed.loyaltyProgramId) {
        payload.loyaltyProgramId = form.loyaltyProgramId;
      }
      Object.assign(payload, buildCostChanges());
      if (Object.keys(payload).length === 0) return true;
      await transportationService.updateTransportation(block.entityId, payload);
    } else if (block.entityType === 'lodging') {
      const payload: UpdateLodgingInput = {};
      const raw = block.raw;
      if (nameChanged) payload.name = name;
      // Both instants move together when the zone changes, so a stay never straddles two zones.
      const otherInstant = (iso: string | null | undefined) =>
        tzChanged && iso ? reinterpretInstant(iso, block.timezone, formZone) : undefined;
      const checkIn =
        block.stayRole === 'check-in' && startChanged ? toIso() : otherInstant(raw?.checkIn);
      const checkOut =
        block.stayRole === 'check-out' && startChanged ? toIso() : otherInstant(raw?.checkOut);
      if (checkIn !== undefined) payload.checkInDate = checkIn;
      if (checkOut !== undefined) payload.checkOutDate = checkOut;
      if (tzChanged) payload.timezone = form.timezone || null;
      if (textChanged('stayType') && isLodgingType(form.stayType)) payload.type = form.stayType;
      if (textChanged('address')) payload.address = text(form.address);
      if (textChanged('confirmationNumber')) payload.confirmationNumber = text(form.confirmationNumber);
      if (textChanged('bookingUrl')) payload.bookingUrl = text(form.bookingUrl);
      if (notesChanged) payload.notes = notesValue;
      if (placeChanged) payload.locationId = form.locationId;
      if (form.loyaltyProgramId !== seed.loyaltyProgramId) {
        payload.loyaltyProgramId = form.loyaltyProgramId;
      }
      Object.assign(payload, buildCostChanges());
      if (Object.keys(payload).length === 0) return true;
      await lodgingService.updateLodging(block.entityId, payload);
    } else if (block.entityType === 'custom') {
      const payload: UpdateCustomItemInput = {};
      if (nameChanged) payload.name = name;
      if (startChanged) {
        payload.startTime = toIso();
        payload.allDay = allDayNow;
      }
      if (clearDay) {
        payload.startTime = null;
        payload.allDay = false;
        if (seed.endAt) payload.endTime = null;
      }
      if (endChanged) payload.endTime = endIso();
      if (tzChanged) payload.timezone = form.timezone || null;
      if (form.customTypeId !== seed.customTypeId) payload.typeId = form.customTypeId;
      if (textChanged('bookingUrl')) payload.url = text(form.bookingUrl);
      if (textChanged('confirmationNumber')) payload.confirmationNumber = text(form.confirmationNumber);
      if (notesChanged) payload.notes = notesValue;
      if (placeChanged) payload.locationId = form.locationId;
      Object.assign(payload, buildCostChanges());
      if (Object.keys(payload).length === 0) return true;
      await customItemService.updateCustomItem(block.entityId, payload);
    } else if (block.entityType === 'food') {
      const payload: UpdateFoodLogEntryInput = {};
      if (nameChanged) payload.restaurantName = name;
      if (form.dish !== seed.dish) payload.dish = form.dish.trim();
      if (form.rating !== seed.rating) payload.rating = form.rating;
      if (form.orderAgain !== seed.orderAgain) payload.orderAgain = form.orderAgain;
      if (form.date !== seed.date) payload.date = form.date || null;
      if (notesChanged) payload.notes = notesValue;
      if (placeChanged) payload.locationId = form.locationId;
      if (form.activityId !== seed.activityId) payload.activityId = form.activityId;
      if (Object.keys(payload).length > 0) {
        await foodLogService.updateEntry(tripId, block.entityId, payload);
      }
      // The meal is saved by now; a photo that fails is reported and does not undo it.
      if (mealPhotos.dirty) {
        const failures = await mealPhotos.sync(tripId, block.entityId);
        if (failures > 0) {
          partialFailure.current = true;
          toast.error(mealPhotoFailureMessage(failures));
        }
      }
    } else if (block.entityType === 'journal') {
      const payload: UpdateJournalEntryInput = {};
      if (nameChanged) payload.title = name || null;
      if (notesChanged) {
        // An entry needs some content; fall back to the title when the text is cleared.
        const content = form.notes.trim() || name;
        if (!content) {
          failWith({ notes: 'Add a title or some text before saving.' });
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
          failWith({ cost: 'Enter an amount for this expense.' });
          return false;
        }
        const costChanges = buildCostChanges();
        if (costChanges.cost != null) payload.amount = costChanges.cost;
        if ('currency' in costChanges) payload.currency = costChanges.currency;
      }
      if (textChanged('category') && isExpenseCategory(form.category)) payload.category = form.category;
      if (form.date !== seed.date) payload.date = form.date || null;
      if (notesChanged) payload.notes = notesValue;

      // Built before saving, so a bad split is refused without half-saving the expense. The split is
      // sent again when the amount moves, as the full form does, so the shares follow the total.
      const amountMoved = form.cost.trim() !== seed.cost.trim();
      let splitInput = null;
      if (participantKeys.length > 0 && (!sameSplit(splitForm, splitSeed) || amountMoved)) {
        const hadSplit = Boolean(expense && (expense.paidBy !== null || expense.splits.length > 0));
        const split = buildSplitInput(splitForm, participantKeys, Number(form.cost), hadSplit);
        if (!split.ok) {
          toast.error(split.error);
          return false;
        }
        splitInput = split.input;
      }
      // Fixed now: the receipt belongs to the expense saved by this submit.
      const receipt = receiptFile;
      const dropReceipt = removeReceipt && !receipt;

      if (Object.keys(payload).length > 0) {
        await expenseService.updateExpense(tripId, block.entityId, payload);
      }
      // Each follow-up runs on its own: one failing never skips the other or loses the expense.
      if (splitInput) {
        try {
          await expenseService.setExpenseSplit(tripId, block.entityId, splitInput);
        } catch {
          partialFailure.current = true;
          toast.error("The expense was saved, but the split couldn't be saved. Edit the expense and try again.");
        }
      }
      if (receipt || dropReceipt) {
        try {
          if (receipt) {
            await expenseService.uploadReceipt(tripId, block.entityId, receipt);
          } else {
            await expenseService.deleteReceipt(tripId, block.entityId);
          }
        } catch {
          partialFailure.current = true;
          toast.error(
            receipt
              ? "The expense was saved, but the receipt photo wasn't attached. Edit the expense and try again."
              : "The expense was saved, but the receipt photo couldn't be removed. Edit the expense and try again."
          );
        }
      }
    }
    return true;
  };

  const handleSave = () =>
    run(async () => {
      setErrors({});
      partialFailure.current = false;
      if (fields.name && block.entityType !== 'journal' && !form.name.trim()) {
        failWith({
          name: block.entityType === 'food' ? 'Add a restaurant name.' : 'Add a title before saving.',
        });
        return;
      }
      if (fields.dish && !form.dish.trim()) {
        failWith({ dish: 'Add a dish.' });
        return;
      }
      // A deadline typed but not yet added is added now, or stops the save with a note on its row.
      if (deadlineType && !deadlines.flushEditor()) return;
      try {
        const saved = await saveChanges();
        if (!saved) return;
        // The item is saved by now; a deadline that fails is reported by name and does not undo it.
        if (deadlineType) await deadlines.apply(block.entityId, form.timezone || null);
        warning.markSaved();
        await invalidateBlockQueries();
        if (!partialFailure.current) {
          toast.success(clearDay ? 'Moved to no day yet. Find it in the Triage tray.' : 'Saved');
        }
        setClearDay(false);
        setIsEditing(false);
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't save your changes. Try again."));
      }
    });

  // Picking a dining stop fills in the restaurant and place, but never over what was typed or picked.
  const pickDiningStop = (activity: Activity | null) =>
    setForm((current) => ({
      ...current,
      activityId: activity?.id ?? null,
      name: current.name.trim() || !activity ? current.name : activity.name,
      locationId: current.locationId ?? activity?.locationId ?? null,
    }));

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleSave();
  };

  const startEditing = () => {
    if (expense) {
      const stored = splitStateFromExpense(expense);
      setSplitForm(stored);
      setSplitSeed(stored);
    }
    setReceiptFile(null);
    setRemoveReceipt(false);
    mealPhotos.reset();
    setIsEditing(true);
  };

  const handleCancel = () => {
    setSplitForm(splitSeed);
    setReceiptFile(null);
    setRemoveReceipt(false);
    mealPhotos.reset();
    setForm(seed);
    setClearDay(false);
    setErrors({});
    setIsEditing(false);
  };

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: `Delete ${typeNoun}?`,
      message: `"${itemName}" is removed from this trip. You can't undo this.`,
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
      } else if (block.entityType === 'custom') {
        await customItemService.deleteCustomItem(block.entityId);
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
  const labelClass = 'label text-xs mb-1';
  const nameError = fieldErrorProps(`${uid}-name-error`, errors.name);
  const dayError = fieldErrorProps(`${uid}-day-error`, errors.date);
  const costError = fieldErrorProps(`${uid}-cost-error`, errors.cost);
  const notesError = fieldErrorProps(`${uid}-notes-error`, errors.notes);
  const dishError = fieldErrorProps(`${uid}-dish-error`, errors.dish);
  const directionsDestination = chronicleDirectionsDestination(block);
  const arrival = chronicleArrival(block, tripTimezone);
  const displayCost = block.raw?.cost ?? block.cost;
  const displayCurrency = block.raw?.currency ?? block.currency ?? defaultCurrency;

  return (
    <div className="panel space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BadgeHeading
          level={headingLevel}
          ref={headingRef}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/60 dark:focus-visible:ring-gold/60 ${typeStyle.badge}`}
        >
          <Icon name={typeStyle.icon} size={14} />
          <span className="sr-only">Details: </span>
          {typeLabel}
        </BadgeHeading>
        <div className="flex flex-wrap items-center gap-2">
          {!isEditing && (
            <button ref={editButtonRef} type="button" onClick={startEditing} className="btn-ghost-sm">
              <Icon name="edit" size={16} />
              Edit
            </button>
          )}
          {!isEditing && directionsDestination && (
            <DirectionsButton destination={directionsDestination} variant="inline" />
          )}
          {linkEntityType && (
            <button type="button" onClick={() => setShowLinks(true)} className="btn-ghost-sm">
              <Icon name="link" size={16} />
              Links
            </button>
          )}
        </div>
      </div>

      {!isEditing && <OpeningHoursNote check={openingCheck} />}
      {!isEditing && <AfterSunsetNote warning={afterSunsetWarning} />}

      {block.entityType === 'transportation' && block.flightTracking && (
        <InspectorFlightStatus tripId={tripId} flightTracking={block.flightTracking} />
      )}

      {isEditing ? (
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-3 text-sm">
          {fields.diningStop && (
            <MealActivityField id={`${uid}-dining-stop`} tripId={tripId} value={form.activityId} onChange={pickDiningStop} />
          )}

          {fields.name && (
            <div>
              <label
                htmlFor={`${uid}-name`}
                className={`${labelClass} ${block.entityType === 'journal' ? '' : 'label-required'}`}
              >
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
                aria-required={block.entityType === 'journal' ? undefined : true}
                className={`input w-full text-sm ${nameError.errorClass}`}
                aria-invalid={nameError['aria-invalid']}
                aria-describedby={nameError['aria-describedby']}
              />
              <FieldError id={`${uid}-name-error`} message={errors.name} />
            </div>
          )}

          {fields.dish && (
            <div>
              <label htmlFor={`${uid}-dish`} className={`${labelClass} label-required`}>
                Dish
              </label>
              <input
                id={`${uid}-dish`}
                type="text"
                value={form.dish}
                onChange={(e) => setField('dish', e.target.value)}
                aria-required="true"
                className={`input w-full text-sm ${dishError.errorClass}`}
                aria-invalid={dishError['aria-invalid']}
                aria-describedby={dishError['aria-describedby']}
              />
              <FieldError id={`${uid}-dish-error`} message={errors.dish} />
            </div>
          )}

          <InspectorKindFields
            uid={uid}
            fields={fields}
            form={form}
            setField={setField}
            errors={errors}
          />

          {(fields.day || fields.time || fields.rating) && (
            <div className="grid grid-cols-2 gap-2">
              {fields.day && !clearDay && (
                <div>
                  <label htmlFor={`${uid}-day`} className={labelClass}>
                    {dayLabel}
                  </label>
                  <input
                    id={`${uid}-day`}
                    type="date"
                    value={form.date}
                    onChange={(e) => setField('date', e.target.value)}
                    className={`input w-full text-sm ${dayError.errorClass}`}
                    aria-invalid={dayError['aria-invalid']}
                    aria-describedby={dayError['aria-describedby']}
                  />
                  <FieldError id={`${uid}-day-error`} message={errors.date} />
                </div>
              )}

              {fields.time && !clearDay && (
                <div>
                  <label htmlFor={`${uid}-time`} className={labelClass}>
                    {timeLabel}
                  </label>
                  <input
                    id={`${uid}-time`}
                    type="time"
                    value={form.time}
                    disabled={fields.allDay && form.allDay}
                    onChange={(e) => setField('time', e.target.value)}
                    className="input w-full text-sm"
                  />
                </div>
              )}

              {fields.rating && (
                <div>
                  <span id={`${uid}-rating-label`} className={labelClass}>
                    Rating
                  </span>
                  <StarRating
                    value={form.rating}
                    onChange={(rating) => setField('rating', rating)}
                    labelledBy={`${uid}-rating-label`}
                  />
                </div>
              )}
            </div>
          )}

          {fields.allDay && fields.time && !clearDay && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allDay}
                onChange={(e) => {
                  setField('allDay', e.target.checked);
                  // Back to a timed item: offer a time, so the box does not leave it with none.
                  if (!e.target.checked && !form.time) setField('time', DEFAULT_TIMED_START);
                }}
                className="focus-ring rounded accent-primary-600 dark:accent-gold"
              />
              <span className="font-semibold text-slate dark:text-dusk-400">All day</span>
            </label>
          )}

          {block.unscheduled && fields.day && !form.date && (
            <p className="text-slate dark:text-dusk-400">
              {block.entityType === 'journal'
                ? 'Whole trip, no specific day. Pick a day to tie this entry to it.'
                : 'No day yet. Pick a day to put this on the schedule.'}
            </p>
          )}

          {fields.clearDay && !block.unscheduled && !clearDay && (
            <button type="button" onClick={() => setClearDay(true)} className="btn-link-sm">
              Move to no day
            </button>
          )}
          {clearDay && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 p-2">
              <p className="text-slate dark:text-dusk-400">
                Saving takes this off its day. It waits in the Triage tray with no day yet.
              </p>
              <button type="button" onClick={() => setClearDay(false)} className="btn-link-sm">
                Keep on its day
              </button>
            </div>
          )}

          <InspectorTimingFields
            uid={uid}
            fields={clearDay ? { ...fields, endAt: false, transport: false } : fields}
            form={form}
            setField={setField}
            errors={errors}
          />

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
                  className={`input w-full text-sm ${costError.errorClass}`}
                  aria-invalid={costError['aria-invalid']}
                  aria-describedby={costError['aria-describedby']}
                />
                <CurrencySelect
                  value={form.currency}
                  onChange={(code) => setField('currency', code)}
                  allowEmpty={false}
                  className="input text-sm"
                  aria-label="Currency"
                />
              </div>
              <FieldError id={`${uid}-cost-error`} message={errors.cost} />
            </div>
          )}

          {fields.split && (
            <ExpenseSplitSection
              tripId={tripId}
              state={splitForm}
              onChange={setSplitForm}
              total={Number(form.cost) || 0}
              currency={form.currency}
            />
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

          <InspectorDetailFields
            uid={uid}
            fields={fields}
            form={form}
            setField={setField}
            tripId={tripId}
            entityId={block.entityId}
            hasSavedAddress={seed.address !== ''}
          />

          <div>
            <label htmlFor={`${uid}-notes`} className={labelClass}>
              {block.entityType === 'journal' ? 'Entry' : 'Notes'}
            </label>
            <MarkdownEditor
              id={`${uid}-notes`}
              rows={block.entityType === 'journal' ? 4 : 3}
              value={form.notes}
              onChange={(value) => setField('notes', value)}
              invalid={Boolean(errors.notes)}
              ariaDescribedBy={notesError['aria-describedby']}
              compact
            />
            <FieldError id={`${uid}-notes-error`} message={errors.notes} />
          </div>

          {fields.receipt && (
            <ExpenseReceiptField
              idPrefix={uid}
              title={itemName}
              existingPath={expense?.receiptPath ?? null}
              file={receiptFile}
              removed={removeReceipt}
              onPick={(file) => {
                setReceiptFile(file);
                setRemoveReceipt(false);
              }}
              onRemove={() => {
                setReceiptFile(null);
                if (expense?.receiptPath) setRemoveReceipt(true);
              }}
            />
          )}

          {fields.photos && <MealPhotosField idPrefix={uid} tripId={tripId} photos={mealPhotos} disabled={isSubmitting} />}

          {deadlineType && (
            <BookingDeadlinesSection
              drafts={deadlines.drafts}
              onChange={deadlines.change}
              timezone={deadlines.timezone}
              idPrefix={`${uid}-${deadlineType}`}
              editor={deadlines.editor}
              onEditorChange={deadlines.setEditor}
              editorError={deadlines.editorError}
            />
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-100 dark:border-dusk-700">
            <button type="button" onClick={handleDelete} className="btn-link-danger-sm">
              <Icon name="delete" size={16} />
              Delete
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancel}
                className="btn btn-secondary btn-sm"
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <>
          <div>
            <TitleHeading level={headingLevel + 1} className="font-display text-xl font-semibold text-charcoal dark:text-white">
              {block.title}
            </TitleHeading>
            {chronicleSubtitle(block) && (
              <p className="mt-0.5 text-sm text-slate dark:text-dusk-400">{chronicleSubtitle(block)}</p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-2 text-sm pt-2 border-t border-gray-100 dark:border-dusk-700">
            <div>
              <dt className="text-slate dark:text-dusk-400">{arrival && !block.unscheduled ? 'Departs' : 'Time'}</dt>
              <dd className="font-semibold tabular-nums text-charcoal dark:text-white mt-0.5">
                {block.unscheduled
                  ? 'No day yet'
                  : block.time
                    ? formatTimeInTimezone(block.time, block.timezone)
                    : 'All day'}
              </dd>
            </div>
            {arrival && !block.unscheduled && (
              <div>
                <dt className="text-slate dark:text-dusk-400">Arrives</dt>
                <dd className="font-semibold tabular-nums text-charcoal dark:text-white mt-0.5">
                  {chronicleArrivalLabel(arrival)}
                </dd>
              </div>
            )}
            {showCosts && (
              <div>
                <dt className="text-slate dark:text-dusk-400">Cost</dt>
                <dd className="font-semibold tabular-nums text-charcoal dark:text-white mt-0.5">
                  {displayCost != null ? formatCurrency(displayCost, displayCurrency) : 'Not set'}
                  {expense && <ExpenseConvertedAmount expense={expense} displayCurrency={defaultCurrency} />}
                </dd>
              </div>
            )}
            {block.entityType === 'food' && block.rating != null && (
              <div>
                <dt className="text-slate dark:text-dusk-400">Rating</dt>
                <dd className="mt-0.5 text-amber-500" aria-label={`${block.rating} out of 5`}>
                  {ratingStars(block.rating)}
                </dd>
              </div>
            )}
            {meal?.activityId != null && <MealDiningStopRow tripId={tripId} activityId={meal.activityId} />}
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
                <dt className="text-slate dark:text-dusk-400">Confirmation number</dt>
                <dd className="font-semibold tabular-nums text-charcoal dark:text-white mt-0.5">
                  {block.confirmationNumber}
                </dd>
              </div>
            )}
            {safeHref(block.raw?.bookingUrl) && (
              <div className="col-span-2">
                <dt className="text-slate dark:text-dusk-400">Link</dt>
                <dd className="mt-0.5 truncate">
                  <a
                    href={safeHref(block.raw?.bookingUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-primary-600 dark:text-gold hover:underline"
                  >
                    {block.raw?.bookingUrl}
                  </a>
                </dd>
              </div>
            )}
            {expense && <ExpenseViewRows tripId={tripId} expense={expense} />}
          </dl>

          {meal && meal.photos.length > 0 && (
            <div className="pt-2 border-t border-gray-100 dark:border-dusk-700">
              <FoodLogPhotoStrip photos={meal.photos} label={meal.dish || meal.restaurantName} />
            </div>
          )}

          {block.notes && (
            <div className="pt-2 border-t border-gray-100 dark:border-dusk-700">
              <div className="eyebrow mb-1 text-slate dark:text-dusk-400">Notes</div>
              <div className={block.entityType === 'journal' ? 'journal-prose' : ''}>
                <MarkdownRenderer content={block.notes} compact />
              </div>
            </div>
          )}

          {block.entityType === 'activity' && block.raw?.dietaryTags && block.raw.dietaryTags.length > 0 && (
            <div className="pt-2 border-t border-gray-100 dark:border-dusk-700">
              <DietaryBadges
                tags={block.raw.dietaryTags}
                userPreferences={userDietaryPreferences}
                maxDisplay={block.raw.dietaryTags.length}
              />
            </div>
          )}

          {block.entityType === 'activity' && !block.unscheduled && (
            <PlanBBackupField tripId={tripId} activityId={block.entityId} />
          )}

          {linkEntityType && (
            <LinkedEntitiesDisplay
              tripId={tripId}
              entityType={linkEntityType}
              entityId={block.entityId}
              compact
            />
          )}

          <div className="pt-2 border-t border-gray-100 dark:border-dusk-700 flex items-center justify-between">
            <button type="button" onClick={handleDelete} className="btn-link-danger-sm">
              <Icon name="delete" size={16} />
              Delete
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

