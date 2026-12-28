import type { QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import activityService from '../../services/activity.service';
import transportationService from '../../services/transportation.service';
import lodgingService from '../../services/lodging.service';
import { foodLogService } from '../../services/foodLog.service';
import { expenseService } from '../../services/expense.service';
import journalEntryService from '../../services/journalEntry.service';
import customItemService from '../../services/customItem.service';
import { mealPhotoFailureMessage } from '../../hooks/useMealPhotos';
import { invalidateTripItems } from '../../lib/invalidateTripItems';
import type { TransportationType } from '../../types/transportation';
import type { LodgingType } from '../../types/lodging';
import type { ExpenseCategory, SetExpenseSplitInput } from '../../types/expense';
import type { ComposerComputedTimes, ComposerItemType } from './chronicleComposerConfig';

export interface CreateComposerItemParams {
  tripId: number;
  itemType: ComposerItemType;
  cleanTitle: string;
  secondary: string;
  notes: string;
  date: string;
  skipDay: boolean;
  zone: string;
  computed: ComposerComputedTimes;
  placeId: number | null;
  endPlaceId: number | null;
  alsoCreatePlace: boolean;
  createPlaceNamed: (name: string) => Promise<{ id: number } | null | undefined>;
  onCreatedPlace: (placeId: number) => void;
  cost: string;
  currency: string;
  category: string;
  reference: string;
  transportType: TransportationType;
  lodgingType: LodgingType;
  customTypeId: number | null;
  url: string;
  confirmation: string;
  rating: number;
  orderAgain: boolean;
  activityId: number | null;
  expenseCategory: ExpenseCategory;
  splitInput: SetExpenseSplitInput | null;
  receiptFile: File | null;
  deadlines: { apply: (entityId: number, timezone: string) => Promise<void> };
  mealPhotos: { dirty: boolean; sync: (tripId: number, mealId: number) => Promise<number> };
  invalidatePlaces: () => void;
  queryClient: QueryClient;
}

/**
 * Persists a newly composed chronicle item, runs type-specific follow-ups
 * (deadlines, meal photos, expense splits/receipts), and invalidates affected queries.
 */
export async function createComposerItem(params: CreateComposerItemParams): Promise<void> {
  const {
    tripId,
    itemType,
    cleanTitle,
    secondary,
    notes,
    date,
    skipDay,
    zone,
    computed,
    placeId,
    endPlaceId,
    alsoCreatePlace,
    createPlaceNamed,
    onCreatedPlace,
    cost,
    currency,
    category,
    reference,
    transportType,
    lodgingType,
    customTypeId,
    url,
    confirmation,
    rating,
    orderAgain,
    activityId,
    expenseCategory,
    splitInput,
    receiptFile,
    deadlines,
    mealPhotos,
    invalidatePlaces,
    queryClient,
  } = params;

  const { dayAllDay, isoStart, endIso, isoCheckOut, arrivalZone, isoArrival } = computed;

  // A place picked from the list wins over creating a new one.
  let locationId = placeId;
  if (alsoCreatePlace && !locationId && (itemType === 'activity' || itemType === 'lodging')) {
    const place = await createPlaceNamed(cleanTitle);
    if (place) {
      locationId = place.id;
      // Pick it in the form too, so a retry after a failed save links this place
      // instead of creating a second one.
      onCreatedPlace(place.id);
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
}
