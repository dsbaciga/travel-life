import { useState, useEffect, useMemo, useRef, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import FormModal from '../FormModal';
import FormModalFooter from '../shared/FormModalFooter';
import { CollapsibleSection } from '../FormSection';
import CurrencySelect from '../CurrencySelect';
import MarkdownEditor from '../MarkdownEditor';
import BookingDeadlinesSection from '../BookingDeadlinesSection';
import AlsoCreatePlaceOption from '../forms/AlsoCreatePlaceOption';
import ManageItemTypesButton from './ManageItemTypesButton';
import PlacePicker from '../PlacePicker';
import TimezoneSelect from '../TimezoneSelect';
import Icon, { type IconName } from '../ui/Icon';
import Notice from '../ui/Notice';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import lodgingService from '../../services/lodging.service';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import journalEntryService from '../../services/journalEntry.service';
import customItemService from '../../services/customItem.service';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { useBookingDeadlineDrafts } from '../../hooks/useBookingDeadlineDrafts';
import { useLinkedCreate } from '../../hooks/useLinkedCreate';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { useUnsavedChangesWarning } from '../../hooks/useUnsavedChangesWarning';
import { useInvalidatePlaces, usePlaces } from '../../hooks/usePlaces';
import { useSaveAndAddAnother } from '../../hooks/useSaveAndAddAnother';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { useAuthStore } from '../../store/authStore';
import { convertDateTimeLocalToISO, dayKeyInTimezone, formatDateOnly } from '../../utils/timezone';
import { getApiErrorMessage } from '../../lib/errors';
import { formatClockLabel, parseQuickTime } from '../../utils/quickAddParse';
import { useShowBudget } from '../../hooks/useShowBudget';
import { isTimedMealPlan } from '../../utils/quickCaptureParser';
import { formatMinutes, suggestEnd } from '../../utils/suggestedDuration';
import { chainedStayDefaults, chainedTransportDefaults, dayOfLocal } from '../../utils/itemChaining';
import type { DeadlineEntityType } from '../../types/bookingDeadline';
import { isTransportationType, type Transportation, type TransportationType } from '../../types/transportation';
import { isLodgingType, type Lodging, type LodgingType } from '../../types/lodging';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '../../types/expense';
import { ActivityCategoryField } from './InspectorExtraFields';
import { ExpenseReceiptField, ExpenseSplitSection } from './ExpenseDetailFields';
import { useParticipantKeys } from '../../hooks/useExpenseParticipants';
import { MealActivityField, MealPhotosField } from './MealDetailFields';
import ReceiptScanButton, { ScanBadge } from '../ReceiptScanButton';
import { useMealPhotos, mealPhotoFailureMessage } from '../../hooks/useMealPhotos';
import { invalidateTripItems } from '../../lib/invalidateTripItems';
import { buildSplitInput, emptySplitState, type SplitFormState } from '../../utils/expenseSplit';
import { receiptToExpenseForm, type ScannedField } from '../../utils/receiptPrefill';
import type { ReceiptScanResult } from '../../services/receiptScan.service';
import type { Activity } from '../../types/activity';
import FieldError from './FieldError';
import { fieldErrorProps } from './fieldErrorProps';
import StarRating from '../ui/StarRating';
import {
  EXPENSE_CATEGORY_OPTIONS,
  STAY_TYPE_OPTIONS,
  TRANSPORT_TYPE_OPTIONS,
  friendlyZoneLabel,
} from './chronicleOptions';

export type ComposerItemType =
  | 'activity'
  | 'transportation'
  | 'lodging'
  | 'food'
  | 'expense'
  | 'journal'
  | 'custom';

interface TripItemComposerModalProps {
  isOpen: boolean;
  onClose: () => void;
  tripId: number;
  tripTimezone: string;
  /** Pre-selected calendar day (YYYY-MM-DD), if adding to a specific day. */
  dayKey: string | null;
  /**
   * What the title says the item is added to: the page's name for the day ("Day 5"), or "trip" when
   * it was opened for the whole trip. Matches the button that opened this.
   */
  dayLabel?: string;
  initialType?: ComposerItemType;
  initialTitle?: string;
  initialNotes?: string;
  initialCost?: number;
  initialCurrency?: string;
  initialTime?: string;
  initialTransportType?: TransportationType;
  /** Start with "No day yet" chosen (for the types that can wait with no day). */
  initialNoDay?: boolean;
  /** Currency for costs. Falls back to the signed-in user's base currency. */
  defaultCurrency?: string;
  /** Reports whether the open form holds edits that are not saved, so the page can guard leaving. */
  onDirtyChange?: (dirty: boolean) => void;
}

const FORM_ID = 'chronicle-composer-form';

/** The start time a new item opens with. A chained time only replaces it while it is untouched. */
const DEFAULT_START_TIME = '10:00';

/** The activity category a reservation is saved under (a default category every account starts with). */
const DINING_CATEGORY = 'Dining';

const ITEM_TYPES: Array<{ id: ComposerItemType; label: string; icon: IconName }> = [
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'transportation', label: 'Transport', icon: 'transportation' },
  { id: 'lodging', label: 'Stay', icon: 'lodging' },
  { id: 'food', label: 'Meal', icon: 'foodLog' },
  { id: 'expense', label: 'Expense', icon: 'wallet' },
  { id: 'journal', label: 'Journal', icon: 'journal' },
  { id: 'custom', label: 'Custom', icon: 'custom' },
];

/**
 * Types that can be saved with no day yet and scheduled later from the Triage tray. Only where the
 * database day is nullable and the create path keeps it empty: a stay's check-in and check-out are
 * required (the backend would default them to now), so a stay always needs a day. A journal entry
 * with no day is a whole-trip entry.
 */
const CAN_SKIP_DAY: ComposerItemType[] = [
  'activity',
  'transportation',
  'custom',
  'food',
  'expense',
  'journal',
];

const TITLE_PLACEHOLDERS: Record<ComposerItemType, string> = {
  activity: 'e.g. Fushimi Inari sunrise walk',
  transportation: 'e.g. Tokyo Station',
  lodging: 'e.g. Hotel The Mitsui Kyoto',
  food: 'e.g. Nishiki Market',
  expense: 'e.g. Shinkansen bento and tea',
  journal: 'e.g. Evening along Shirakawa Canal',
  custom: 'e.g. Tea ceremony',
};

/** What the notes box invites, for each type. */
const NOTES_PLACEHOLDERS: Record<ComposerItemType, string> = {
  activity: 'Tips, what to bring, or who is coming',
  transportation: 'Seat, platform, baggage, or how to get to the station',
  lodging: 'Check-in instructions, door codes, or the host contact',
  food: 'What stood out, who you were with, or what to order next time',
  expense: 'What it was for, or who paid',
  journal: 'Write about your day…',
  custom: 'Details, reminders, or what to bring',
};

/** Validation messages, shown under the field they belong to. */
interface ComposerErrors {
  title?: string;
  date?: string;
  endTime?: string;
  checkOut?: string;
  arrival?: string;
}

/** The id of the input each error belongs to, so focus can move to the first problem. */
const ERROR_FIELD_IDS: Record<keyof ComposerErrors, string> = {
  title: 'composer-title',
  date: 'composer-date',
  endTime: 'composer-end-time',
  checkOut: 'composer-checkout-date',
  arrival: 'composer-arrival-time',
};

/** "8:30 PM", or "7:30 PM to 9:30 PM" for a range. */
function rangeLabel(start: string, end: string | null): string {
  return end ? `${formatClockLabel(start)} to ${formatClockLabel(end)}` : formatClockLabel(start);
}

/** Calendar-day arithmetic on a YYYY-MM-DD string (no timezone involved). */
function addDays(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Unified "Add to day" modal for the Living Trip Chronicle.
 *
 * Keeps creation in-context (pre-filled with the active day and trip timezone)
 * and supports Save & add another without navigating away from the stream.
 */
export default function TripItemComposerModal({
  isOpen,
  onClose,
  tripId,
  tripTimezone,
  dayKey,
  dayLabel,
  initialType: requestedType = 'activity',
  initialTitle = '',
  initialNotes = '',
  initialCost: requestedCost,
  initialCurrency,
  initialTime,
  initialTransportType,
  initialNoDay = false,
  defaultCurrency,
  onDirtyChange,
}: TripItemComposerModalProps) {
  // A user who hides costs is never offered an expense or a cost, however the composer was opened.
  const showCosts = useShowBudget();
  const initialType = requestedType === 'expense' && !showCosts ? 'activity' : requestedType;
  const initialCost = showCosts ? requestedCost : undefined;
  const queryClient = useQueryClient();
  const resolveTz = useTimezoneResolver();
  const baseCurrency = useAuthStore((state) => state.user?.baseCurrency);
  // Hard-coded USD is a last resort: no caller default and no base currency on the account.
  const fallbackCurrency = defaultCurrency || baseCurrency || 'USD';
  const effectiveTz = resolveTz(tripTimezone);
  const todayKey = () => dayKeyInTimezone(new Date().toISOString(), effectiveTz) ?? '';

  const { isSubmitting, run } = useSubmitLock();
  const addAnother = useSaveAndAddAnother();
  // The time handed in by quick capture belongs to the first item of the run only.
  const [capturedTimeSpent, setCapturedTimeSpent] = useState(false);
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const invalidatePlaces = useInvalidatePlaces(tripId);
  const { data: places = [] } = usePlaces(tripId);
  const { createPlaceNamed } = useLinkedCreate(tripId);
  const titleRef = useRef<HTMLInputElement>(null);

  const [itemType, setItemType] = useState<ComposerItemType>(initialType);
  const { data: customTypes = [] } = useQuery({
    queryKey: ['customItemTypes'],
    queryFn: () => customItemService.getTypes(),
    enabled: isOpen && itemType === 'custom',
  });
  const [date, setDate] = useState<string>(() => dayKey ?? todayKey());
  const [time, setTime] = useState<string>(DEFAULT_START_TIME);
  const [checkOutDate, setCheckOutDate] = useState<string>(() => addDays(dayKey ?? todayKey(), 1));
  const [checkOutTime, setCheckOutTime] = useState<string>('11:00');
  const [title, setTitle] = useState(initialTitle);
  const [secondary, setSecondary] = useState(''); // Dish, destination, or address
  const [cost, setCost] = useState('');
  const [currency, setCurrency] = useState(fallbackCurrency);
  const [transportType, setTransportType] = useState<TransportationType>('flight');
  const [lodgingType, setLodgingType] = useState<LodgingType>('hotel');
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>('food');
  const [rating, setRating] = useState<number>(5);
  // Meal: the dining stop it belongs to, the "would order again" flag and its photos.
  const [activityId, setActivityId] = useState<number | null>(null);
  const [orderAgain, setOrderAgain] = useState(false);
  const mealPhotos = useMealPhotos();
  // Expense: who paid and the split, the receipt photo, and which fields a receipt scan filled in.
  const [splitForm, setSplitForm] = useState<SplitFormState>(emptySplitState);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [scanned, setScanned] = useState<ScannedField[]>([]);
  const [currencyDefaulted, setCurrencyDefaulted] = useState(false);
  const participantKeys = useParticipantKeys(tripId, isOpen && itemType === 'expense');
  const [notes, setNotes] = useState(initialNotes);
  // Save with no day: the item waits in the Triage tray until it is scheduled.
  const [noDay, setNoDay] = useState(false);
  // Custom items: their registry type, link, confirmation, end time and all-day flag.
  const [customTypeId, setCustomTypeId] = useState<number | null>(null);
  const [url, setUrl] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [endTime, setEndTime] = useState('');
  const [allDay, setAllDay] = useState(false);
  // Activity and stay: also create a place with the same name and link it (when none is picked).
  const [alsoCreatePlace, setAlsoCreatePlace] = useState(false);
  // The item's place (a transport's start) and, for transport, where it ends.
  const [placeId, setPlaceId] = useState<number | null>(null);
  const [endPlaceId, setEndPlaceId] = useState<number | null>(null);
  // "More details": the item's own time zone (empty follows the trip), category and booking reference.
  const [showMore, setShowMore] = useState(false);
  const [timezone, setTimezone] = useState('');
  const [category, setCategory] = useState('');
  const [reference, setReference] = useState('');
  // Transport only. An empty arrival day means the departure day; an empty arrival time means no
  // arrival is saved. An empty arrival zone follows the departure's.
  const [arrivalDate, setArrivalDate] = useState('');
  const [arrivalTime, setArrivalTime] = useState('');
  const [arrivalTimezone, setArrivalTimezone] = useState('');
  const [errors, setErrors] = useState<ComposerErrors>({});
  // Reading a time out of the title (see utils/quickAddParse). `timeTouched` is set once the user
  // edits the Time field themselves, after which the title never changes it. `dismissedPhrase` is the
  // title phrase the user turned the suggestion off for.
  const [timeTouched, setTimeTouched] = useState(false);
  const [dismissedPhrase, setDismissedPhrase] = useState<string | null>(null);
  // The phrase the user switched to its evening reading ("8:30" to 8:30 PM). Only holds while that phrase stays.
  const [eveningPhrase, setEveningPhrase] = useState<string | null>(null);
  const [endSuggestionOff, setEndSuggestionOff] = useState(false);
  // What the Time and End fields held before the title filled them, so removing the phrase puts them back.
  const titleApplied = useRef<{ prevTime: string; prevEnd: string; setEnd: boolean } | null>(null);
  // Bumped whenever the form is reset, so the "clean" baseline is taken from the reset values.
  const [baselineTick, setBaselineTick] = useState(0);

  // The zone the typed times are read in: the one picked under "More details", else the trip's.
  const zone = resolveTz(timezone || null, tripTimezone);

  // Booking deadlines ride along with the form for the three types that carry them.
  const deadlineType: DeadlineEntityType | null =
    itemType === 'activity' || itemType === 'transportation' || itemType === 'lodging' ? itemType : null;
  const deadlines = useBookingDeadlineDrafts({
    tripId,
    entityType: deadlineType ?? 'activity',
    entityId: null,
    active: isOpen && deadlineType !== null,
    entityTimezone: timezone || null,
    tripTimezone,
  });

  // The legs and stays already on the trip, which a new leg or stay follows.
  const { data: legs } = useQuery({
    queryKey: ['transportation', tripId],
    queryFn: () => transportationService.getTransportationByTrip(tripId),
    enabled: isOpen && itemType === 'transportation',
  });
  const { data: stays } = useQuery({
    queryKey: ['lodging', tripId],
    queryFn: () => lodgingService.getLodgingByTrip(tripId),
    enabled: isOpen && itemType === 'lodging',
  });

  // Which open and type the chain was last applied for, so one open never chains twice.
  const chainOpenId = useRef(0);
  const chainedFor = useRef<string | null>(null);
  // What the chain itself put in the form. A type switch clears these while they still read the
  // same, so the other type's prefill never leaks through the fields the types share.
  const chainedValues = useRef<{
    title?: string;
    placeId?: number;
    timezone?: string;
    time?: string;
    checkOutDate?: string;
    checkOutTime?: string;
  }>({});

  /**
   * Pre-fills a new leg or stay from the one before it, as the Transport and Stays tabs do. The
   * rule, because the dialog adds to a day the user picked:
   * - The item follows the latest leg that arrives (or stay that checks out) on or before that day,
   *   never one that comes later.
   * - A leg takes its from-place and time zone from that leg. A stay takes its time zone.
   * - The departure (or check-in) time moves to the chained time only when the chain lands on that
   *   same day and the time is still the default. If the connection falls on an earlier or later
   *   day, the day the user picked and its default time stay.
   * Nothing the user already typed or picked is replaced, and every value stays editable.
   */
  const applyChain = (
    type: ComposerItemType,
    now: { title: string; placeId: number | null; date: string; time: string; timezone: string }
  ) => {
    const chainKey = `${chainOpenId.current}:${type}`;
    if (type === 'transportation') {
      const known = queryClient.getQueryData<Transportation[]>(['transportation', tripId]);
      // Not loaded yet: the effect below tries again when it lands.
      if (!known) return;
      chainedFor.current = chainKey;
      chainedValues.current = {};
      const chained = chainedTransportDefaults(known, resolveTz, tripTimezone, { onOrBeforeDay: now.date });
      if (!chained) return;
      if (now.placeId == null && chained.fromLocationId != null) {
        setPlaceId(chained.fromLocationId);
        chainedValues.current.placeId = chained.fromLocationId;
        const name = places.find((p) => p.id === chained.fromLocationId)?.name ?? chained.fromLocationName;
        if (!now.title.trim() && name) {
          setTitle(name);
          chainedValues.current.title = name;
        }
      } else if (now.placeId == null && !now.title.trim() && chained.fromLocationName) {
        setTitle(chained.fromLocationName);
        chainedValues.current.title = chained.fromLocationName;
      }
      if (!now.timezone && chained.startTimezone) {
        setTimezone(chained.startTimezone);
        chainedValues.current.timezone = chained.startTimezone;
      }
      if (!initialTime && now.time === DEFAULT_START_TIME && dayOfLocal(chained.departureLocal) === now.date) {
        const chainedTime = chained.departureLocal.slice(11, 16);
        setTime(chainedTime);
        chainedValues.current.time = chainedTime;
      }
    } else if (type === 'lodging') {
      const known = queryClient.getQueryData<Lodging[]>(['lodging', tripId]);
      if (!known) return;
      chainedFor.current = chainKey;
      chainedValues.current = {};
      const chained = chainedStayDefaults(known, resolveTz, tripTimezone, { onOrBeforeDay: now.date });
      if (!chained) return;
      if (!now.timezone && chained.timezone) {
        setTimezone(chained.timezone);
        chainedValues.current.timezone = chained.timezone;
      }
      if (!initialTime && now.time === DEFAULT_START_TIME && dayOfLocal(chained.checkInLocal) === now.date) {
        const checkIn = chained.checkInLocal.slice(11, 16);
        const checkOutOn = dayOfLocal(chained.checkOutLocal);
        const checkOutAt = chained.checkOutLocal.slice(11, 16);
        setTime(checkIn);
        setCheckOutDate(checkOutOn);
        setCheckOutTime(checkOutAt);
        chainedValues.current.time = checkIn;
        chainedValues.current.checkOutDate = checkOutOn;
        chainedValues.current.checkOutTime = checkOutAt;
      }
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    // A meal is a log of food eaten and has no time, so a captured "dinner 8:30" with no price is a
    // booking: open it as a dining activity, as "Save as a reservation" would, and keep the time.
    const isBooking = isTimedMealPlan({ type: initialType, time: initialTime, cost: initialCost });
    const openType = isBooking ? 'activity' : initialType;
    setItemType(openType);
    if (dayKey) {
      setDate(dayKey);
      setCheckOutDate(addDays(dayKey, 1));
    }
    setTitle(initialTitle);
    setNotes(initialNotes);
    setCurrency(initialCurrency || fallbackCurrency);
    // Every fresh open starts clean; nothing from a previous save carries over.
    setSecondary('');
    setCost(initialCost !== undefined ? String(initialCost) : '');
    setTime(initialTime || DEFAULT_START_TIME);
    setCapturedTimeSpent(false);
    setCheckOutTime('11:00');
    setTransportType(initialTransportType || 'flight');
    setLodgingType('hotel');
    setExpenseCategory('food');
    setRating(5);
    setActivityId(null);
    setOrderAgain(false);
    mealPhotos.reset();
    setSplitForm(emptySplitState());
    setReceiptFile(null);
    setScanned([]);
    setCurrencyDefaulted(false);
    setPlaceId(null);
    setEndPlaceId(null);
    setNoDay(initialNoDay && CAN_SKIP_DAY.includes(openType));
    setCustomTypeId(null);
    setUrl('');
    setConfirmation('');
    setEndTime('');
    setAllDay(false);
    setAlsoCreatePlace(false);
    setShowMore(false);
    setTimezone('');
    setCategory(isBooking ? DINING_CATEGORY : '');
    setReference('');
    setArrivalDate('');
    setArrivalTime('');
    setArrivalTimezone('');
    setErrors({});
    setTimeTouched(false);
    setDismissedPhrase(null);
    setEveningPhrase(null);
    setEndSuggestionOff(false);
    titleApplied.current = null;
    chainOpenId.current += 1;
    applyChain(openType, {
      title: initialTitle,
      placeId: null,
      date: dayKey ?? todayKey(),
      time: DEFAULT_START_TIME,
      timezone: '',
    });
    setBaselineTick((tick) => tick + 1);
    // Reset only when the dialog opens or its starting values change; `applyChain` reads what it needs fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialType, initialTitle, initialNotes, initialCost, initialCurrency, initialTime, initialTransportType, initialNoDay, dayKey, fallbackCurrency]);

  // The trip's legs and stays can arrive after the dialog opens. Chain then, if nothing was typed.
  const chainReady = itemType === 'transportation' ? legs !== undefined : itemType === 'lodging' ? stays !== undefined : false;
  useEffect(() => {
    if (!isOpen || !chainReady || chainedFor.current === `${chainOpenId.current}:${itemType}`) return;
    const wasClean = !unsavedRef.current;
    applyChain(itemType, { title, placeId, date, time, timezone });
    if (wasClean) setBaselineTick((tick) => tick + 1);
    // Runs when the data lands or the type changes; the current values are read once, on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, chainReady, itemType]);

  // Everything the user can type or pick. The item type is left out: switching it alone is not work to lose.
  const values = {
    date,
    time,
    checkOutDate,
    checkOutTime,
    title,
    secondary,
    cost,
    currency,
    transportType,
    lodgingType,
    expenseCategory,
    rating,
    activityId,
    orderAgain,
    mealPhotos: [...mealPhotos.newFiles.map((f) => `${f.name}:${f.size}`), ...mealPhotos.immichAssets.map((a) => a.id)],
    split: splitForm,
    receipt: receiptFile ? `${receiptFile.name}:${receiptFile.size}` : '',
    notes,
    noDay,
    customTypeId,
    url,
    confirmation,
    endTime,
    allDay,
    placeId,
    endPlaceId,
    timezone,
    category,
    reference,
    arrivalDate,
    arrivalTime,
    arrivalTimezone,
    alsoCreatePlace,
    deadlinesChanged: deadlines.dirty,
  };
  const unsaved = useUnsavedChangesWarning(values, isOpen);
  const { captureInitialValues } = unsaved;
  // A reset (an open, or "Save & add another") that is not yet taken as the clean baseline would
  // read as edits for one render, so it counts as clean until the baseline catches up.
  const baselineTickSeen = useRef(-1);
  const dirty = unsaved.isDirty && baselineTickSeen.current === baselineTick;
  const unsavedRef = useRef(dirty);
  unsavedRef.current = dirty;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  // Closing the form leaves nothing unsaved behind.
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  useEffect(() => {
    if (!isOpen) return;
    captureInitialValues(valuesRef.current);
    baselineTickSeen.current = baselineTick;
  }, [isOpen, baselineTick, captureInitialValues]);

  /** Close, asking first when the form holds something that has not been saved. */
  const requestClose = async () => {
    if (isSubmitting) return;
    if (unsaved.isDirty) {
      const discard = await confirm({
        title: 'Discard unsaved changes?',
        message: 'Your edits to this form will be lost.',
        confirmLabel: 'Discard changes',
        cancelLabel: 'Keep editing',
        variant: 'warning',
      });
      if (!discard) return;
    }
    onClose();
  };

  // "No day yet" only applies to the types that can wait unscheduled.
  const skipDay = noDay && CAN_SKIP_DAY.includes(itemType);

  // A time typed into the title ("Dinner at 8pm") fills the Time field, until the user edits that
  // field themselves. The phrase is taken out of the saved title, never out of the title box.
  const timedType =
    itemType === 'activity' || itemType === 'transportation' || itemType === 'lodging' || itemType === 'custom';
  const endable = itemType === 'activity' || itemType === 'custom';
  const parsedTitle = useMemo(() => parseQuickTime(title), [title]);
  const quickRead =
    parsedTitle &&
    timedType &&
    !skipDay &&
    !(endable && allDay) &&
    !timeTouched &&
    // A time handed in (quick capture) was read already: the title reader must not change it again.
    // That holds for the first item only; after "Save and add another" the next title is read afresh.
    !(initialTime && !capturedTimeSpent) &&
    dismissedPhrase !== parsedTitle.phrase
      ? parsedTitle
      : null;
  // The evening switch applies to the phrase it was made for, and clears when the phrase changes.
  const eveningOn = Boolean(quickRead?.alternate) && eveningPhrase === quickRead?.phrase;
  const quick =
    quickRead && quickRead.alternate && eveningOn
      ? { ...quickRead, start: quickRead.alternate.start, end: quickRead.alternate.end }
      : quickRead;
  useEffect(() => {
    if (eveningPhrase !== null && parsedTitle?.phrase !== eveningPhrase) setEveningPhrase(null);
  }, [eveningPhrase, parsedTitle?.phrase]);
  const quickStart = quick?.start;
  const quickEnd = endable ? (quick?.end ?? null) : null;
  const cleanTitle = (quick ? quick.title : title).trim();

  useEffect(() => {
    const applied = titleApplied.current;
    if (quickStart) {
      const state = applied ?? { prevTime: time, prevEnd: endTime, setEnd: false };
      titleApplied.current = state;
      setTime(quickStart);
      if (quickEnd) {
        setEndTime(quickEnd);
        state.setEnd = true;
      } else if (state.setEnd) {
        setEndTime(state.prevEnd);
        state.setEnd = false;
      }
    } else if (applied) {
      // The phrase left the title (or was undone): put the fields back as they were.
      setTime(applied.prevTime);
      if (applied.setEnd) setEndTime(applied.prevEnd);
      titleApplied.current = null;
    }
    // Reads the current field values only when first applying; it runs when the parsed time changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickStart, quickEnd]);

  // A meal with a time in its title (or on a day still to come) is really a booking: offer the switch.
  // Without a time in the title, only a meal on a later day reads as one to book: a meal logged
  // today is usually one already eaten.
  const mealTime = itemType === 'food' && !skipDay ? parsedTitle : null;
  const offerReservation =
    itemType === 'food' &&
    !skipDay &&
    Boolean(title.trim() || placeId != null) &&
    (Boolean(mealTime) || (Boolean(date) && date > todayKey()));

  // A suggested end time. It is only a suggestion until accepted, since other features read a saved end as fact.
  const placeMinutes = placeId != null ? (places.find((p) => p.id === placeId)?.visitDurationMinutes ?? null) : null;
  const endSuggestion =
    endable && !skipDay && !allDay && time && !endTime && !endSuggestionOff
      ? suggestEnd(time, { placeMinutes, category: itemType === 'activity' ? category : '' })
      : null;

  /** Meals are a log of food eaten, so a booking becomes a dining activity, carrying over what was typed. */
  const saveAsReservation = () => {
    const keepPlace = placeId;
    const fromTitle = mealTime;
    changeType('activity');
    setPlaceId(keepPlace);
    setCategory(DINING_CATEGORY);
    if (fromTitle) {
      setTitle(fromTitle.title);
      setTime(fromTitle.start);
      setEndTime(fromTitle.end ?? '');
      setTimeTouched(true);
    } else {
      // The meal had no time; the booking needs one.
      window.setTimeout(() => document.getElementById('composer-time')?.focus(), 0);
    }
  };

  // Switching type keeps what every type shares (title, notes, day, time, currency) and clears the
  // fields that only meant something for the previous type.
  const changeType = (next: ComposerItemType) => {
    if (next === itemType) return;
    chainedFor.current = null;
    // Take back what the old type's chain filled in, if the user has not changed it. The new type's
    // chain then runs on the clean values (the effect below, once its legs or stays are in).
    const chainedNow = chainedValues.current;
    if (chainedNow.title !== undefined && title === chainedNow.title) setTitle('');
    if (chainedNow.timezone !== undefined && timezone === chainedNow.timezone) setTimezone('');
    if (chainedNow.time !== undefined && time === chainedNow.time) setTime(DEFAULT_START_TIME);
    if (chainedNow.checkOutDate !== undefined && checkOutDate === chainedNow.checkOutDate) {
      setCheckOutDate(addDays(date, 1));
    }
    if (chainedNow.checkOutTime !== undefined && checkOutTime === chainedNow.checkOutTime) setCheckOutTime('11:00');
    chainedValues.current = {};
    setItemType(next);
    setActivityId(null);
    setOrderAgain(false);
    mealPhotos.reset();
    setSplitForm(emptySplitState());
    setReceiptFile(null);
    setScanned([]);
    setCurrencyDefaulted(false);
    setSecondary('');
    setCost('');
    setPlaceId(null);
    setEndPlaceId(null);
    // "No day yet" stays for a type that can also wait with no day; a stay needs one.
    if (!CAN_SKIP_DAY.includes(next)) setNoDay(false);
    setCustomTypeId(null);
    setUrl('');
    setConfirmation('');
    setEndTime('');
    setAllDay(false);
    setAlsoCreatePlace(false);
    setCategory('');
    setReference('');
    setArrivalDate('');
    setArrivalTime('');
    setArrivalTimezone('');
    setErrors({});
  };

  const clearError = (key: keyof ComposerErrors) =>
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));

  const handleDateChange = (next: string) => {
    setDate(next);
    clearError('date');
    if (next && checkOutDate <= next) setCheckOutDate(addDays(next, 1));
  };

  const resetFields = () => {
    setActivityId(null);
    setOrderAgain(false);
    mealPhotos.reset();
    setSplitForm(emptySplitState());
    setReceiptFile(null);
    setScanned([]);
    setCurrencyDefaulted(false);
    setTitle('');
    setSecondary('');
    setCost('');
    setNotes('');
    setPlaceId(null);
    setEndPlaceId(null);
    setUrl('');
    setConfirmation('');
    setEndTime('');
    setCategory('');
    setReference('');
    setArrivalDate('');
    setArrivalTime('');
    setAlsoCreatePlace(false);
    setErrors({});
    // The time stays for the next item, as it always has; the title that gave it is gone.
    titleApplied.current = null;
    setTimeTouched(false);
    setDismissedPhrase(null);
    setEveningPhrase(null);
    setEndSuggestionOff(false);
    // The next leg or stay follows the one just saved.
    chainOpenId.current += 1;
    applyChain(itemType, { title: '', placeId: null, date, time, timezone });
    setBaselineTick((tick) => tick + 1);
  };

  // Picking a dining stop fills in the restaurant and place, but never over what was typed or picked.
  const pickDiningStop = (activity: Activity | null) => {
    setActivityId(activity?.id ?? null);
    if (!activity) return;
    if (!title.trim()) setTitle(activity.name);
    if (placeId == null && activity.locationId != null) setPlaceId(activity.locationId);
  };

  // A scanned receipt fills in what it could read. Nothing is saved until the user submits.
  const handleReceiptScanned = (result: ReceiptScanResult, file: File) => {
    const prefill = receiptToExpenseForm(result, { category: expenseCategory, currency });
    if (prefill.scanned.includes('description')) setTitle(prefill.description);
    if (prefill.scanned.includes('category')) setExpenseCategory(prefill.category);
    if (prefill.scanned.includes('amount')) setCost(prefill.amount);
    setCurrency(prefill.currency);
    if (prefill.scanned.includes('date')) {
      setDate(prefill.date);
      setNoDay(false);
      clearError('date');
    }
    clearError('title');
    setScanned(prefill.scanned);
    setCurrencyDefaulted(prefill.currencyDefaulted);
    // The photo is kept in memory and uploaded once the expense is saved.
    setReceiptFile(file);
  };
  const isScanned = (field: ScannedField) => itemType === 'expense' && scanned.includes(field);

  // A place picked for a stop, meal or stay names it when the title is still blank.
  const handlePlaceChange = (nextId: number | null) => {
    setPlaceId(nextId);
    const place = nextId != null ? places.find((p) => p.id === nextId) : undefined;
    if (place && !title.trim() && itemType !== 'journal') setTitle(place.name);
  };

  /** Shows the problems next to their fields and moves focus to the first one. */
  const failWith = (found: ComposerErrors) => {
    setErrors(found);
    const first = (Object.keys(found) as Array<keyof ComposerErrors>).find((key) => found[key]);
    if (!first) return;
    if (first === 'endTime') setShowMore(true);
    window.setTimeout(() => document.getElementById(ERROR_FIELD_IDS[first])?.focus(), 0);
  };

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    addAnother.beginSubmit();

    const found: ComposerErrors = {};
    if (!cleanTitle) found.title = 'Add a title to save this.';
    if (!skipDay && !date) found.date = 'Pick a day to save this.';

    // Times are read in the item's zone; they can only be compared once there is a day.
    const hasDay = !skipDay && Boolean(date);
    // An activity or custom item is all day when the box is ticked or it has no time. Saved as the
    // full form does: the start at 00:00 of its day, and no end time.
    const supportsEnd = itemType === 'activity' || itemType === 'custom';
    const dayAllDay = supportsEnd && (allDay || !time);
    const isoStart = hasDay
      ? convertDateTimeLocalToISO(`${date}T${dayAllDay ? '00:00' : time || '09:00'}`, zone)
      : '';
    const startIso =
      hasDay && supportsEnd && !dayAllDay
        ? convertDateTimeLocalToISO(`${date}T${time}`, zone)
        : undefined;
    const endIso =
      startIso && endTime ? convertDateTimeLocalToISO(`${date}T${endTime}`, zone) : undefined;
    if (startIso && endIso && endIso <= startIso) {
      found.endTime = 'The end time has to be after the start.';
    }
    const isoCheckOut =
      hasDay && itemType === 'lodging'
        ? convertDateTimeLocalToISO(`${checkOutDate}T${checkOutTime || '11:00'}`, zone)
        : '';
    if (hasDay && itemType === 'lodging' && (!checkOutDate || isoCheckOut <= isoStart)) {
      found.checkOut = 'Check-out has to be after check-in.';
    }
    // Transport: the arrival is read in its own zone (the departure's when none is picked).
    const arrivalZone = arrivalTimezone ? resolveTz(arrivalTimezone, tripTimezone) : zone;
    const isoArrival =
      hasDay && itemType === 'transportation' && arrivalTime
        ? convertDateTimeLocalToISO(`${arrivalDate || date}T${arrivalTime}`, arrivalZone)
        : undefined;
    if (isoArrival && isoArrival < isoStart) {
      found.arrival = "The arrival can't be before the departure.";
    }
    if (Object.keys(found).length > 0) {
      failWith(found);
      return;
    }
    // A deadline typed but not yet added is added now, or stops the save with a note on its row.
    if (deadlineType && !deadlines.flushEditor()) return;
    // Built before saving so a bad split is refused without creating a half-saved expense.
    const splitResult =
      itemType === 'expense' ? buildSplitInput(splitForm, participantKeys, cost.trim() ? Number(cost) : 0, false) : null;
    if (splitResult && !splitResult.ok) {
      toast.error(splitResult.error);
      return;
    }
    const splitInput = splitResult && splitResult.ok ? splitResult.input : null;
    setErrors({});

    return run(async () => {
      try {
        // A place picked from the list wins over creating a new one.
        let locationId = placeId;
        if (alsoCreatePlace && !locationId && (itemType === 'activity' || itemType === 'lodging')) {
          const place = await createPlaceNamed(cleanTitle);
          if (place) {
            locationId = place.id;
            // Pick it in the form too, so a retry after a failed save links this place
            // instead of creating a second one.
            setPlaceId(place.id);
            setAlsoCreatePlace(false);
          }
        }
        const numericCost = cost.trim() ? Number(cost) : undefined;
        const costCurrency = numericCost != null ? currency : undefined;

        if (itemType === 'activity') {
          const created = await activityService.createActivity({
            tripId,
            name: cleanTitle,
            ...(skipDay
              ? {}
              : {
                  startTime: isoStart,
                  endTime: endIso,
                  timezone: zone,
                  allDay: dayAllDay,
                }),
            locationId,
            category: category || undefined,
            bookingReference: reference.trim() || undefined,
            cost: numericCost,
            currency: costCurrency,
            notes: notes.trim() || undefined,
          });
          await deadlines.apply(created.id, created.timezone ?? zone);
          await queryClient.invalidateQueries({ queryKey: ['activities', tripId] });
        } else if (itemType === 'transportation') {
          const created = await transportationService.createTransportation({
            tripId,
            type: transportType,
            fromLocationName: cleanTitle,
            toLocationName: secondary.trim() || undefined,
            fromLocationId: placeId,
            toLocationId: endPlaceId,
            ...(skipDay ? {} : { departureTime: isoStart, startTimezone: zone }),
            ...(isoArrival ? { arrivalTime: isoArrival, endTimezone: arrivalZone } : {}),
            confirmationNumber: reference.trim() || undefined,
            cost: numericCost,
            currency: costCurrency,
            notes: notes.trim() || undefined,
          });
          await deadlines.apply(created.id, created.startTimezone ?? zone);
          await queryClient.invalidateQueries({ queryKey: ['transportation', tripId] });
        } else if (itemType === 'lodging') {
          const created = await lodgingService.createLodging({
            tripId,
            type: lodgingType,
            name: cleanTitle,
            address: secondary.trim() || undefined,
            locationId,
            checkInDate: isoStart,
            checkOutDate: isoCheckOut,
            timezone: zone,
            confirmationNumber: reference.trim() || undefined,
            cost: numericCost,
            currency: costCurrency,
            notes: notes.trim() || undefined,
          });
          await deadlines.apply(created.id, created.timezone ?? zone);
          await queryClient.invalidateQueries({ queryKey: ['lodging', tripId] });
        } else if (itemType === 'custom') {
          await customItemService.createCustomItem({
            tripId,
            typeId: customTypeId,
            name: cleanTitle,
            ...(skipDay
              ? {}
              : { startTime: isoStart, endTime: endIso, allDay: dayAllDay, timezone: zone }),
            locationId: placeId,
            cost: numericCost,
            currency: costCurrency,
            url: url.trim() || undefined,
            confirmationNumber: confirmation.trim() || undefined,
            notes: notes.trim() || undefined,
          });
          await queryClient.invalidateQueries({ queryKey: ['customItems', tripId] });
        } else if (itemType === 'food') {
          // The meal belongs to the selected day (a calendar date, not an instant).
          const meal = await foodLogService.createEntry(tripId, {
            restaurantName: cleanTitle,
            dish: secondary.trim() || cleanTitle,
            rating,
            orderAgain,
            ...(skipDay ? {} : { date }),
            activityId,
            locationId: placeId,
            notes: notes.trim() || undefined,
          });
          // The meal is saved by now; a photo that fails is reported and does not undo it.
          if (mealPhotos.dirty) {
            const failures = await mealPhotos.sync(tripId, meal.id);
            if (failures > 0) toast.error(mealPhotoFailureMessage(failures));
          }
          await queryClient.invalidateQueries({ queryKey: ['food-log'] });
        } else if (itemType === 'expense') {
          const created = await expenseService.createExpense(tripId, {
            description: cleanTitle,
            category: expenseCategory,
            amount: numericCost ?? 0,
            currency,
            ...(skipDay ? {} : { date }),
            notes: notes.trim() || undefined,
          });
          // Each follow-up runs on its own: one failing never skips the other or loses the expense.
          if (splitInput) {
            try {
              await expenseService.setExpenseSplit(tripId, created.id, splitInput);
            } catch {
              toast.error("The expense was saved, but the split couldn't be saved. Edit the expense and try again.");
            }
          }
          if (receiptFile) {
            try {
              await expenseService.uploadReceipt(tripId, created.id, receiptFile);
            } catch {
              toast.error("The expense was saved, but the receipt photo wasn't attached. Edit the expense and try again.");
            }
          }
          await queryClient.invalidateQueries({ queryKey: ['expenses', tripId] });
        } else if (itemType === 'journal') {
          await journalEntryService.createJournalEntry({
            tripId,
            title: cleanTitle,
            content: notes.trim() || cleanTitle,
            entryDate: skipDay ? null : date,
            entryType: 'daily',
            locationId: placeId,
          });
          await queryClient.invalidateQueries({ queryKey: ['journal', tripId] });
        }

        if (itemType !== 'expense') invalidatePlaces();
        // Every new item refreshes everything that reads it: the Chronicle, opening-hours checks,
        // validation, the Budget view and totals. Meals and expenses also feed settle-up.
        await invalidateTripItems(queryClient, tripId);
        if (itemType === 'food' || itemType === 'expense') {
          await queryClient.invalidateQueries({ queryKey: ['settle-up', tripId] });
        }

        if (numericCost != null || itemType === 'expense') {
          await queryClient.invalidateQueries({ queryKey: ['budget-summary', tripId] });
        }

        toast.success(
          skipDay
            ? itemType === 'journal'
              ? 'Saved for the whole trip. Find it in the Triage tray.'
              : 'Saved with no day yet. Find it in the Triage tray.'
            : itemType === 'food'
              ? `Meal logged on ${formatDateOnly(date) || date}`
              : `Added to ${formatDateOnly(date) || date}`
        );
        if (addAnother.keepOpen()) {
          setCapturedTimeSpent(true);
          resetFields();
          titleRef.current?.focus();
        } else {
          unsaved.markSaved();
          onClose();
        }
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't save this. Try again."));
      }
    });
  };

  const titleLabel =
    itemType === 'transportation'
      ? 'From (origin, station or airport)'
      : itemType === 'food'
        ? 'Restaurant or cafe'
        : itemType === 'expense'
          ? 'Expense description'
          : itemType === 'lodging'
            ? 'Property name'
            : 'Title';

  const secondaryLabel =
    itemType === 'transportation'
      ? 'To (destination)'
      : itemType === 'food'
        ? 'Dish ordered'
        : itemType === 'lodging'
          ? 'Address (optional)'
          : null;

  const modalTitle =
    itemType === 'food'
      ? 'Log a meal'
      : dayKey && !skipDay
        ? `Add to ${dayLabel || formatDateOnly(dayKey)}`
        : 'Add to trip';

  const labelClass = 'label mb-1';
  const titleError = fieldErrorProps('composer-title-error', errors.title);
  const dateError = fieldErrorProps('composer-date-error', errors.date);
  const endTimeError = fieldErrorProps('composer-end-time-error', errors.endTime);
  const checkOutError = fieldErrorProps('composer-checkout-error', errors.checkOut);
  const arrivalError = fieldErrorProps('composer-arrival-error', errors.arrival);

  const supportsAllDay = itemType === 'activity' || itemType === 'custom';
  const isTimed =
    itemType === 'activity' ||
    itemType === 'transportation' ||
    itemType === 'lodging' ||
    itemType === 'custom';
  // What "More details" holds for each type; the section is left out when there is nothing in it.
  const hasZone = isTimed && !skipDay;
  const hasActivityEnd = itemType === 'activity' && !skipDay && Boolean(time) && !allDay;
  const hasActivityExtras = itemType === 'activity';
  const hasReference = itemType === 'activity' || itemType === 'transportation' || itemType === 'lodging';
  // The confirmation number sits in the main form for bookings (a dining activity, a leg, a stay),
  // where it is the thing people reach for; any other activity keeps it under "More details".
  const referenceUp =
    hasReference && (itemType !== 'activity' || category.trim().toLowerCase() === DINING_CATEGORY.toLowerCase());
  const showMoreDetails = hasZone || hasActivityEnd || hasActivityExtras || (hasReference && !referenceUp);

  const endTimeField = (
    <div>
      <label htmlFor="composer-end-time" className={labelClass}>
        End time
      </label>
      <input
        id="composer-end-time"
        type="time"
        value={endTime}
        disabled={supportsAllDay && allDay}
        onChange={(e) => {
          if (titleApplied.current) titleApplied.current.setEnd = false;
          setEndTime(e.target.value);
          clearError('endTime');
        }}
        className={`input w-full tabular-nums ${endTimeError.errorClass}`}
        aria-invalid={endTimeError['aria-invalid']}
        aria-describedby={endTimeError['aria-describedby']}
      />
      <FieldError id="composer-end-time-error" message={errors.endTime} />
    </div>
  );

  const referenceField = (
    <div>
      {/* An activity's booking reference is its own field; the label is the same for every type. */}
      <label htmlFor="composer-reference" className={labelClass}>
        Confirmation number
      </label>
      <input
        id="composer-reference"
        type="text"
        value={reference}
        onChange={(e) => setReference(e.target.value)}
        className="input w-full"
      />
    </div>
  );

  return (
    <>
      <FormModal
        isOpen={isOpen}
        onClose={requestClose}
        title={modalTitle}
        icon="add"
        maxWidth="lg"
        formId={FORM_ID}
        footer={
          <FormModalFooter
            onCancel={requestClose}
            formId={FORM_ID}
            isSubmitting={isSubmitting}
            submitLabel="Save"
            onSaveAndAddAnother={() => addAnother.submit(document.getElementById(FORM_ID))}
          />
        }
      >
        <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Type switcher grid (clean on both mobile and desktop) */}
          <div
            role="group"
            aria-label="Item type"
            className={`grid grid-cols-4 ${showCosts ? 'sm:grid-cols-7' : 'sm:grid-cols-6'} gap-1.5`}
          >
            {ITEM_TYPES.filter((t) => showCosts || t.id !== 'expense').map((t) => {
              const active = t.id === itemType;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => changeType(t.id)}
                  aria-pressed={active}
                  className={`focus-ring flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-primary-500/50 bg-primary-50 text-primary-700 dark:border-gold/40 dark:bg-gold/15 dark:text-gold'
                      : 'border-gray-200 bg-cream text-slate hover:border-primary-300 dark:border-dusk-700 dark:bg-navy-900 dark:text-dusk-300 dark:hover:border-dusk-500'
                  }`}
                >
                  <Icon name={t.icon} size={16} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {itemType === 'expense' && (
            <div className="flex flex-wrap items-center gap-2">
              <ReceiptScanButton tripId={tripId} disabled={isSubmitting} onScanned={handleReceiptScanned} />
              <span className="text-sm text-slate dark:text-dusk-400">Fill this in from a photo of the receipt.</span>
            </div>
          )}
          {itemType === 'expense' && scanned.length > 0 && (
            <p
              role="status"
              className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-charcoal dark:text-warm-gray"
            >
              Filled in from your receipt. It was read automatically and can be wrong, so check it before saving.
              {currencyDefaulted && ' The receipt showed no currency, so check the currency too.'}
            </p>
          )}

          {itemType === 'food' && (
            <MealActivityField
              id="composer-dining-stop"
              tripId={tripId}
              value={activityId}
              onChange={pickDiningStop}
              labelClassName={labelClass}
            />
          )}

          {/* Title */}
          <div>
            <label htmlFor="composer-title" className={`${labelClass} label-required`}>
              {titleLabel}
              {isScanned('description') && <ScanBadge />}
            </label>
            <input
              id="composer-title"
              ref={titleRef}
              type="text"
              aria-required="true"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                clearError('title');
              }}
              placeholder={TITLE_PLACEHOLDERS[itemType]}
              className={`input w-full ${titleError.errorClass}`}
              aria-invalid={titleError['aria-invalid']}
              aria-describedby={titleError['aria-describedby']}
            />
            <FieldError id="composer-title-error" message={errors.title} />
          </div>

          {offerReservation && (
            <Notice tone="info">
              <p>
                {mealTime
                  ? 'A meal is a log of what you ate. This looks like a booking.'
                  : 'A meal is a log of what you ate. Booking a table for later?'}
              </p>
              <button type="button" className="btn-link-sm mt-1 min-h-[44px] sm:min-h-0" onClick={saveAsReservation}>
                Save as a reservation
              </button>
            </Notice>
          )}

          {/* Optional secondary field */}
          {secondaryLabel && (
            <div>
              <label htmlFor="composer-secondary" className={labelClass}>
                {secondaryLabel}
              </label>
              <input
                id="composer-secondary"
                type="text"
                value={secondary}
                onChange={(e) => setSecondary(e.target.value)}
                className="input w-full"
              />
            </div>
          )}

          {/* Place: the one place this item is at (not for an expense) */}
          {itemType === 'transportation' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="composer-place" className={labelClass}>
                  From place (optional)
                </label>
                <PlacePicker id="composer-place" tripId={tripId} value={placeId} onChange={handlePlaceChange} />
              </div>
              <div>
                <label htmlFor="composer-end-place" className={labelClass}>
                  To place (optional)
                </label>
                <PlacePicker
                  id="composer-end-place"
                  tripId={tripId}
                  value={endPlaceId}
                  onChange={(next) => setEndPlaceId(next)}
                />
              </div>
            </div>
          ) : itemType !== 'expense' ? (
            <div>
              <label htmlFor="composer-place" className={labelClass}>
                Place (optional)
              </label>
              <PlacePicker id="composer-place" tripId={tripId} value={placeId} onChange={handlePlaceChange} />
              {(itemType === 'activity' || itemType === 'lodging') && !placeId && (
                <div className="mt-2">
                  <AlsoCreatePlaceOption
                    id="composer-also-create-place"
                    name={cleanTitle}
                    checked={alsoCreatePlace}
                    onChange={setAlsoCreatePlace}
                    disabled={isSubmitting}
                  />
                </div>
              )}
            </div>
          ) : null}

          {CAN_SKIP_DAY.includes(itemType) && (
            <label className="flex items-center gap-2 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={noDay}
                onChange={(e) => setNoDay(e.target.checked)}
                className="focus-ring rounded accent-primary-600 dark:accent-gold"
              />
              <span className="font-semibold text-slate dark:text-dusk-300">
                {itemType === 'journal'
                  ? 'Whole trip, no specific day. Find it in the Triage tray later.'
                  : 'No day yet. Schedule it later from the Triage tray.'}
              </span>
            </label>
          )}

          {/* Date + time / rating / category row. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!skipDay && (
              <div>
                <label htmlFor="composer-date" className={labelClass}>
                  {itemType === 'lodging' ? 'Check-in day' : itemType === 'transportation' ? 'Departure day' : 'Day'}
                </label>
                <input
                  id="composer-date"
                  type="date"
                  value={date}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className={`input w-full ${dateError.errorClass}`}
                  aria-invalid={dateError['aria-invalid']}
                  aria-describedby={dateError['aria-describedby']}
                />
                <FieldError id="composer-date-error" message={errors.date} />
              </div>
            )}

            {isTimed ? (
              skipDay ? null : (
                <div>
                  <label htmlFor="composer-time" className={labelClass}>
                    {itemType === 'lodging' ? 'Check-in time' : itemType === 'transportation' ? 'Departure time' : 'Time'}
                  </label>
                  <input
                    id="composer-time"
                    type="time"
                    value={time}
                    disabled={supportsAllDay && allDay}
                    onChange={(e) => {
                      // From here the time is the user's: the title no longer changes it.
                      titleApplied.current = null;
                      setTimeTouched(true);
                      setTime(e.target.value);
                    }}
                    aria-describedby="composer-zone-hint"
                    className="input w-full tabular-nums"
                  />
                </div>
              )
            ) : itemType === 'food' ? (
              <div>
                <span className={labelClass}>Rating</span>
                <StarRating value={rating} onChange={setRating} label="Rating" />
              </div>
            ) : itemType === 'expense' ? (
              <div>
                <label htmlFor="composer-category" className={labelClass}>
                  Category
                  {isScanned('category') && <ScanBadge />}
                </label>
                <select
                  id="composer-category"
                  value={expenseCategory}
                  onChange={(e) => {
                    const next = e.target.value;
                    const match = EXPENSE_CATEGORIES.find((c) => c === next);
                    if (match) setExpenseCategory(match);
                  }}
                  className="input w-full"
                >
                  {EXPENSE_CATEGORY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          {isTimed && !skipDay && (
            <p id="composer-zone-hint" className="text-sm text-slate dark:text-dusk-400 -mt-2">
              Times are in {friendlyZoneLabel(zone)}.
            </p>
          )}

          {quick && (
            <div
              role="status"
              className="-mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-gray-200 bg-cream px-3 py-2 text-sm text-charcoal dark:border-dusk-700 dark:bg-navy-900 dark:text-warm-gray"
            >
              <Icon name="schedule" size={16} className="flex-shrink-0 text-primary-600 dark:text-gold" />
              <span className="min-w-0">
                <span className="font-semibold tabular-nums">{rangeLabel(quick.start, quickEnd)}</span>{' '}
                from your title, set as the time.
              </span>
              {quickRead?.alternate && (
                <button
                  type="button"
                  className="btn-link-sm min-h-[44px] sm:min-h-0"
                  onClick={() => setEveningPhrase(eveningOn ? null : quickRead.phrase)}
                >
                  Make it{' '}
                  {rangeLabel(
                    eveningOn ? quickRead.start : quickRead.alternate.start,
                    endable ? (eveningOn ? quickRead.end : quickRead.alternate.end) : null
                  )}
                </button>
              )}
              <button
                type="button"
                className="btn-link-sm min-h-[44px] sm:min-h-0"
                onClick={() => setDismissedPhrase(quick.phrase)}
              >
                Undo
              </button>
            </div>
          )}
          {endSuggestion && (
            <div
              role="status"
              className="-mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-sm text-slate dark:border-dusk-600 dark:text-dusk-300"
            >
              <span className="min-w-0">
                Suggested end: <span className="font-semibold tabular-nums">{formatClockLabel(endSuggestion.end)}</span>{' '}
                ({formatMinutes(endSuggestion.minutes)}
                {endSuggestion.source === 'place' ? ', from the place' : ''}). Not saved unless you add it.
              </span>
              <button
                type="button"
                className="btn-link-sm min-h-[44px] sm:min-h-0"
                onClick={() => setEndTime(endSuggestion.end)}
              >
                Add end time
              </button>
              <button
                type="button"
                className="btn-link-sm min-h-[44px] sm:min-h-0"
                onClick={() => setEndSuggestionOff(true)}
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Transport arrival: optional, read in the arrival zone */}
          {itemType === 'transportation' && !skipDay && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="composer-arrival-date" className={labelClass}>
                  Arrival day
                </label>
                <input
                  id="composer-arrival-date"
                  type="date"
                  min={date || undefined}
                  value={arrivalDate || date}
                  onChange={(e) => {
                    setArrivalDate(e.target.value);
                    clearError('arrival');
                  }}
                  className={`input w-full ${arrivalError.errorClass}`}
                  aria-invalid={arrivalError['aria-invalid']}
                  aria-describedby={arrivalError['aria-describedby']}
                />
              </div>
              <div>
                <label htmlFor="composer-arrival-time" className={labelClass}>
                  Arrival time (optional)
                </label>
                <input
                  id="composer-arrival-time"
                  type="time"
                  value={arrivalTime}
                  onChange={(e) => {
                    setArrivalTime(e.target.value);
                    clearError('arrival');
                  }}
                  className={`input w-full tabular-nums ${arrivalError.errorClass}`}
                  aria-invalid={arrivalError['aria-invalid']}
                  aria-describedby={arrivalError['aria-describedby']}
                />
              </div>
              <div className="sm:col-span-2 -mt-2">
                <FieldError id="composer-arrival-error" message={errors.arrival} />
              </div>
            </div>
          )}

          {/* Activity and custom item: all-day flag (a custom item also takes its end time here) */}
          {supportsAllDay && !skipDay && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <label className="flex items-center gap-2 cursor-pointer text-sm min-h-[44px]">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => {
                    setAllDay(e.target.checked);
                    // Back to a timed item: offer a time, so the box does not leave it with none.
                    if (!e.target.checked && !time) setTime(DEFAULT_START_TIME);
                  }}
                  className="focus-ring rounded accent-primary-600 dark:accent-gold"
                />
                <span className="font-semibold text-slate dark:text-dusk-300">All day</span>
              </label>
              {itemType === 'custom' && endTimeField}
            </div>
          )}

          {/* Stay check-out */}
          {itemType === 'lodging' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="composer-checkout-date" className={labelClass}>
                  Check-out day
                </label>
                <input
                  id="composer-checkout-date"
                  type="date"
                  min={date ? addDays(date, 1) : undefined}
                  value={checkOutDate}
                  onChange={(e) => {
                    setCheckOutDate(e.target.value);
                    clearError('checkOut');
                  }}
                  className={`input w-full ${checkOutError.errorClass}`}
                  aria-invalid={checkOutError['aria-invalid']}
                  aria-describedby={checkOutError['aria-describedby']}
                />
                <FieldError id="composer-checkout-error" message={errors.checkOut} />
              </div>
              <div>
                <label htmlFor="composer-checkout-time" className={labelClass}>
                  Check-out time
                </label>
                <input
                  id="composer-checkout-time"
                  type="time"
                  value={checkOutTime}
                  onChange={(e) => setCheckOutTime(e.target.value)}
                  className="input w-full tabular-nums"
                />
              </div>
            </div>
          )}

          {/* Custom item: its type, link and confirmation */}
          {itemType === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="composer-custom-type" className={labelClass}>
                  Custom item type
                </label>
                <select
                  id="composer-custom-type"
                  value={customTypeId ?? ''}
                  onChange={(e) => setCustomTypeId(e.target.value ? Number(e.target.value) : null)}
                  className="input w-full"
                >
                  <option value="">No type</option>
                  {customTypes.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.name}
                    </option>
                  ))}
                </select>
                <ManageItemTypesButton className="btn-link-sm mt-1" />
              </div>
              <div>
                <label htmlFor="composer-confirmation" className={labelClass}>
                  Confirmation number
                </label>
                <input
                  id="composer-confirmation"
                  type="text"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  className="input w-full"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="composer-url" className={labelClass}>
                  Link
                </label>
                <input
                  id="composer-url"
                  type="url"
                  inputMode="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://"
                  className="input w-full"
                />
              </div>
            </div>
          )}

          {referenceUp && referenceField}

          {/* Transport / lodging subtype + cost */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {itemType === 'transportation' && (
              <div>
                <label htmlFor="composer-transport-type" className={labelClass}>
                  Type
                </label>
                <select
                  id="composer-transport-type"
                  value={transportType}
                  onChange={(e) => {
                    if (isTransportationType(e.target.value)) setTransportType(e.target.value);
                  }}
                  className="input w-full"
                >
                  {TRANSPORT_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {itemType === 'lodging' && (
              <div>
                <label htmlFor="composer-lodging-type" className={labelClass}>
                  Stay type
                </label>
                <select
                  id="composer-lodging-type"
                  value={lodgingType}
                  onChange={(e) => {
                    if (isLodgingType(e.target.value)) setLodgingType(e.target.value);
                  }}
                  className="input w-full"
                >
                  {STAY_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {showCosts && itemType !== 'journal' && itemType !== 'food' && (
              <>
                <div>
                  <label htmlFor="composer-cost" className={labelClass}>
                    Cost
                    {isScanned('amount') && <ScanBadge />}
                  </label>
                  <input
                    id="composer-cost"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    placeholder="0.00"
                    className="input w-full tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="composer-currency" className={labelClass}>
                    Currency
                    {isScanned('currency') && <ScanBadge />}
                  </label>
                  <CurrencySelect
                    id="composer-currency"
                    value={currency}
                    onChange={setCurrency}
                    allowEmpty={false}
                    className="input w-full"
                  />
                </div>
              </>
            )}
          </div>

          {itemType === 'expense' && (
            <>
              <ExpenseSplitSection
                tripId={tripId}
                state={splitForm}
                onChange={setSplitForm}
                total={Number(cost) || 0}
                currency={currency}
              />
              <ExpenseReceiptField
                idPrefix="composer"
                title={title.trim() || 'this expense'}
                existingPath={null}
                file={receiptFile}
                removed={false}
                onPick={setReceiptFile}
                onRemove={() => setReceiptFile(null)}
              />
            </>
          )}

          {/* The less common fields, the same ones the Inspector offers */}
          {showMoreDetails && (
            <CollapsibleSection
              title="More details"
              isExpanded={showMore}
              onToggle={() => setShowMore((open) => !open)}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {hasActivityEnd && endTimeField}
                {hasZone && (
                  <TimezoneSelect
                    id="composer-timezone"
                    value={timezone}
                    onChange={setTimezone}
                    label={itemType === 'transportation' ? 'Departure time zone' : 'Time zone'}
                    helpText=""
                    compact
                  />
                )}
                {hasZone && itemType === 'transportation' && (
                  <TimezoneSelect
                    id="composer-arrival-timezone"
                    value={arrivalTimezone}
                    onChange={setArrivalTimezone}
                    label="Arrival time zone"
                    emptyLabel="Same as the departure"
                    helpText=""
                    compact
                  />
                )}
                {hasActivityExtras && (
                  <ActivityCategoryField
                    id="composer-activity-category"
                    value={category}
                    onChange={setCategory}
                    compact={false}
                  />
                )}
                {hasReference && !referenceUp && referenceField}
              </div>
            </CollapsibleSection>
          )}

          {/* Notes / journal content */}
          <div>
            <label htmlFor="composer-notes" className={labelClass}>
              {itemType === 'journal' ? 'Entry' : 'Notes (optional)'}
            </label>
            <MarkdownEditor
              id="composer-notes"
              rows={itemType === 'journal' ? 4 : 2}
              value={notes}
              onChange={setNotes}
              placeholder={NOTES_PLACEHOLDERS[itemType]}
              compact
            />
          </div>

          {itemType === 'food' && (
            <>
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input
                  type="checkbox"
                  checked={orderAgain}
                  onChange={(e) => setOrderAgain(e.target.checked)}
                  className="focus-ring rounded accent-primary-600 dark:accent-gold"
                />
                <span className="font-semibold text-slate dark:text-dusk-300">Would order again</span>
              </label>
              <MealPhotosField idPrefix="composer" tripId={tripId} photos={mealPhotos} disabled={isSubmitting} />
            </>
          )}

          {deadlineType && (
            <BookingDeadlinesSection
              drafts={deadlines.drafts}
              onChange={deadlines.change}
              timezone={deadlines.timezone}
              idPrefix={`composer-${deadlineType}`}
              editor={deadlines.editor}
              onEditorChange={deadlines.setEditor}
              editorError={deadlines.editorError}
            />
          )}
        </form>
      </FormModal>
      <ConfirmDialogComponent />
    </>
  );
}
