import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import locationService from '../../services/location.service';
import { useTripCities } from '../../hooks/useTripCities';
import { placesQueryKey, tripCitiesQueryKey, usePlaces } from '../../hooks/usePlaces';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { useEditFromUrlParam } from '../../hooks/useEditFromUrlParam';
import { useCreateFromUrlParam } from '../../hooks/useCreateFromUrlParam';
import { useTimezoneResolver } from '../../hooks/useTimezoneResolver';
import type { Location } from '../../types/location';
import type { TripCityGroup, TripCityPlace } from '../../types/tripCities';
import {
  buildPlaceItemGroups,
  cityHeading,
  splitPlaces,
  type CityItemRef,
  type CityItemRow,
  type CityItemType,
} from '../../utils/tripCities';
import { countryFlagEmoji, countryNameFromCode } from '../../utils/countryDisplay';
import { formatDateOnly } from '../../utils/timezone';
import EmptyState from '../EmptyState';
import LoadingSpinner from '../LoadingSpinner';
import Icon, { type IconName } from '../ui/Icon';
import PlaceFormModal from './PlaceFormModal';
import GoogleMapsImportModal from '../GoogleMapsImportModal';
import PlacePhotoStrip from './PlacePhotoStrip';

const TYPE_ICONS: Record<CityItemType, IconName> = {
  activity: 'activity',
  lodging: 'lodging',
  transportation: 'transportation',
  food: 'foodLog',
  journal: 'journal',
  custom: 'custom',
};

export interface TripCitiesViewProps {
  tripId: number;
  tripTimezone?: string | null;
  /** An item was clicked: open it (in the Chronicle, jump to its day; in a tab, open its form). */
  onOpenItem: (item: CityItemRef & { dayKey: string | null }) => void;
  /** Open the trip's photo gallery. */
  onOpenPhotos?: () => void;
  /**
   * Read `?highlight=<place id>` and `?edit=<place id>` from the URL: scroll to that place and open
   * its form. On for a tab or sidebar page, off where the view sits inside the Chronicle.
   */
  useUrlParams?: boolean;
  /** A place to scroll to and ring, for hosts that own the URL themselves (the Chronicle's `?place=`). */
  highlightPlaceId?: number | null;
  className?: string;
}

function placeCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'place' : 'places'}`;
}

function itemCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'item' : 'items'}`;
}

function photoCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'photo' : 'photos'}`;
}

interface PlaceCardProps {
  tripId: number;
  tripTimezone: string | null | undefined;
  entry: TripCityPlace;
  highlighted: boolean;
  onOpenItem: TripCitiesViewProps['onOpenItem'];
  onOpenPhotos?: () => void;
  onEdit: (placeId: number) => void;
  onDelete: (entry: TripCityPlace) => void;
}

function PlaceCard({
  tripId,
  tripTimezone,
  entry,
  highlighted,
  onOpenItem,
  onOpenPhotos,
  onEdit,
  onDelete,
}: PlaceCardProps) {
  const resolveTz = useTimezoneResolver();
  const { place } = entry;
  const groups = useMemo(
    () => buildPlaceItemGroups(entry, tripTimezone, resolveTz),
    [entry, tripTimezone, resolveTz]
  );
  const openRow = (row: CityItemRow) => onOpenItem({ type: row.type, id: row.id, dayKey: row.dayKey });

  return (
    <li
      id={`place-${place.id}`}
      data-entity-id={`location-${place.id}`}
      className={`rounded-2xl border bg-white p-4 dark:bg-navy-800 ${
        highlighted
          ? 'border-primary-500 ring-2 ring-primary-300 dark:border-gold dark:ring-gold/40'
          : 'border-gray-200 dark:border-dusk-700'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="flex items-center gap-1.5 font-display text-lg font-semibold text-charcoal dark:text-warm-gray">
            <span className="truncate">{place.name}</span>
            {place.isFavorite && (
              <Icon name="starFilled" size={16} className="shrink-0 text-amber-500 dark:text-gold" title="Favorite" />
            )}
          </h4>
          {place.address && (
            <p className="place-name truncate text-slate dark:text-dusk-400">{place.address}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(place.id)}
            aria-label={`Edit ${place.name}`}
            className="focus-ring inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-primary-700 hover:bg-primary-50 dark:text-teal-300 dark:hover:bg-navy-700 sm:min-h-[36px] sm:min-w-[36px]"
          >
            <Icon name="edit" size={18} />
          </button>
          <button
            type="button"
            onClick={() => onDelete(entry)}
            aria-label={`Delete ${place.name}`}
            className="focus-ring inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/30 sm:min-h-[36px] sm:min-w-[36px]"
          >
            <Icon name="delete" size={18} />
          </button>
        </div>
      </div>

      {groups.length > 0 && (
        <div className="mt-3 space-y-3">
          {groups.map((group) => (
            <div key={group.type}>
              <h5 className="eyebrow mb-1 flex items-center gap-1.5 text-slate dark:text-dusk-400">
                <Icon name={TYPE_ICONS[group.type]} size={14} />
                {group.label}
              </h5>
              <ul className="divide-y divide-gray-100 dark:divide-dusk-700">
                {group.rows.map((row) => (
                  <li key={row.key}>
                    <button
                      type="button"
                      onClick={() => openRow(row)}
                      className="focus-ring flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg py-2 text-left hover:bg-cream dark:hover:bg-navy-900 sm:min-h-[36px]"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-display text-base font-semibold text-charcoal dark:text-warm-gray">
                          {row.title}
                        </span>
                        {row.detail && (
                          <span className="block truncate text-sm text-slate dark:text-dusk-400">{row.detail}</span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-slate dark:text-dusk-400">
                        {row.when ?? 'No day yet'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {entry.photoCount > 0 && (
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h5 className="eyebrow flex items-center gap-1.5 text-slate dark:text-dusk-400">
              <Icon name="photos" size={14} />
              {photoCountLabel(entry.photoCount)}
            </h5>
            {onOpenPhotos && (
              <button
                type="button"
                onClick={onOpenPhotos}
                className="btn-link-sm"
              >
                Open gallery
              </button>
            )}
          </div>
          <PlacePhotoStrip
            tripId={tripId}
            placeName={place.name}
            photoIds={entry.photoIds}
            photoCount={entry.photoCount}
          />
        </div>
      )}
    </li>
  );
}

/**
 * A trip browsed by city: each city (in the order the trip reaches them) lists its places, and each
 * place its stays, activities, meals, transport, custom items, journal entries and photos. Places
 * nothing points at appear under "Saved places" in their city. Places with no known city come last.
 */
export default function TripCitiesView({
  tripId,
  tripTimezone,
  onOpenItem,
  onOpenPhotos,
  useUrlParams = false,
  highlightPlaceId: highlightPlaceIdProp,
  className = '',
}: TripCitiesViewProps) {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { data, isLoading, isError, refetch } = useTripCities(tripId);
  // The card a delete removes had focus; the heading is where focus goes instead.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { data: places = [], isLoading: placesLoading } = usePlaces(tripId);
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [form, setForm] = useState<{ open: boolean; place: Location | null }>({ open: false, place: null });
  const [showGoogleImport, setShowGoogleImport] = useState(false);

  const highlightParam = useUrlParams ? searchParams.get('highlight') : null;
  const highlightPlaceId =
    highlightParam && /^\d+$/.test(highlightParam) ? Number(highlightParam) : (highlightPlaceIdProp ?? null);

  const openEdit = useCallback(
    (placeId: number) => {
      const place = places.find((p) => p.id === placeId);
      if (place) setForm({ open: true, place });
    },
    [places]
  );

  // `?edit=<place id>` (an old Places link, or the "Edit" in an entity popup) opens that place's form.
  useEditFromUrlParam(places, (place: Location) => setForm({ open: true, place }), {
    loading: placesLoading,
    // Inside the Chronicle `?edit=` is not ours to consume.
    paramName: useUrlParams ? 'edit' : 'citiesViewEdit',
  });

  // `?action=new` (the mobile capture sheet's "Place") opens the Saved place form, in the Chronicle and out.
  useCreateFromUrlParam(() => setForm({ open: true, place: null }));

  // Scroll to the place a `?highlight=` link points at once its card is on the page.
  useEffect(() => {
    if (!highlightPlaceId || !data) return;
    const element = document.getElementById(`place-${highlightPlaceId}`);
    const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  }, [highlightPlaceId, data]);

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: placesQueryKey(tripId) });
    void queryClient.invalidateQueries({ queryKey: tripCitiesQueryKey(tripId) });
  };

  const handleDelete = async (entry: TripCityPlace) => {
    const { place } = entry;
    const confirmed = await confirm({
      title: `Delete ${place.name}?`,
      message: `“${place.name}” is removed from the trip. Anything that was there stays, but no longer has a place. You can't undo this.`,
      confirmLabel: 'Delete place',
      variant: 'danger',
    });
    if (!confirmed) return;
    try {
      await locationService.deleteLocation(place.id);
      toast.success(`Deleted ${place.name}`);
      headingRef.current?.focus();
      refreshAll();
      // The items that were at the place lose it, so their lists are stale too.
      for (const key of ['activities', 'lodging', 'transportation', 'customItems', 'journal', 'photos']) {
        void queryClient.invalidateQueries({ queryKey: [key, tripId] });
      }
      void queryClient.invalidateQueries({ queryKey: ['food-log'] });
    } catch (error) {
      console.error('Failed to delete place:', error);
      toast.error("Couldn't delete the place. Try again.");
    }
  };

  const cities: TripCityGroup[] = data?.cities ?? [];
  const placeCount = cities.reduce((sum, group) => sum + group.places.length, 0);

  const renderCity = (group: TripCityGroup) => {
    const { used, saved } = splitPlaces(group);
    const heading = cityHeading(group);
    const country = group.countryCode ? countryNameFromCode(group.countryCode) : '';
    const flag = countryFlagEmoji(group.countryCode);
    const headingId = `city-${group.key.replace(/[^a-z0-9]+/gi, '-')}`;
    const firstDay = group.firstDate ? formatDateOnly(group.firstDate.slice(0, 10), { month: 'short', day: 'numeric' }) : null;
    const card = (entry: TripCityPlace) => (
      <PlaceCard
        key={entry.place.id}
        tripId={tripId}
        tripTimezone={tripTimezone}
        entry={entry}
        highlighted={highlightPlaceId === entry.place.id}
        onOpenItem={onOpenItem}
        onOpenPhotos={onOpenPhotos}
        onEdit={openEdit}
        onDelete={handleDelete}
      />
    );

    return (
      <section key={group.key} aria-labelledby={headingId} className="space-y-3">
        <header>
          <h3 id={headingId} className="flex flex-wrap items-baseline gap-x-2 font-display text-2xl font-bold text-charcoal dark:text-warm-gray">
            <span>{heading}</span>
            {(flag || country) && (
              <span className="text-sm font-medium text-slate dark:text-dusk-400">
                {flag && <span aria-hidden="true">{flag} </span>}
                {country}
              </span>
            )}
          </h3>
          <p className="text-sm text-slate dark:text-dusk-400">
            {[
              placeCountLabel(group.places.length),
              // Items are the plans at those places, so a city with only saved places has none to count.
              group.itemCount > 0 ? itemCountLabel(group.itemCount) : null,
              group.photoCount > 0 ? photoCountLabel(group.photoCount) : null,
              firstDay ? `from ${firstDay}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {group.city === null && (
            <p className="mt-0.5 text-sm text-slate dark:text-dusk-400">
              These places don&apos;t have a city yet. Edit a place to add one.
            </p>
          )}
        </header>
        {used.length > 0 && <ul className="space-y-3">{used.map(card)}</ul>}
        {saved.length > 0 && (
          <div className="space-y-2">
            <h4 className="eyebrow text-slate dark:text-dusk-300">Saved places</h4>
            <ul className="space-y-3">{saved.map(card)}</ul>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className={`space-y-6 ${className}`}>
      <ConfirmDialogComponent />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-2xl font-bold text-charcoal focus:outline-none dark:text-warm-gray"
        >
          Places
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGoogleImport(true)}
            className="btn btn-secondary btn-sm"
          >
            Import from Google Maps
          </button>
          <button
            type="button"
            onClick={() => setForm({ open: true, place: null })}
            className="btn btn-secondary btn-sm"
          >
            <Icon name="add" size={16} />
            Saved place
          </button>
        </div>
      </div>

      {isLoading ? (
        <LoadingSpinner label="Loading places…" className="py-8" />
      ) : isError ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200">
          Couldn&apos;t load the places.{' '}
          <button type="button" onClick={() => void refetch()} className="focus-ring rounded font-semibold underline">
            Try again
          </button>
        </div>
      ) : placeCount === 0 ? (
        <EmptyState
          icon="place"
          message="No places yet"
          subMessage="Pick a place when you add a stay or an activity, or save one you want to see."
          actionLabel="Save a place"
          onAction={() => setForm({ open: true, place: null })}
        />
      ) : (
        <div className="space-y-8">{cities.map(renderCity)}</div>
      )}

      <PlaceFormModal
        tripId={tripId}
        isOpen={form.open}
        place={form.place}
        onClose={() => setForm((prev) => ({ ...prev, open: false }))}
      />

      <GoogleMapsImportModal
        tripId={tripId}
        isOpen={showGoogleImport}
        onClose={() => setShowGoogleImport(false)}
        onImported={refreshAll}
      />
    </div>
  );
}
