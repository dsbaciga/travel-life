import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import activityService from '../../services/activity.service';
import immichService from '../../services/immich.service';
import tripService from '../../services/trip.service';
import { MAX_FOOD_PHOTOS } from '../../types/foodLog';
import type { Activity } from '../../types/activity';
import type { MealPhotosDraft } from '../../hooks/useMealPhotos';
import { foodPhotoThumbPath, immichThumbPath } from '../../utils/foodLogPhotos';
import FoodLogThumb from '../FoodLogThumb';
import ImmichBrowser from '../ImmichBrowser';
import Icon from '../ui/Icon';

const labelClass = 'label text-xs mb-1';
const removeButtonClass =
  "touch-compact absolute -right-2 -top-2 flex h-6 w-6 min-h-0 min-w-0 items-center justify-center rounded-full bg-red-600 text-white shadow before:absolute before:-inset-2 before:content-['']";
const stagedThumbClass =
  'h-16 w-16 rounded-lg object-cover border-2 border-dashed border-primary-500/50 dark:border-gold/50';

/**
 * The dining stop (an activity) a meal belongs to. Picking one hands the activity back so the
 * caller can fill in the restaurant and place, as the full form does. Left out when the trip has
 * no activities.
 */
export function MealActivityField({
  id,
  tripId,
  value,
  onChange,
  labelClassName = labelClass,
}: {
  id: string;
  tripId: number;
  value: number | null;
  onChange: (activity: Activity | null) => void;
  labelClassName?: string;
}) {
  const { data: activities = [] } = useQuery({
    queryKey: ['activities', tripId],
    queryFn: () => activityService.getActivitiesByTrip(tripId),
  });
  if (activities.length === 0) return null;
  return (
    <div>
      <label htmlFor={id} className={labelClassName}>
        Dining stop (optional)
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(e) => onChange(activities.find((activity) => String(activity.id) === e.target.value) ?? null)}
        className="input w-full text-sm"
      >
        <option value="">Not linked</option>
        {activities.map((activity) => (
          <option key={activity.id} value={activity.id}>
            {activity.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The dining stop a meal belongs to, as a row of the Details panel's list. */
export function MealDiningStopRow({ tripId, activityId }: { tripId: number; activityId: number }) {
  const { data: activities = [] } = useQuery({
    queryKey: ['activities', tripId],
    queryFn: () => activityService.getActivitiesByTrip(tripId),
  });
  const stop = activities.find((activity) => activity.id === activityId);
  if (!stop) return null;
  return (
    <div className="col-span-2">
      <dt className="text-slate dark:text-dusk-400">Dining stop</dt>
      <dd className="mt-0.5 font-semibold text-charcoal dark:text-white">{stop.name}</dd>
    </div>
  );
}

/**
 * Photos of a meal: upload, pick from Immich (when it is set up), remove. Changes are staged in
 * `photos` and applied when the meal is saved. The Immich browser sits in a portal so none of its
 * buttons can submit the form this field lives in.
 */
export function MealPhotosField({
  idPrefix,
  tripId,
  photos,
  disabled = false,
}: {
  idPrefix: string;
  tripId: number;
  photos: MealPhotosDraft;
  disabled?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [browsing, setBrowsing] = useState(false);
  const { data: immichSettings } = useQuery({
    queryKey: ['immich', 'settings'],
    queryFn: () => immichService.getSettings(),
    staleTime: 5 * 60 * 1000,
  });
  const immichConfigured = immichSettings?.immichConfigured === true;
  // The trip's dates narrow the Immich browser to the trip. Only read once it is opened.
  const { data: trip } = useQuery({
    queryKey: ['trip', tripId],
    queryFn: () => tripService.getTripById(tripId),
    enabled: browsing,
  });

  // Object URLs for the files not yet uploaded; revoked when the selection changes.
  const previews = useMemo(
    () => photos.newFiles.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [photos.newFiles]
  );
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  const full = photos.slotsLeft <= 0 || disabled;
  const labelId = `${idPrefix}-photos-label`;

  return (
    <div>
      <span className={labelClass} id={labelId}>
        Photos (optional)
      </span>
      {photos.count > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-labelledby={labelId}>
          {photos.kept.map((photo) => {
            const thumb = foodPhotoThumbPath(photo);
            return (
              <li key={`photo-${photo.id}`} className="relative">
                {thumb ? (
                  <div className="h-16 w-16 overflow-hidden rounded-lg">
                    <FoodLogThumb thumbnailPath={thumb} source={photo.source} alt={photo.caption || 'Attached photo'} />
                  </div>
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-gray-200 text-xs text-slate dark:border-dusk-700 dark:text-dusk-400">
                    Photo
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => photos.removeKept(photo.id)}
                  className={removeButtonClass}
                  aria-label="Remove photo"
                >
                  <Icon name="close" size={14} />
                </button>
              </li>
            );
          })}
          {previews.map(({ file, url }) => (
            <li key={`new-${file.name}-${file.size}-${file.lastModified}`} className="relative">
              <img src={url} alt={`Staged upload ${file.name}`} className={stagedThumbClass} />
              <button
                type="button"
                onClick={() => photos.removeFile(file)}
                className={removeButtonClass}
                aria-label={`Remove ${file.name}`}
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
          {photos.immichAssets.map((asset) => (
            <li key={`immich-${asset.id}`} className="relative">
              <div className="h-16 w-16 overflow-hidden rounded-lg">
                <FoodLogThumb
                  thumbnailPath={immichThumbPath(asset.id)}
                  source="immich"
                  alt={`Immich photo ${asset.originalFileName}`}
                  className={stagedThumbClass}
                />
              </div>
              <button
                type="button"
                onClick={() => photos.removeImmich(asset.id)}
                className={removeButtonClass}
                aria-label={`Remove ${asset.originalFileName}`}
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        data-testid={`${idPrefix}-photo-input`}
        aria-labelledby={labelId}
        tabIndex={-1}
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          // Reset so choosing the same file again still fires onChange.
          e.target.value = '';
          photos.addFiles(picked);
        }}
        disabled={full}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileInputRef.current?.click()} disabled={full}>
          {photos.count > 0 ? 'Add more photos' : 'Add photos'}
        </button>
        {immichConfigured && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBrowsing(true)} disabled={full}>
            Add from Immich
          </button>
        )}
        <span className="text-xs text-slate dark:text-dusk-400">
          {photos.count}/{MAX_FOOD_PHOTOS}
        </span>
      </div>
      {browsing &&
        createPortal(
          <ImmichBrowser
            imagesOnly
            onSelect={async (assets) => {
              photos.addImmich(assets);
              setBrowsing(false);
            }}
            onClose={() => setBrowsing(false)}
            tripStartDate={trip?.startDate ?? undefined}
            tripEndDate={trip?.endDate ?? undefined}
            excludeAssetIds={photos.takenAssetIds}
          />,
          document.body
        )}
    </div>
  );
}
