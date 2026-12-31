import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapContainer, Marker, Popup, useMap } from 'react-leaflet';
import MarkerClusterGroup from '@changey/react-leaflet-markercluster';
import { LatLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import '../utils/mapUtils';
import toast from 'react-hot-toast';
import companionService from '../services/companion.service';
import { getApiErrorMessage } from '../lib/errors';
import { queryKeys } from '../lib/queryKeys';
import type {
  CompanionDossier,
  CompanionDossierPhoto,
  CompanionDossierPlace,
  CompanionDossierTopPlace,
} from '../types/companion';
import {
  getLocalThumbnailUrl,
  isImmichPhoto,
  useImmichThumbnail,
  useImmichThumbnailCache,
} from '../hooks/useImmichThumbnail';
import AppTileLayer from '../components/AppTileLayer';
import MapUnmountGuard from '../components/map/MapUnmountGuard';
import CompanionAvatar from '../components/CompanionAvatar';
import DietaryBadges from '../components/DietaryBadges';
import DietaryTagSelector from '../components/DietaryTagSelector';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import FormModal from '../components/FormModal';
import FormModalFooter from '../components/shared/FormModalFooter';
import { useSubmitLock } from '../hooks/useSubmitLock';
import Icon from '../components/ui/Icon';
import { StarRatingDisplay } from '../components/ui/StarRating';
import { getTripStatusColor } from '../utils/statusColors';
import { formatTripDates } from '../utils/dateFormat';

function resolvePhotoPath(photo: CompanionDossierPhoto): string | null {
  if (photo.thumbnailPath) return photo.thumbnailPath;
  if (photo.source === 'immich' && photo.immichAssetId) {
    return `/api/immich/assets/${photo.immichAssetId}/thumbnail`;
  }
  return photo.localPath;
}

function AtlasBoundsFitter({ places }: { places: CompanionDossierPlace[] }) {
  const map = useMap();
  const signature = places.map((p) => `${p.id}:${p.latitude},${p.longitude}`).join('|');

  useEffect(() => {
    if (places.length === 0) return;
    const isSingleSpot =
      places.length === 1 ||
      places.every(
        (p) => p.latitude === places[0].latitude && p.longitude === places[0].longitude
      );
    if (isSingleSpot) {
      map.setView?.([places[0].latitude, places[0].longitude], 11, { animate: false });
      return;
    }
    const bounds = new LatLngBounds(
      places.map((p) => [p.latitude, p.longitude] as [number, number])
    ).pad(0.2);
    map.fitBounds?.(bounds, { animate: false });
    // `places` is represented by `signature`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, signature]);

  return null;
}

function TripCoverThumb({
  url,
  source,
  title,
}: {
  url: string | null;
  source: string | null;
  title: string;
}) {
  const resolved = useImmichThumbnail(url, source);
  if (!resolved) {
    return (
      <div className="flex h-28 w-full items-center justify-center bg-primary-50 text-primary-500 dark:bg-dusk-800 dark:text-gold">
        <Icon name="globe" size={28} />
      </div>
    );
  }
  return (
    <img
      src={resolved}
      alt={title}
      loading="lazy"
      className="h-28 w-full object-cover"
    />
  );
}

export default function CompanionDossierPage() {
  const { id } = useParams<{ id: string }>();
  const companionId = Number(id);
  const validId = Number.isInteger(companionId) && companionId > 0;
  const queryClient = useQueryClient();

  const {
    data: dossier,
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery<CompanionDossier>({
    queryKey: queryKeys.companions.dossier(companionId),
    queryFn: () => companionService.getCompanionDossier(companionId),
    enabled: validId,
    // Trips and places change from many screens, so always check again on arrival.
    refetchOnMount: 'always',
  });

  // Dynamic document title matching the App.tsx convention once companion loads
  useEffect(() => {
    if (dossier?.companion.name) {
      document.title = `${dossier.companion.name} — Companions — Travel Life`;
    } else if (!validId || isError) {
      document.title = 'Companion — Travel Life';
    }
  }, [dossier?.companion.name, validId, isError]);

  // Authenticated cache for Immich photo strip thumbnails (ref avoids loadThumbnails re-trigger loop)
  const { loadThumbnails, getThumbnailUrl } = useImmichThumbnailCache();
  const loadThumbnailsRef = useRef(loadThumbnails);
  loadThumbnailsRef.current = loadThumbnails;

  useEffect(() => {
    const photos = dossier?.recentPhotos;
    if (!photos || photos.length === 0) return;
    const immichPhotos = photos
      .map((photo) => ({
        id: photo.id,
        thumbnailPath: resolvePhotoPath(photo),
        source: photo.source,
      }))
      .filter((p) => isImmichPhoto(p.thumbnailPath, p.source));

    if (immichPhotos.length > 0) {
      void loadThumbnailsRef.current(immichPhotos);
    }
  }, [dossier?.recentPhotos]);

  // Inline companion edit modal state
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editRelationship, setEditRelationship] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editDietary, setEditDietary] = useState<string[]>([]);
  const { isSubmitting: savingEdit, run: runSaveEdit } = useSubmitLock();

  const openEditModal = () => {
    if (!dossier) return;
    const c = dossier.companion;
    setEditName(c.name);
    setEditRelationship(c.relationship || '');
    setEditEmail(c.email || '');
    setEditPhone(c.phone || '');
    setEditNotes(c.notes || '');
    setEditDietary(c.dietaryPreferences || []);
    setEditOpen(true);
  };

  const handleSaveEdit = (event: FormEvent) => {
    event.preventDefault();
    if (!dossier || !editName.trim()) return;
    return runSaveEdit(() => saveEdit(dossier.companion.id));
  };

  const saveEdit = async (companionIdToSave: number) => {
    try {
      await companionService.updateCompanion(companionIdToSave, {
        name: editName.trim(),
        relationship: editRelationship.trim() || null,
        email: editEmail.trim() || null,
        phone: editPhone.trim() || null,
        notes: editNotes.trim() || null,
        dietaryPreferences: editDietary,
      });
      toast.success('Companion updated');
      setEditOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.companions.dossierAll }),
        queryClient.invalidateQueries({ queryKey: queryKeys.companions.all }),
      ]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't update companion. Try again."));
    }
  };

  const topPlaces = useMemo<CompanionDossierTopPlace[]>(() => {
    if (!dossier) return [];
    if (dossier.topPlaces) return dossier.topPlaces.slice(0, 12);
    return (dossier.places ?? [])
      .filter(
        (p): p is CompanionDossierPlace & { rating: number } =>
          p.rating != null && p.rating >= 4
      )
      .slice(0, 12);
  }, [dossier]);

  const mapBounds = useMemo(() => {
    const places = dossier?.places ?? [];
    if (places.length <= 1) return null;
    const isSingleSpot = places.every(
      (p) => p.latitude === places[0].latitude && p.longitude === places[0].longitude
    );
    if (isSingleSpot) return null;
    return new LatLngBounds(
      places.map((p) => [p.latitude, p.longitude] as [number, number])
    ).pad(0.2);
  }, [dossier?.places]);

  if (!validId) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900 px-4 py-12">
        <div className="max-w-3xl mx-auto">
          <EmptyState
            icon="users"
            message="Companion not found"
            subMessage="That companion link doesn't look right."
          />
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900 px-4 py-12">
        <LoadingSpinner.FullPage message="Loading travel dossier…" />
      </div>
    );
  }

  // A failed background refetch keeps showing the data we already have.
  if (!dossier) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900 px-4 py-12">
        <div className="max-w-3xl mx-auto space-y-4">
          <Link
            to="/companions"
            className="focus-ring inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline dark:text-gold"
          >
            <Icon name="back" size={16} />
            Back to companions
          </Link>
          <EmptyState
            icon="users"
            message="Couldn't load this dossier"
            subMessage="Check your connection and try again. If it keeps failing, the companion may have been removed."
            actionLabel={isRefetching ? 'Trying again…' : 'Try again'}
            onAction={() => void refetch()}
          />
        </div>
      </div>
    );
  }

  const { companion, stats, trips, places, topMeals, recentPhotos } = dossier;
  const planTripHref = `/trips/new?companionId=${companion.id}`;

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
        {/* Back breadcrumb */}
        <div>
          <Link
            to="/companions"
            className="focus-ring inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-primary-600 hover:underline dark:text-gold"
          >
            <Icon name="back" size={16} />
            All companions
          </Link>
        </div>

        {/* Header */}
        <header className="rounded-2xl border border-primary-100 bg-white p-5 sm:p-6 shadow-sm dark:border-dusk-700 dark:bg-navy-800">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4 min-w-0">
              <CompanionAvatar companion={companion} size="lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-charcoal dark:text-white break-words">
                    {companion.name}
                  </h1>
                  {companion.relationship && (
                    <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700 dark:bg-dusk-700 dark:text-dusk-200">
                      {companion.relationship}
                    </span>
                  )}
                  {companion.isMyself && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-gold/20 dark:text-gold">
                      You
                    </span>
                  )}
                </div>

                {companion.dietaryPreferences && companion.dietaryPreferences.length > 0 && (
                  <DietaryBadges tags={companion.dietaryPreferences} maxDisplay={companion.dietaryPreferences.length} />
                )}

                {(companion.email || companion.phone) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate dark:text-dusk-300">
                    {companion.email && <span>{companion.email}</span>}
                    {companion.phone && <span>{companion.phone}</span>}
                  </div>
                )}

                {companion.notes && (
                  <p className="text-sm text-slate dark:text-dusk-300 max-w-2xl whitespace-pre-line">
                    {companion.notes}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openEditModal}
                className="btn btn-secondary btn-sm"
              >
                <Icon name="edit" size={16} />
                Edit
              </button>
              {!companion.isMyself && (
                <Link to={planTripHref} className="btn btn-primary btn-sm">
                  <Icon name="add" size={16} />
                  Plan a trip together
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Stats Strip */}
        <section
          aria-label="Shared travel summary"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
        >
          <div className="rounded-xl border border-primary-100 bg-white p-4 dark:border-dusk-700 dark:bg-navy-800">
            <div className="text-xs font-medium text-slate dark:text-dusk-400">Shared trips</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums text-charcoal dark:text-white">
              {stats.tripCount}
            </div>
            {stats.completedTripCount > 0 && (
              <div className="mt-0.5 text-xs text-slate dark:text-dusk-400">
                {stats.completedTripCount} completed
              </div>
            )}
          </div>
          <div className="rounded-xl border border-primary-100 bg-white p-4 dark:border-dusk-700 dark:bg-navy-800">
            <div className="text-xs font-medium text-slate dark:text-dusk-400">Days together</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums text-charcoal dark:text-white">
              {stats.totalDays}
            </div>
          </div>
          <div className="rounded-xl border border-primary-100 bg-white p-4 dark:border-dusk-700 dark:bg-navy-800">
            <div className="text-xs font-medium text-slate dark:text-dusk-400">Countries</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums text-charcoal dark:text-white">
              {stats.countryCount}
            </div>
          </div>
          <div className="rounded-xl border border-primary-100 bg-white p-4 dark:border-dusk-700 dark:bg-navy-800">
            <div className="text-xs font-medium text-slate dark:text-dusk-400">Cities</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums text-charcoal dark:text-white">
              {stats.cityCount}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-xl border border-primary-100 bg-white p-4 dark:border-dusk-700 dark:bg-navy-800">
            <div className="text-xs font-medium text-slate dark:text-dusk-400">Places visited</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums text-charcoal dark:text-white">
              {stats.placeCount}
            </div>
          </div>
        </section>

        {stats.tripCount > 0 && stats.totalDays === 0 && (
          <p className="-mt-3 text-xs text-slate dark:text-dusk-400">
            Days, countries, cities, and places fill in once a shared trip is under way.
          </p>
        )}

        {trips.length === 0 ? (
          <EmptyState
            icon="globe"
            message={`No trips with ${companion.name} yet`}
            subMessage={
              companion.isMyself
                ? 'Your trips will gather here as you create them.'
                : 'Start planning an adventure together and your shared atlas, favorites, and photos will gather here.'
            }
            {...(companion.isMyself
              ? {}
              : { actionLabel: 'Plan a trip together', actionHref: planTripHref })}
          />
        ) : (
          <>
            {/* Shared Atlas Map */}
            {places.length > 0 && (
              <section aria-label="Shared atlas map" className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-charcoal dark:text-white">
                    Your atlas together
                  </h2>
                  <span className="text-xs text-slate dark:text-dusk-400">
                    {places.length} {places.length === 1 ? 'mapped place' : 'mapped places'}
                  </span>
                </div>
                <div className="h-[320px] sm:h-[380px] overflow-hidden rounded-2xl border border-primary-100 shadow-sm dark:border-dusk-700 relative z-0">
                  <MapContainer
                    key={companion.id}
                    {...(mapBounds
                      ? { bounds: mapBounds }
                      : { center: [places[0].latitude, places[0].longitude] as [number, number], zoom: 11 })}
                    scrollWheelZoom={false}
                    style={{ height: '100%', width: '100%' }}
                    className="z-0"
                  >
                    <AppTileLayer />
                    <MapUnmountGuard />
                    <AtlasBoundsFitter places={places} />
                    <MarkerClusterGroup chunkedLoading>
                      {places.map((place) => (
                        <Marker
                          key={place.id}
                          position={[place.latitude, place.longitude]}
                        >
                          <Popup>
                            <div className="text-sm space-y-1">
                              <div className="font-semibold text-charcoal">{place.name}</div>
                              {place.city && (
                                <div className="text-xs text-gray-500">{place.city}</div>
                              )}
                              <Link
                                to={`/trips/${place.tripId}`}
                                className="inline-block text-xs font-medium text-primary-600 hover:underline"
                              >
                                {place.tripTitle} →
                              </Link>
                            </div>
                          </Popup>
                        </Marker>
                      ))}
                    </MarkerClusterGroup>
                  </MapContainer>
                </div>
              </section>
            )}

            {/* Shared Trips Timeline */}
            <section aria-label="Shared trips" className="space-y-3">
              <h2 className="font-display text-lg font-bold text-charcoal dark:text-white">
                Trips together
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {trips.map((trip) => (
                  <Link
                    key={trip.id}
                    to={`/trips/${trip.id}`}
                    className="focus-ring group overflow-hidden rounded-2xl border border-primary-100 bg-white shadow-sm transition-all hover:border-primary-300 hover:shadow-md dark:border-dusk-700 dark:bg-navy-800 dark:hover:border-gold/50"
                  >
                    <TripCoverThumb
                      url={trip.coverPhotoUrl}
                      source={trip.coverPhotoSource}
                      title={trip.title}
                    />
                    <div className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display font-semibold text-base text-charcoal group-hover:text-primary-700 dark:text-white dark:group-hover:text-gold line-clamp-1">
                          {trip.tripTypeEmoji ? `${trip.tripTypeEmoji} ` : ''}
                          {trip.title}
                        </h3>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${getTripStatusColor(trip.status)}`}
                        >
                          {trip.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate dark:text-dusk-400 tabular-nums">
                        {formatTripDates(trip.startDate, trip.endDate)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>

            {/* Shared Favorites: Top-Rated Places & Favorite Meals */}
            {(topPlaces.length > 0 || topMeals.length > 0) && (
              <section
                aria-label="Shared favorites"
                className="grid grid-cols-1 lg:grid-cols-2 gap-6"
              >
                {/* Top-Rated Places */}
                <div className="rounded-2xl border border-primary-100 bg-white p-5 dark:border-dusk-700 dark:bg-navy-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-charcoal dark:text-white">
                      Top-rated places
                    </h2>
                    <span className="text-xs text-slate dark:text-dusk-400">4–5★ spots</span>
                  </div>
                  {topPlaces.length > 0 ? (
                    <ul className="divide-y divide-gray-100 dark:divide-dusk-700">
                      {topPlaces.map((place) => (
                        <li key={place.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-medium text-sm text-charcoal dark:text-white truncate">
                              {place.name}
                            </div>
                            <div className="text-xs text-slate dark:text-dusk-400 truncate">
                              {[place.city, place.tripTitle].filter(Boolean).join(' · ')}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {place.rating != null && <StarRatingDisplay value={place.rating} />}
                            <Link
                              to={`/trips/${place.tripId}`}
                              className="text-xs font-medium text-primary-600 hover:underline dark:text-gold"
                            >
                              Trip
                            </Link>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate dark:text-dusk-400">
                      Rate shared stops 4 or 5 stars to collect your favorites here.
                    </p>
                  )}
                </div>

                {/* Favorite Meals / Order Again */}
                <div className="rounded-2xl border border-primary-100 bg-white p-5 dark:border-dusk-700 dark:bg-navy-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-charcoal dark:text-white">
                      Favorite meals
                    </h2>
                    <span className="text-xs text-slate dark:text-dusk-400">
                      {stats.mealCount} logged together
                    </span>
                  </div>
                  {topMeals.length > 0 ? (
                    <ul className="divide-y divide-gray-100 dark:divide-dusk-700">
                      {topMeals.map((meal) => (
                        <li key={meal.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm text-charcoal dark:text-white truncate">
                                {meal.dish}
                              </span>
                              {meal.orderAgain && (
                                <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200 dark:bg-gold/15 dark:text-gold dark:border-gold/30">
                                  Order again
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate dark:text-dusk-400 truncate">
                              {[meal.restaurantName, meal.tripTitle].filter(Boolean).join(' · ')}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {meal.rating != null && <StarRatingDisplay value={meal.rating} />}
                            <Link
                              to={`/trips/${meal.tripId}`}
                              className="text-xs font-medium text-primary-600 hover:underline dark:text-gold"
                            >
                              Trip
                            </Link>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate dark:text-dusk-400">
                      Star dishes or mark them &ldquo;Order again&rdquo; to remember the best meals together.
                    </p>
                  )}
                </div>
              </section>
            )}

            {/* Shared Photos Strip */}
            {recentPhotos.length > 0 && (
              <section aria-label="Shared photos" className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-charcoal dark:text-white">
                    Shared photos
                  </h2>
                  <span className="text-xs text-slate dark:text-dusk-400">
                    {stats.photoCount} {stats.photoCount === 1 ? 'photo' : 'photos'} total
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                  {recentPhotos.map((photo) => {
                    const rawPath = resolvePhotoPath(photo);
                    const imgUrl =
                      getLocalThumbnailUrl(rawPath, photo.source) || getThumbnailUrl(photo.id);
                    return (
                      <Link
                        key={photo.id}
                        to={`/trips/${photo.tripId}?view=photos&photo=${photo.id}`}
                        aria-label={
                          photo.caption
                            ? `View photo: ${photo.caption}`
                            : `View photo from ${photo.tripTitle}`
                        }
                        className="focus-ring group relative aspect-square overflow-hidden rounded-xl border border-primary-100 bg-gray-100 dark:border-dusk-700 dark:bg-dusk-800"
                      >
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={photo.caption || photo.tripTitle}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate dark:text-dusk-400">
                            <Icon name="camera" size={20} />
                          </div>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {/* Inline Edit Companion Modal */}
      <FormModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit companion"
        maxWidth="lg"
        formId="dossier-companion-edit-form"
        footer={
          <FormModalFooter
            onCancel={() => setEditOpen(false)}
            formId="dossier-companion-edit-form"
            submitLabel="Update companion"
            isEditMode
            isSubmitting={savingEdit}
          />
        }
      >
        <form id="dossier-companion-edit-form" onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label htmlFor="dossier-companion-name" className="label">
              Name *
            </label>
            <input
              id="dossier-companion-name"
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="input"
              maxLength={100}
              required
            />
          </div>
          <div>
            <label htmlFor="dossier-companion-relationship" className="label">
              Relationship
            </label>
            <input
              id="dossier-companion-relationship"
              type="text"
              value={editRelationship}
              onChange={(e) => setEditRelationship(e.target.value)}
              className="input"
              placeholder="Partner, friend, sibling…"
              maxLength={255}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="dossier-companion-email" className="label">
                Email
              </label>
              <input
                id="dossier-companion-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="dossier-companion-phone" className="label">
                Phone
              </label>
              <input
                id="dossier-companion-phone"
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="input"
                maxLength={20}
              />
            </div>
          </div>
          <div>
            <label htmlFor="dossier-companion-notes" className="label">
              Notes
            </label>
            <textarea
              id="dossier-companion-notes"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className="input"
              rows={3}
              maxLength={1000}
            />
          </div>
          <div>
            <label htmlFor="dossier-companion-dietary" className="label">
              Dietary preferences
            </label>
            <DietaryTagSelector
              id="dossier-companion-dietary"
              selectedTags={editDietary}
              onChange={setEditDietary}
              compact
            />
          </div>
        </form>
      </FormModal>
    </div>
  );
}
