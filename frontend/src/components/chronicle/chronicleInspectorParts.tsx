import { forwardRef, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import type { ChronicleBlock } from '../../utils/dayChronicle';
import type { EntityType } from '../../types/entityLink';
import type { FlightTracking } from '../../types/transportation';
import flightTrackingService from '../../services/flightTracking.service';
import FlightStatusBadge from '../FlightStatusBadge';
import { formatTimeInTimezone } from '../../utils/timezone';
import { getApiErrorMessage } from '../../lib/errors';
import { safeHref } from '../../utils/safeUrl';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import formatCurrency from '../../utils/formatCurrency';
import { ratingStars } from '../../utils/foodLog';
import { ExpenseConvertedAmount, ExpenseViewRows } from './ExpenseDetailFields';
import { MealDiningStopRow } from './MealDetailFields';
import FoodLogPhotoStrip from '../FoodLogPhotoStrip';
import LinkedEntitiesDisplay from '../LinkedEntitiesDisplay';
import DietaryBadges from '../DietaryBadges';
import Icon from '../ui/Icon';
import MarkdownRenderer from '../MarkdownRenderer';
import { chronicleSubtitle } from './chronicleTypes';
import { chronicleArrivalLabel, type ChronicleArrival } from '../../utils/chronicleArrival';
import { placeLabel } from '../../utils/placeFromGeocode';
import PlanBBackupField from './PlanBBackupField';

export type HeadingLevel = 2 | 3 | 4 | 5;

/** The Details badge heading, at the level the page's outline needs. */
export const BadgeHeading = forwardRef<
  HTMLHeadingElement,
  { level: HeadingLevel; className: string; children: ReactNode }
>(function BadgeHeading({ level, className, children }, ref) {
  const Tag = `h${level}` as 'h2' | 'h3' | 'h4' | 'h5';
  return (
    <Tag ref={ref} tabIndex={-1} className={className}>
      {children}
    </Tag>
  );
});

export function TitleHeading({
  level,
  className,
  children,
}: {
  level: number;
  className: string;
  children: ReactNode;
}) {
  const Tag = `h${Math.min(level, 6)}` as 'h3' | 'h4' | 'h5' | 'h6';
  return <Tag className={className}>{children}</Tag>;
}

/** A flight's full status (gate, terminal, delays, baggage) with a "Refresh status" button. */
export function InspectorFlightStatus({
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

interface InspectorReadViewProps {
  tripId: number;
  block: ChronicleBlock;
  headingLevel: number;
  arrival: ChronicleArrival | null;
  showCosts?: boolean;
  displayCost: number | null;
  displayCurrency: string;
  defaultCurrency: string;
  linkEntityType: EntityType | undefined;
  userDietaryPreferences: string[];
  onDelete: () => void;
}

/** Read-only details view rendered inside ChronicleInspector when not editing. */
export function InspectorReadView({
  tripId,
  block,
  headingLevel,
  arrival,
  showCosts = true,
  displayCost,
  displayCurrency,
  defaultCurrency,
  linkEntityType,
  userDietaryPreferences,
  onDelete,
}: InspectorReadViewProps) {
  const expense = block.raw?.expense;
  const meal = block.raw?.meal;

  return (
    <>
      <div>
        <TitleHeading
          level={headingLevel + 1}
          className="font-display text-xl font-semibold text-charcoal dark:text-white"
        >
          {block.title}
        </TitleHeading>
        {chronicleSubtitle(block) && (
          <p className="mt-0.5 text-sm text-slate dark:text-dusk-400">{chronicleSubtitle(block)}</p>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-2 text-sm pt-2 border-t border-gray-100 dark:border-dusk-700">
        <div>
          <dt className="text-slate dark:text-dusk-400">
            {arrival && !block.unscheduled ? 'Departs' : 'Time'}
          </dt>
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

      {block.entityType === 'activity' &&
        block.raw?.dietaryTags &&
        block.raw.dietaryTags.length > 0 && (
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
        <button type="button" onClick={onDelete} className="btn-link-danger-sm">
          <Icon name="delete" size={16} />
          Delete
        </button>
      </div>
    </>
  );
}
