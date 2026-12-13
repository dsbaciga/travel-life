import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useQuery } from '@tanstack/react-query';
import locationService from '../../services/location.service';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { useInvalidatePlaces } from '../../hooks/usePlaces';
import type { Location, LocationCategory } from '../../types/location';
import FormModal from '../FormModal';
import FormModalFooter from '../shared/FormModalFooter';
import FormSection from '../FormSection';
import LocationSearchMap from '../LocationSearchMap';
import MarkdownEditor from '../MarkdownEditor';
import StarRating from '../ui/StarRating';

interface PlaceFormModalProps {
  tripId: number;
  isOpen: boolean;
  /** The place to edit, or null to save a new one (a "saved place": it has no item yet). */
  place: Location | null;
  onClose: () => void;
  /** Called with the saved place, after the lists were refreshed. */
  onSaved?: (place: Location) => void;
  /** Fields to start a new place with (a spot found on the user's recorded route). Ignored when editing. */
  initial?: Partial<Pick<PlaceFields, 'name' | 'address' | 'city' | 'countryCode' | 'latitude' | 'longitude'>>;
}

interface PlaceFields {
  name: string;
  address: string;
  city: string;
  /** ISO alpha-2 from the geocoder; cleared when the address is typed by hand so the backend re-derives it. */
  countryCode: string | undefined;
  latitude: number | undefined;
  longitude: number | undefined;
  categoryId: number | undefined;
  openingHours: string;
  notes: string;
  isFavorite: boolean;
  /** 1-5, or null when not rated. */
  rating: number | null;
  excludeFromMap: boolean;
}

const EMPTY_FIELDS: PlaceFields = {
  name: '',
  address: '',
  city: '',
  countryCode: undefined,
  latitude: undefined,
  longitude: undefined,
  categoryId: undefined,
  openingHours: '',
  notes: '',
  isFavorite: false,
  rating: null,
  excludeFromMap: false,
};

function fieldsFromPlace(place: Location | null, initial?: PlaceFormModalProps['initial']): PlaceFields {
  if (!place) return initial ? { ...EMPTY_FIELDS, ...initial } : EMPTY_FIELDS;
  return {
    name: place.name,
    address: place.address ?? '',
    city: place.city ?? '',
    countryCode: undefined,
    latitude: place.latitude ?? undefined,
    longitude: place.longitude ?? undefined,
    categoryId: place.categoryId ?? undefined,
    openingHours: place.openingHours ?? '',
    notes: place.notes ?? '',
    isFavorite: place.isFavorite,
    rating: place.rating ?? null,
    excludeFromMap: place.excludeFromMap,
  };
}

/**
 * The place form: map search first (a pick fills in the name, address and city), then name, address,
 * city, category, opening hours, notes, favourite and "exclude from map". Used from the Places view to
 * edit a place or to save one that no item points at yet. (It is the form the standalone Places list used.)
 */
export default function PlaceFormModal({ tripId, isOpen, place, onClose, onSaved, initial }: PlaceFormModalProps) {
  const [fields, setFields] = useState<PlaceFields>(() => fieldsFromPlace(place, initial));
  const invalidatePlaces = useInvalidatePlaces(tripId);
  const { isSubmitting, run } = useSubmitLock();
  // The last name filled in from the map or a search result: a later pick may replace it, but never
  // a name the user typed.
  const autoFilledNameRef = useRef<string | null>(null);
  const nameRef = useRef(fields.name);
  nameRef.current = fields.name;

  const { data: categories = [] } = useQuery<LocationCategory[]>({
    queryKey: ['locationCategories'],
    queryFn: () => locationService.getCategories(),
    enabled: isOpen,
    staleTime: 5 * 60 * 1000,
  });

  // Start from the place being edited (or an empty form) each time the modal opens.
  useEffect(() => {
    if (isOpen) {
      setFields(fieldsFromPlace(place, initial));
      autoFilledNameRef.current = null;
    }
    // `initial` is read when the modal opens; a new object each render must not reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, place]);

  const set = <K extends keyof PlaceFields>(key: K, value: PlaceFields[K]) =>
    setFields((prev) => ({ ...prev, [key]: value }));

  const handleLocationSelect = (data: {
    name: string;
    address: string;
    countryCode?: string;
    city?: string;
    latitude: number;
    longitude: number;
  }) => {
    const currentName = nameRef.current;
    const replaceName = currentName.trim() === '' || currentName === autoFilledNameRef.current;
    if (replaceName) autoFilledNameRef.current = data.name;
    setFields((prev) => ({
      ...prev,
      name: replaceName ? data.name : prev.name,
      address: data.address,
      countryCode: data.countryCode,
      // A new pick brings its own city; without one the form keeps what is there.
      city: data.city ?? prev.city,
      latitude: data.latitude,
      longitude: data.longitude,
    }));
  };

  const save = async () => {
    const name = fields.name.trim();
    if (!name) {
      toast.error('Enter a name for the place');
      return;
    }
    try {
      let saved: Location;
      if (place) {
        saved = await locationService.updateLocation(place.id, {
          name,
          address: fields.address || undefined,
          countryCode: fields.countryCode,
          // null clears the city and has the server work it out from the address again.
          city: fields.city.trim() || null,
          latitude: fields.latitude,
          longitude: fields.longitude,
          categoryId: fields.categoryId ?? null,
          // null clears the hours, which also turns the OpenStreetMap lookup back on.
          openingHours: fields.openingHours.trim() || null,
          notes: fields.notes || undefined,
          isFavorite: fields.isFavorite,
          // Only a rating the user changed here (null clears it): the form may hold an older one
          // than the place has now, and saving must not put it back.
          ...(fields.rating !== (place.rating ?? null) ? { rating: fields.rating } : {}),
          excludeFromMap: fields.excludeFromMap,
        });
        toast.success('Place updated');
      } else {
        saved = await locationService.createLocation({
          tripId,
          name,
          address: fields.address || undefined,
          countryCode: fields.countryCode,
          city: fields.city.trim() || undefined,
          latitude: fields.latitude,
          longitude: fields.longitude,
          categoryId: fields.categoryId,
          openingHours: fields.openingHours.trim() || undefined,
          notes: fields.notes || undefined,
          rating: fields.rating,
          excludeFromMap: fields.excludeFromMap,
        });
        if (fields.isFavorite) {
          saved = await locationService.updateLocation(saved.id, { isFavorite: true });
        }
        toast.success('Place saved');
      }
      invalidatePlaces();
      onSaved?.(saved);
      onClose();
    } catch (error) {
      console.error('Failed to save place:', error);
      toast.error("Couldn't save the place. Try again.");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    return run(save);
  };

  return (
    <FormModal
      isOpen={isOpen}
      onClose={onClose}
      title={place ? 'Edit place' : 'Save a place'}
      icon="place"
      maxWidth="2xl"
      formId="place-form"
      footer={
        <FormModalFooter
          onCancel={onClose}
          formId="place-form"
          isSubmitting={isSubmitting}
          submitLabel="Save place"
          isEditMode
        />
      }
    >
      <form id="place-form" onSubmit={handleSubmit} className="space-y-6">
        <FormSection title="Find on the map" icon="map">
          <LocationSearchMap
            onLocationSelect={handleLocationSelect}
            initialPosition={
              fields.latitude && fields.longitude ? { lat: fields.latitude, lng: fields.longitude } : undefined
            }
          />
        </FormSection>

        <FormSection title="Place details" icon="place">
          <div>
            <label htmlFor="place-name" className="block text-sm font-medium text-charcoal dark:text-warm-gray mb-1">
              Name *
            </label>
            <input
              id="place-name"
              type="text"
              autoComplete="off"
              value={fields.name}
              onChange={(e) => set('name', e.target.value)}
              className="input"
              required
              placeholder="Eiffel Tower"
            />
          </div>

          <div>
            <label htmlFor="place-address" className="block text-sm font-medium text-charcoal dark:text-warm-gray mb-1">
              Address
            </label>
            <input
              id="place-address"
              type="text"
              autoComplete="off"
              value={fields.address}
              onChange={(e) => {
                set('address', e.target.value);
                // A hand-edited address no longer matches the geocoder's country.
                set('countryCode', undefined);
              }}
              className="input"
              placeholder="Paris, France"
            />
          </div>

          <div>
            <label htmlFor="place-city" className="block text-sm font-medium text-charcoal dark:text-warm-gray mb-1">
              City
            </label>
            <input
              id="place-city"
              type="text"
              autoComplete="off"
              value={fields.city}
              onChange={(e) => set('city', e.target.value)}
              className="input"
              placeholder="Paris"
              aria-describedby="place-city-help"
            />
            <p id="place-city-help" className="text-xs text-gray-500 dark:text-dusk-400 mt-1">
              Places are grouped by city. Leave it blank and we work it out from the address.
            </p>
          </div>

          {categories.length > 0 && (
            <div>
              <label htmlFor="place-category" className="block text-sm font-medium text-charcoal dark:text-warm-gray mb-1">
                Category
              </label>
              <select
                id="place-category"
                autoComplete="off"
                value={fields.categoryId ?? ''}
                onChange={(e) => set('categoryId', e.target.value ? parseInt(e.target.value, 10) : undefined)}
                className="input"
              >
                <option value="">No category</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.icon && `${cat.icon} `}
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="place-opening-hours" className="label">
              Opening hours
            </label>
            <input
              id="place-opening-hours"
              type="text"
              autoComplete="off"
              value={fields.openingHours}
              onChange={(e) => set('openingHours', e.target.value)}
              className="input"
              placeholder="Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su off"
              aria-describedby="place-opening-hours-help"
            />
            <p id="place-opening-hours-help" className="text-xs text-gray-500 dark:text-dusk-400 mt-1">
              Leave blank to pull the hours from OpenStreetMap. Use the OSM format, like{' '}
              <code className="font-mono">Mo-Fr 09:00-17:00; Su off</code> or <code className="font-mono">24/7</code>.
              Times are read in the place&apos;s own timezone.
            </p>
            {place?.openingHoursSource === 'osm' && (
              <p className="text-xs text-primary-700 dark:text-gold mt-1">
                These hours came from OpenStreetMap. Editing them marks them as yours, and they are not overwritten.
              </p>
            )}
          </div>

          <MarkdownEditor
            value={fields.notes}
            onChange={(val) => set('notes', val)}
            rows={2}
            placeholder="Notes about this place"
            label="Notes"
            compact
          />

          <div className="flex items-start gap-2">
            <input
              id="place-favorite"
              type="checkbox"
              checked={fields.isFavorite}
              onChange={(e) => set('isFavorite', e.target.checked)}
              className="mt-0.5 rounded border-gray-300 dark:border-dusk-700 text-primary-600 dark:text-gold"
            />
            <label htmlFor="place-favorite" className="text-sm font-medium text-charcoal dark:text-warm-gray">
              Favorite
            </label>
          </div>

          <div>
            <span id="place-rating-label" className="block text-sm font-medium text-charcoal dark:text-warm-gray mb-1">
              Rating
            </span>
            <div className="flex items-center gap-2">
              <StarRating
                value={fields.rating ?? 0}
                onChange={(value) => set('rating', value)}
                labelledBy="place-rating-label"
              />
              {fields.rating !== null && (
                <button
                  type="button"
                  onClick={() => set('rating', null)}
                  className="text-sm text-primary-700 dark:text-gold hover:underline"
                >
                  Clear rating
                </button>
              )}
            </div>
            <p className="text-xs text-gray-500 dark:text-dusk-400 mt-0.5">Everyone on this trip can see it. It never shows on the public page.</p>
          </div>

          <div className="flex items-start gap-2 p-3 bg-gray-50 dark:bg-dusk-700/50 rounded-lg">
            <input
              id="place-exclude-from-map"
              type="checkbox"
              checked={fields.excludeFromMap}
              onChange={(e) => set('excludeFromMap', e.target.checked)}
              className="mt-0.5 rounded border-gray-300 dark:border-dusk-700 text-primary-600 dark:text-gold"
            />
            <div>
              <label htmlFor="place-exclude-from-map" className="text-sm font-medium text-charcoal dark:text-warm-gray">
                Exclude from map
              </label>
              <p className="text-xs text-gray-500 dark:text-dusk-400 mt-0.5">
                Hide this place from trip maps, so a far-off spot like home does not zoom the map out.
              </p>
            </div>
          </div>
        </FormSection>
      </form>
    </FormModal>
  );
}
