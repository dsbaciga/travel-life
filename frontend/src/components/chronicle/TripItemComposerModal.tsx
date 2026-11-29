import { useState, useEffect, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Modal from '../Modal';
import Icon, { type IconName } from '../ui/Icon';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import lodgingService from '../../services/lodging.service';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import journalEntryService from '../../services/journalEntry.service';
import { convertDateTimeLocalToISO, formatDateOnly } from '../../utils/timezone';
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
  | 'journal';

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
  defaultCurrency?: string;
}

const ITEM_TYPES: Array<{ id: ComposerItemType; label: string; icon: IconName }> = [
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'transportation', label: 'Transport', icon: 'transportation' },
  { id: 'lodging', label: 'Stay', icon: 'lodging' },
  { id: 'food', label: 'Food', icon: 'foodLog' },
  { id: 'expense', label: 'Expense', icon: 'wallet' },
  { id: 'journal', label: 'Journal', icon: 'journal' },
];

/**
 * Unified "Add to Day" modal for the Living Trip Chronicle.
 *
 * Keeps creation in-context (pre-filled with the active day and trip timezone)
 * and supports Save & Add Another without navigating away from the stream.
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
  defaultCurrency = 'USD',
}: TripItemComposerModalProps) {
  const queryClient = useQueryClient();
  const [itemType, setItemType] = useState<ComposerItemType>(initialType);
  const [date, setDate] = useState<string>(dayKey ?? new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState<string>('10:00');
  const [title, setTitle] = useState(initialTitle);
  const [secondary, setSecondary] = useState(''); // Dish, destination, or address
  const [cost, setCost] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [transportType, setTransportType] = useState<TransportationType>('flight');
  const [lodgingType, setLodgingType] = useState<LodgingType>('hotel');
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>('food');
  const [rating, setRating] = useState<number>(5);
  const [notes, setNotes] = useState(initialNotes);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setItemType(initialType);
    if (dayKey) setDate(dayKey);
    setTitle(initialTitle);
    setNotes(initialNotes);
    setCurrency(defaultCurrency);
  }, [isOpen, initialType, initialTitle, initialNotes, dayKey, defaultCurrency]);

  const resetFields = () => {
    setTitle('');
    setSecondary('');
    setCost('');
    setNotes('');
  };

  const handleSubmit = async (keepOpen: boolean, e?: FormEvent) => {
    e?.preventDefault();
    if (isSubmitting) return;
    if (!title.trim()) {
      toast.error('Please enter a title');
      return;
    }

    setIsSubmitting(true);
    try {
      const dateTimeLocal = `${date}T${time || '09:00'}`;
      const isoStart = convertDateTimeLocalToISO(dateTimeLocal, tripTimezone) || `${date}T${time || '09:00'}:00.000Z`;
      const numericCost = cost.trim() ? Number(cost) : undefined;

      if (itemType === 'activity') {
        await activityService.createActivity({
          tripId,
          name: title.trim(),
          startTime: isoStart,
          timezone: tripTimezone,
          allDay: !time,
          cost: numericCost,
          currency: numericCost != null ? currency : undefined,
          notes: notes.trim() || undefined,
        });
        await queryClient.invalidateQueries({ queryKey: ['activities', tripId] });
      } else if (itemType === 'transportation') {
        await transportationService.createTransportation({
          tripId,
          type: transportType,
          fromLocationName: title.trim(),
          toLocationName: secondary.trim() || undefined,
          departureTime: isoStart,
          startTimezone: tripTimezone,
          cost: numericCost,
          currency: numericCost != null ? currency : undefined,
          notes: notes.trim() || undefined,
        });
        await queryClient.invalidateQueries({ queryKey: ['transportation', tripId] });
      } else if (itemType === 'lodging') {
        await lodgingService.createLodging({
          tripId,
          type: lodgingType,
          name: title.trim(),
          address: secondary.trim() || undefined,
          checkInDate: isoStart,
          timezone: tripTimezone,
          cost: numericCost,
          currency: numericCost != null ? currency : undefined,
          notes: notes.trim() || undefined,
        });
        await queryClient.invalidateQueries({ queryKey: ['lodging', tripId] });
      } else if (itemType === 'food') {
        await foodLogService.createEntry(tripId, {
          restaurantName: title.trim(),
          dish: secondary.trim() || title.trim(),
          rating,
          notes: notes.trim() || undefined,
        });
        await queryClient.invalidateQueries({ queryKey: ['foodLog', tripId] });
      } else if (itemType === 'expense') {
        await expenseService.createExpense(tripId, {
          description: title.trim(),
          category: expenseCategory,
          amount: numericCost ?? 0,
          currency,
          date,
          notes: notes.trim() || undefined,
        });
        await queryClient.invalidateQueries({ queryKey: ['expenses', tripId] });
        await queryClient.invalidateQueries({ queryKey: ['budget', tripId] });
      } else if (itemType === 'journal') {
        await journalEntryService.createJournalEntry({
          tripId,
          title: title.trim(),
          content: notes.trim() || title.trim(),
          entryDate: date,
          entryType: 'daily',
        });
        await queryClient.invalidateQueries({ queryKey: ['journal', tripId] });
      }

      toast.success(`Added to ${formatDateOnly(date) || date}`);
      resetFields();
      if (!keepOpen) onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not save item'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const titleLabel =
    itemType === 'transportation'
      ? 'From (Origin / Station / Airport)'
      : itemType === 'food'
        ? 'Restaurant / Cafe'
        : itemType === 'expense'
          ? 'Expense Description'
          : itemType === 'lodging'
            ? 'Property Name'
            : 'Title';

  const secondaryLabel =
    itemType === 'transportation'
      ? 'To (Destination)'
      : itemType === 'food'
        ? 'Dish Ordered'
        : itemType === 'lodging'
          ? 'Address (optional)'
          : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={dayKey ? `Add to ${formatDateOnly(dayKey)}` : 'Add to Trip'}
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
            onClick={() => handleSubmit(true)}
            className="btn btn-secondary"
            disabled={isSubmitting}
          >
            Save &amp; Add Another
          </button>
          <button
            type="submit"
            form="chronicle-composer-form"
            className="btn btn-primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Saving…' : 'Save'}
          </button>
        </div>
      }
    >
      <form
        id="chronicle-composer-form"
        onSubmit={(e) => handleSubmit(false, e)}
        className="space-y-4"
      >
        {/* Type switcher grid (clean on both mobile and desktop) */}
        <div
          role="group"
          aria-label="Item type"
          className="grid grid-cols-3 sm:grid-cols-6 gap-1.5"
        >
          {ITEM_TYPES.map((t) => {
            const active = t.id === itemType;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setItemType(t.id)}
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
          <label
            htmlFor="composer-title"
            className="block text-xs font-semibold text-slate dark:text-dusk-300 mb-1"
          >
            {titleLabel} *
          </label>
          <input
            id="composer-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              itemType === 'activity'
                ? 'e.g. Fushimi Inari Sunrise Walk'
                : itemType === 'transportation'
                  ? 'e.g. Tokyo Station'
                  : itemType === 'lodging'
                    ? 'e.g. Hotel The Mitsui Kyoto'
                    : itemType === 'food'
                      ? 'e.g. Nishiki Market'
                      : itemType === 'expense'
                        ? 'e.g. Shinkansen Bento & Tea'
                        : 'e.g. Evening along Shirakawa Canal'
            }
            className="input w-full"
          />
        </div>

        {/* Optional secondary field */}
        {secondaryLabel && (
          <div>
            <label
              htmlFor="composer-secondary"
              className="block text-xs font-semibold text-slate dark:text-dusk-300 mb-1"
            >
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

        {/* Date + Time / Subtype row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="composer-date"
              className="block text-xs font-semibold text-slate dark:text-dusk-300 mb-1"
            >
              Day
            </label>
            <input
              id="composer-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="input w-full"
            />
          </div>

          {itemType !== 'journal' && itemType !== 'expense' && itemType !== 'food' ? (
            <div>
              <label
                htmlFor="composer-time"
                className="block text-xs font-semibold text-slate dark:text-dusk-300 mb-1"
              >
                Time ({tripTimezone})
              </label>
              <input
                id="composer-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="input w-full"
              />
            </div>
          ) : itemType === 'food' ? (
            <div>
              <span className="block text-xs font-semibold text-slate dark:text-dusk-300 mb-1">
                Rating
              </span>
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
              <label
                htmlFor="composer-category"
                className="block text-xs font-semibold text-slate dark:text-dusk-300 mb-1"
              >
                Category
              </label>
              <select
                id="composer-category"
                value={expenseCategory}
                onChange={(e) => setExpenseCategory(e.target.value as ExpenseCategory)}
                className="input w-full"
              >
                <option value="food">Food &amp; Drink</option>
                <option value="transportation">Transport</option>
                <option value="lodging">Stays</option>
                <option value="activities">Activities</option>
                <option value="shopping">Shopping</option>
                <option value="other">Other</option>
              </select>
            </div>
          ) : null}
        </div>

        {/* Transport / Lodging subtype + Cost */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {itemType === 'transportation' && (
            <div>
              <label
                htmlFor="composer-transport-type"
                className="block text-xs font-semibold text-slate dark:text-dusk-300 mb-1"
              >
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
              <label
                htmlFor="composer-lodging-type"
                className="block text-xs font-semibold text-slate dark:text-dusk-300 mb-1"
              >
                Stay Type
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
            <div>
              <label
                htmlFor="composer-cost"
                className="block text-xs font-semibold text-slate dark:text-dusk-300 mb-1"
              >
                Cost ({currency})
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
          )}
        </div>

        {/* Notes / Journal Content */}
        <div>
          <label
            htmlFor="composer-notes"
            className="block text-xs font-semibold text-slate dark:text-dusk-300 mb-1"
          >
            {itemType === 'journal' ? 'Entry' : 'Notes (optional)'}
          </label>
          <textarea
            id="composer-notes"
            rows={itemType === 'journal' ? 4 : 2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              itemType === 'journal'
                ? 'Write about your day…'
                : 'Booking notes, tips, or reminders…'
            }
            className="input w-full"
          />
        </div>
      </form>
    </Modal>
  );
}
