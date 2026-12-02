import { useState, useEffect, useRef, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Modal from '../Modal';
import CurrencySelect from '../CurrencySelect';
import PlacePicker from '../PlacePicker';
import Icon, { type IconName } from '../ui/Icon';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import lodgingService from '../../services/lodging.service';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import journalEntryService from '../../services/journalEntry.service';
import customItemService from '../../services/customItem.service';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { useInvalidatePlaces, usePlaces } from '../../hooks/usePlaces';
import { useSaveAndAddAnother } from '../../hooks/useSaveAndAddAnother';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import { useAuthStore } from '../../store/authStore';
import { convertDateTimeLocalToISO, dayKeyInTimezone, formatDateOnly } from '../../utils/timezone';
import { getApiErrorMessage } from '../../lib/errors';
import type { TransportationType } from '../../types/transportation';
import type { LodgingType } from '../../types/lodging';
import type { ExpenseCategory } from '../../types/expense';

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
  initialType?: ComposerItemType;
  initialTitle?: string;
  initialNotes?: string;
  /** Currency for costs. Falls back to the signed-in user's base currency. */
  defaultCurrency?: string;
}

const FORM_ID = 'chronicle-composer-form';

const ITEM_TYPES: Array<{ id: ComposerItemType; label: string; icon: IconName }> = [
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'transportation', label: 'Transport', icon: 'transportation' },
  { id: 'lodging', label: 'Stay', icon: 'lodging' },
  { id: 'food', label: 'Food', icon: 'foodLog' },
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
  initialType = 'activity',
  initialTitle = '',
  initialNotes = '',
  defaultCurrency,
}: TripItemComposerModalProps) {
  const queryClient = useQueryClient();
  const resolveTz = useTimezoneResolver();
  const baseCurrency = useAuthStore((state) => state.user?.baseCurrency);
  // Hard-coded USD is a last resort: no caller default and no base currency on the account.
  const fallbackCurrency = defaultCurrency || baseCurrency || 'USD';
  const effectiveTz = resolveTz(tripTimezone);
  const todayKey = () => dayKeyInTimezone(new Date().toISOString(), effectiveTz) ?? '';

  const { isSubmitting, run } = useSubmitLock();
  const addAnother = useSaveAndAddAnother();
  const invalidatePlaces = useInvalidatePlaces(tripId);
  const { data: places = [] } = usePlaces(tripId);
  const titleRef = useRef<HTMLInputElement>(null);

  const [itemType, setItemType] = useState<ComposerItemType>(initialType);
  const { data: customTypes = [] } = useQuery({
    queryKey: ['customItemTypes'],
    queryFn: () => customItemService.getTypes(),
    enabled: isOpen && itemType === 'custom',
  });
  const [date, setDate] = useState<string>(() => dayKey ?? todayKey());
  const [time, setTime] = useState<string>('10:00');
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
  const [notes, setNotes] = useState(initialNotes);
  // Save with no day: the item waits in the Triage tray until it is scheduled.
  const [noDay, setNoDay] = useState(false);
  // Custom items: their registry type, link, confirmation, end time and all-day flag.
  const [customTypeId, setCustomTypeId] = useState<number | null>(null);
  const [url, setUrl] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [endTime, setEndTime] = useState('');
  const [allDay, setAllDay] = useState(false);
  // The item's place (a transport's start) and, for transport, where it ends.
  const [placeId, setPlaceId] = useState<number | null>(null);
  const [endPlaceId, setEndPlaceId] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setItemType(initialType);
    if (dayKey) {
      setDate(dayKey);
      setCheckOutDate(addDays(dayKey, 1));
    }
    setTitle(initialTitle);
    setNotes(initialNotes);
    setCurrency(fallbackCurrency);
    // Every fresh open starts clean; nothing from a previous save carries over.
    setSecondary('');
    setCost('');
    setTime('10:00');
    setCheckOutTime('11:00');
    setTransportType('flight');
    setLodgingType('hotel');
    setExpenseCategory('food');
    setRating(5);
    setPlaceId(null);
    setEndPlaceId(null);
    setNoDay(false);
    setCustomTypeId(null);
    setUrl('');
    setConfirmation('');
    setEndTime('');
    setAllDay(false);
  }, [isOpen, initialType, initialTitle, initialNotes, dayKey, fallbackCurrency]);

  // "No day yet" only applies to the types that can wait unscheduled.
  const skipDay = noDay && CAN_SKIP_DAY.includes(itemType);

  // Switching type keeps what every type shares (title, notes, day, time, currency) and clears the
  // fields that only meant something for the previous type.
  const changeType = (next: ComposerItemType) => {
    if (next === itemType) return;
    setItemType(next);
    setSecondary('');
    setCost('');
    setPlaceId(null);
    setEndPlaceId(null);
    setNoDay(false);
    setCustomTypeId(null);
    setUrl('');
    setConfirmation('');
    setEndTime('');
    setAllDay(false);
  };

  const handleDateChange = (next: string) => {
    setDate(next);
    if (next && checkOutDate <= next) setCheckOutDate(addDays(next, 1));
  };

  const resetFields = () => {
    setTitle('');
    setSecondary('');
    setCost('');
    setNotes('');
    setPlaceId(null);
    setEndPlaceId(null);
    setUrl('');
    setConfirmation('');
    setEndTime('');
  };

  // A place picked for a stop, meal or stay names it when the title is still blank.
  const handlePlaceChange = (nextId: number | null) => {
    setPlaceId(nextId);
    const place = nextId != null ? places.find((p) => p.id === nextId) : undefined;
    if (place && !title.trim() && itemType !== 'journal') setTitle(place.name);
  };

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    addAnother.beginSubmit();
    if (!title.trim()) {
      toast.error('Add a title to save this.');
      return;
    }
    if (!skipDay && !date) {
      toast.error('Pick a day to save this.');
      return;
    }

    return run(async () => {
      try {
        const isoStart = convertDateTimeLocalToISO(`${date}T${time || '09:00'}`, effectiveTz);
        const numericCost = cost.trim() ? Number(cost) : undefined;
        const costCurrency = numericCost != null ? currency : undefined;

        if (itemType === 'activity') {
          await activityService.createActivity({
            tripId,
            name: title.trim(),
            ...(skipDay ? {} : { startTime: isoStart, timezone: effectiveTz, allDay: !time }),
            locationId: placeId,
            cost: numericCost,
            currency: costCurrency,
            notes: notes.trim() || undefined,
          });
          await queryClient.invalidateQueries({ queryKey: ['activities', tripId] });
        } else if (itemType === 'transportation') {
          await transportationService.createTransportation({
            tripId,
            type: transportType,
            fromLocationName: title.trim(),
            toLocationName: secondary.trim() || undefined,
            fromLocationId: placeId,
            toLocationId: endPlaceId,
            ...(skipDay ? {} : { departureTime: isoStart, startTimezone: effectiveTz }),
            cost: numericCost,
            currency: costCurrency,
            notes: notes.trim() || undefined,
          });
          await queryClient.invalidateQueries({ queryKey: ['transportation', tripId] });
        } else if (itemType === 'lodging') {
          const isoCheckOut = convertDateTimeLocalToISO(
            `${checkOutDate}T${checkOutTime || '11:00'}`,
            effectiveTz
          );
          if (!checkOutDate || isoCheckOut <= isoStart) {
            toast.error('Check-out has to be after check-in.');
            return;
          }
          await lodgingService.createLodging({
            tripId,
            type: lodgingType,
            name: title.trim(),
            address: secondary.trim() || undefined,
            locationId: placeId,
            checkInDate: isoStart,
            checkOutDate: isoCheckOut,
            timezone: effectiveTz,
            cost: numericCost,
            currency: costCurrency,
            notes: notes.trim() || undefined,
          });
          await queryClient.invalidateQueries({ queryKey: ['lodging', tripId] });
        } else if (itemType === 'custom') {
          const customAllDay = allDay || !time;
          const startIso = skipDay
            ? undefined
            : convertDateTimeLocalToISO(`${date}T${customAllDay ? '00:00' : time}`, effectiveTz);
          const endIso =
            !skipDay && !customAllDay && endTime
              ? convertDateTimeLocalToISO(`${date}T${endTime}`, effectiveTz)
              : undefined;
          if (startIso && endIso && endIso <= startIso) {
            toast.error('The end time has to be after the start.');
            return;
          }
          await customItemService.createCustomItem({
            tripId,
            typeId: customTypeId,
            name: title.trim(),
            ...(skipDay ? {} : { startTime: startIso, endTime: endIso, allDay: customAllDay, timezone: effectiveTz }),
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
          await foodLogService.createEntry(tripId, {
            restaurantName: title.trim(),
            dish: secondary.trim() || title.trim(),
            rating,
            ...(skipDay ? {} : { date }),
            locationId: placeId,
            notes: notes.trim() || undefined,
          });
          await queryClient.invalidateQueries({ queryKey: ['food-log'] });
        } else if (itemType === 'expense') {
          await expenseService.createExpense(tripId, {
            description: title.trim(),
            category: expenseCategory,
            amount: numericCost ?? 0,
            currency,
            ...(skipDay ? {} : { date }),
            notes: notes.trim() || undefined,
          });
          await queryClient.invalidateQueries({ queryKey: ['expenses', tripId] });
        } else if (itemType === 'journal') {
          await journalEntryService.createJournalEntry({
            tripId,
            title: title.trim(),
            content: notes.trim() || title.trim(),
            entryDate: skipDay ? null : date,
            entryType: 'daily',
            locationId: placeId,
          });
          await queryClient.invalidateQueries({ queryKey: ['journal', tripId] });
        }

        if (itemType !== 'expense') invalidatePlaces();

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
          resetFields();
          titleRef.current?.focus();
        } else {
          onClose();
        }
      } catch (err) {
        toast.error(getApiErrorMessage(err, 'Could not save this. Try again.'));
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
        ? `Add to ${formatDateOnly(dayKey)}`
        : 'Add to trip';

  const labelClass = 'block text-xs font-semibold text-slate dark:text-dusk-300 mb-1';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      icon="add"
      maxWidth="lg"
      focusFirstInput
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary"
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => addAnother.submit(document.getElementById(FORM_ID))}
            className="btn btn-secondary"
            disabled={isSubmitting}
          >
            Save &amp; add another
          </button>
          <button
            type="submit"
            form={FORM_ID}
            className="btn btn-primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Saving…' : 'Save'}
          </button>
        </div>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-4">
        {/* Type switcher grid (clean on both mobile and desktop) */}
        <div
          role="group"
          aria-label="Item type"
          className="grid grid-cols-4 sm:grid-cols-7 gap-1.5"
        >
          {ITEM_TYPES.map((t) => {
            const active = t.id === itemType;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => changeType(t.id)}
                aria-pressed={active}
                className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-colors ${
                  active
                    ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900 border-primary-600 dark:border-gold'
                    : 'bg-cream dark:bg-navy-900 text-slate dark:text-dusk-300 border-gray-200 dark:border-dusk-700 hover:border-primary-400 dark:hover:border-gold/50'
                }`}
              >
                <Icon name={t.icon} size={16} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Title */}
        <div>
          <label htmlFor="composer-title" className={labelClass}>
            {titleLabel} *
          </label>
          <input
            id="composer-title"
            ref={titleRef}
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={TITLE_PLACEHOLDERS[itemType]}
            className="input w-full"
          />
        </div>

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
          </div>
        ) : null}

        {CAN_SKIP_DAY.includes(itemType) && (
          <label className="flex items-center gap-2 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={noDay}
              onChange={(e) => setNoDay(e.target.checked)}
              className="rounded accent-primary-600 dark:accent-gold"
            />
            <span className="font-semibold text-slate dark:text-dusk-300">
              {itemType === 'journal'
                ? 'Whole trip, no specific day (find it in the Triage tray)'
                : 'No day yet (schedule it later from the Triage tray)'}
            </span>
          </label>
        )}

        {/* Date + time / rating / category row. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {!skipDay && (
            <div>
              <label htmlFor="composer-date" className={labelClass}>
                {itemType === 'lodging' ? 'Check-in day' : 'Day'}
              </label>
              <input
                id="composer-date"
                type="date"
                value={date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="input w-full"
              />
            </div>
          )}


          {itemType === 'activity' ||
          itemType === 'transportation' ||
          itemType === 'lodging' ||
          itemType === 'custom' ? (
            skipDay ? null : (
            <div>
              <label htmlFor="composer-time" className={labelClass}>
                {itemType === 'lodging' ? 'Check-in time' : 'Time'} ({effectiveTz})
              </label>
              <input
                id="composer-time"
                type="time"
                value={time}
                disabled={itemType === 'custom' && allDay}
                onChange={(e) => setTime(e.target.value)}
                className="input w-full"
              />
            </div>
            )
          ) : itemType === 'food' ? (
            <div>
              <span className={labelClass}>Rating</span>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    aria-pressed={rating === star}
                    className={`flex-1 min-h-[40px] rounded-lg border text-xs font-bold ${
                      rating >= star
                        ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900 border-primary-600 dark:border-gold'
                        : 'bg-cream dark:bg-navy-900 text-slate dark:text-dusk-400 border-gray-200 dark:border-dusk-700'
                    }`}
                  >
                    {star}★
                  </button>
                ))}
              </div>
            </div>
          ) : itemType === 'expense' ? (
            <div>
              <label htmlFor="composer-category" className={labelClass}>
                Category
              </label>
              <select
                id="composer-category"
                value={expenseCategory}
                onChange={(e) => setExpenseCategory(e.target.value as ExpenseCategory)}
                className="input w-full"
              >
                <option value="food">Food &amp; drink</option>
                <option value="transportation">Transport</option>
                <option value="lodging">Stays</option>
                <option value="activities">Activities</option>
                <option value="shopping">Shopping</option>
                <option value="other">Other</option>
              </select>
            </div>
          ) : null}
        </div>

        {/* Custom item: all-day flag and end time */}
        {itemType === 'custom' && !skipDay && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <label className="flex items-center gap-2 cursor-pointer text-xs min-h-[44px]">
              <input
                type="checkbox"
                checked={allDay}
                onChange={(e) => setAllDay(e.target.checked)}
                className="rounded accent-primary-600 dark:accent-gold"
              />
              <span className="font-semibold text-slate dark:text-dusk-300">All day</span>
            </label>
            <div>
              <label htmlFor="composer-end-time" className={labelClass}>
                End time ({effectiveTz})
              </label>
              <input
                id="composer-end-time"
                type="time"
                value={endTime}
                disabled={allDay}
                onChange={(e) => setEndTime(e.target.value)}
                className="input w-full"
              />
            </div>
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
                onChange={(e) => setCheckOutDate(e.target.value)}
                className="input w-full"
              />
            </div>
            <div>
              <label htmlFor="composer-checkout-time" className={labelClass}>
                Check-out time ({effectiveTz})
              </label>
              <input
                id="composer-checkout-time"
                type="time"
                value={checkOutTime}
                onChange={(e) => setCheckOutTime(e.target.value)}
                className="input w-full"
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

        {/* Transport / lodging subtype + cost */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {itemType === 'transportation' && (
            <div>
              <label htmlFor="composer-transport-type" className={labelClass}>
                Mode
              </label>
              <select
                id="composer-transport-type"
                value={transportType}
                onChange={(e) => setTransportType(e.target.value as TransportationType)}
                className="input w-full"
              >
                <option value="flight">Flight</option>
                <option value="train">Train</option>
                <option value="bus">Bus</option>
                <option value="car">Car</option>
                <option value="ferry">Ferry</option>
                <option value="walk">Walk</option>
                <option value="other">Other</option>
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
                onChange={(e) => setLodgingType(e.target.value as LodgingType)}
                className="input w-full"
              >
                <option value="hotel">Hotel</option>
                <option value="airbnb">Airbnb</option>
                <option value="hostel">Hostel</option>
                <option value="resort">Resort</option>
                <option value="apartment">Apartment</option>
                <option value="camping">Camping</option>
                <option value="other">Other</option>
              </select>
            </div>
          )}

          {itemType !== 'journal' && itemType !== 'food' && (
            <>
              <div>
                <label htmlFor="composer-cost" className={labelClass}>
                  Cost
                </label>
                <input
                  id="composer-cost"
                  type="number"
                  step="0.01"
                  min="0"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  placeholder="0.00"
                  className="input w-full"
                />
              </div>
              <div>
                <label htmlFor="composer-currency" className={labelClass}>
                  Currency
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

        {/* Notes / journal content */}
        <div>
          <label htmlFor="composer-notes" className={labelClass}>
            {itemType === 'journal' ? 'Entry' : 'Notes (optional)'}
          </label>
          <textarea
            id="composer-notes"
            rows={itemType === 'journal' ? 4 : 2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={NOTES_PLACEHOLDERS[itemType]}
            className="input w-full"
          />
        </div>
      </form>
    </Modal>
  );
}
