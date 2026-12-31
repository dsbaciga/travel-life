import { useState, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import tripSeriesService from '../services/tripSeries.service';
import tripService from '../services/trip.service';
import type { TripSeriesTrip } from '../types/tripSeries';
import { queryKeys } from '../lib/queryKeys';
import toast from 'react-hot-toast';
import LoadingSpinner from '../components/LoadingSpinner';
import Breadcrumbs from '../components/Breadcrumbs';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { formatDate } from '../utils/dateFormat';
import Icon from '../components/ui/Icon';
import { getTripStatusRibbonColor } from '../utils/statusColors';

export default function TripSeriesPage() {
  const { id } = useParams();
  const seriesId = parseInt(id!);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  const [editingName, setEditingName] = useState(false);
  const [editingDescription, setEditingDescription] = useState(false);
  const [nameValue, setNameValue] = useState('');
  const [descriptionValue, setDescriptionValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [addingTrip, setAddingTrip] = useState(false);
  const [selectedTripToAdd, setSelectedTripToAdd] = useState<string>('');
  const [reordering, setReordering] = useState(false);

  const { data: series, isLoading } = useQuery({
    queryKey: queryKeys.tripSeries.detail(seriesId),
    queryFn: () => tripSeriesService.getById(seriesId),
    enabled: !!seriesId,
  });

  // Fetch all user trips to allow adding ones not in any series
  const { data: tripsData } = useQuery({
    queryKey: queryKeys.trips.list({ limit: 500 }),
    queryFn: () => tripService.getTrips({ limit: 500 }),
  });

  // Sorted trips in the series
  const sortedTrips = useMemo(() => {
    if (!series?.trips) return [];
    return [...series.trips].sort((a, b) => {
      const orderA = a.seriesOrder ?? 0;
      const orderB = b.seriesOrder ?? 0;
      return orderA - orderB;
    });
  }, [series?.trips]);

  // Available trips (not already in this series)
  const availableTrips = useMemo(() => {
    if (!tripsData?.trips) return [];
    const seriesTripIds = new Set(sortedTrips.map((t) => t.id));
    return tripsData.trips.filter((t) => !seriesTripIds.has(t.id));
  }, [tripsData?.trips, sortedTrips]);

  // Aggregate date range
  const dateRange = useMemo(() => {
    const dates = sortedTrips
      .flatMap((t) => [t.startDate, t.endDate])
      .filter((d): d is string => d !== null)
      .map((d) => new Date(d).getTime())
      .filter((d) => !isNaN(d));
    if (dates.length === 0) return null;
    const earliest = new Date(Math.min(...dates));
    const latest = new Date(Math.max(...dates));
    const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    return `${fmt(earliest)} - ${fmt(latest)}`;
  }, [sortedTrips]);

  const handleSaveName = async () => {
    if (!nameValue.trim()) {
      toast.error('Name is required');
      return;
    }
    try {
      setSaving(true);
      await tripSeriesService.update(seriesId, { name: nameValue.trim() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.tripSeries.detail(seriesId) });
      setEditingName(false);
      toast.success('Name updated');
    } catch {
      toast.error("Couldn't update name. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDescription = async () => {
    try {
      setSaving(true);
      await tripSeriesService.update(seriesId, { description: descriptionValue.trim() || null });
      await queryClient.invalidateQueries({ queryKey: queryKeys.tripSeries.detail(seriesId) });
      setEditingDescription(false);
      toast.success('Description updated');
    } catch {
      toast.error("Couldn't update description. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleMoveUp = async (index: number) => {
    if (index <= 0 || reordering) return;
    const newOrder = [...sortedTrips];
    [newOrder[index - 1], newOrder[index]] = [newOrder[index], newOrder[index - 1]];
    try {
      setReordering(true);
      await tripSeriesService.reorderTrips(seriesId, newOrder.map((t) => t.id));
      await queryClient.invalidateQueries({ queryKey: queryKeys.tripSeries.detail(seriesId) });
    } catch {
      toast.error("Couldn't reorder trips. Try again.");
    } finally {
      setReordering(false);
    }
  };

  const handleMoveDown = async (index: number) => {
    if (index >= sortedTrips.length - 1 || reordering) return;
    const newOrder = [...sortedTrips];
    [newOrder[index], newOrder[index + 1]] = [newOrder[index + 1], newOrder[index]];
    try {
      setReordering(true);
      await tripSeriesService.reorderTrips(seriesId, newOrder.map((t) => t.id));
      await queryClient.invalidateQueries({ queryKey: queryKeys.tripSeries.detail(seriesId) });
    } catch {
      toast.error("Couldn't reorder trips. Try again.");
    } finally {
      setReordering(false);
    }
  };

  const handleRemoveTrip = async (trip: TripSeriesTrip) => {
    const confirmed = await confirm({
      title: 'Remove from series',
      message: `Remove "${trip.title}" from this series? The trip itself is not deleted.`,
      confirmLabel: 'Remove from series',
      variant: 'danger',
    });
    if (!confirmed) return;
    try {
      await tripSeriesService.removeTrip(seriesId, trip.id);
      await queryClient.invalidateQueries({ queryKey: queryKeys.tripSeries.detail(seriesId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      toast.success('Trip removed from series');
    } catch {
      toast.error("Couldn't remove trip. Try again.");
    }
  };

  const handleAddTrip = async () => {
    if (!selectedTripToAdd) return;
    try {
      setAddingTrip(true);
      await tripSeriesService.addTrip(seriesId, parseInt(selectedTripToAdd));
      await queryClient.invalidateQueries({ queryKey: queryKeys.tripSeries.detail(seriesId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      setSelectedTripToAdd('');
      toast.success('Trip added to series');
    } catch {
      toast.error("Couldn't add trip. Try again.");
    } finally {
      setAddingTrip(false);
    }
  };

  const handleDeleteSeries = async () => {
    const confirmed = await confirm({
      title: 'Delete series',
      message: `Delete "${series?.name}"? All trips will be unlinked from this series but not deleted.`,
      confirmLabel: 'Delete series',
      variant: 'danger',
    });
    if (!confirmed) return;
    try {
      await tripSeriesService.delete(seriesId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.tripSeries.all });
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      toast.success('Series deleted');
      navigate('/trip-series');
    } catch {
      toast.error("Couldn't delete series. Try again.");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
          <LoadingSpinner.FullPage message="Loading series…" />
        </div>
      </div>
    );
  }

  if (!series) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
          <div className="text-center py-12">
            <p className="font-display text-lg font-semibold text-charcoal dark:text-white">Series not found</p>
            <Link to="/trip-series" className="btn btn-primary btn-sm mt-4 inline-flex">
              Back to series
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <ConfirmDialogComponent />
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <Breadcrumbs
          items={[
            { label: 'Trip series', href: '/trip-series' },
            { label: series.name },
          ]}
        />

        {/* Header */}
        <div className="panel mb-4">
          <div>
            {/* Name */}
            <div className="mb-4">
              {editingName ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <input
                    type="text"
                    value={nameValue}
                    onChange={(e) => setNameValue(e.target.value)}
                    className="input text-2xl font-display font-bold w-full sm:w-auto sm:flex-1 min-w-0"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveName();
                      if (e.key === 'Escape') setEditingName(false);
                    }}
                  />
                  <div className="flex gap-3">
                    <button onClick={handleSaveName} disabled={saving} className="btn btn-primary btn-sm">
                      {saving ? 'Saving…' : 'Save'}
                    </button>
                    <button onClick={() => setEditingName(false)} className="btn btn-secondary btn-sm">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <h1 className="min-w-0 break-words [overflow-wrap:anywhere] text-xl sm:text-2xl font-display font-semibold tracking-tight leading-tight text-charcoal dark:text-warm-gray">
                    <Icon name="series" size={28} className="mr-2 align-text-bottom" />
                    {series.name}
                  </h1>
                  <button
                    onClick={() => {
                      setNameValue(series.name);
                      setEditingName(true);
                    }}
                    className="focus-ring p-2 text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white transition-colors rounded-lg hover:bg-cream dark:hover:bg-navy-900"
                    title="Edit name"
                    aria-label="Edit series name"
                  >
                    <Icon name="edit" size={16} />
                  </button>
                </div>
              )}
            </div>

            {/* Description */}
            <div className="mb-4">
              {editingDescription ? (
                <div className="space-y-2">
                  <textarea
                    value={descriptionValue}
                    onChange={(e) => setDescriptionValue(e.target.value)}
                    className="input w-full"
                    rows={3}
                    placeholder="Describe your trip series…"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <button onClick={handleSaveDescription} disabled={saving} className="btn btn-primary btn-sm">
                      {saving ? 'Saving…' : 'Save'}
                    </button>
                    <button onClick={() => setEditingDescription(false)} className="btn btn-secondary btn-sm">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <p className="text-sm text-slate dark:text-dusk-400 flex-1 min-w-0 break-words [overflow-wrap:anywhere]">
                    {series.description || 'No description'}
                  </p>
                  <button
                    onClick={() => {
                      setDescriptionValue(series.description || '');
                      setEditingDescription(true);
                    }}
                    className="focus-ring p-2 text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white transition-colors rounded-lg hover:bg-cream dark:hover:bg-navy-900 flex-shrink-0"
                    title="Edit description"
                    aria-label="Edit series description"
                  >
                    <Icon name="edit" size={16} />
                  </button>
                </div>
              )}
            </div>

            {/* Stats bar */}
            <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums text-slate dark:text-dusk-400">
              <span>{sortedTrips.length} trip{sortedTrips.length !== 1 ? 's' : ''}</span>
              {dateRange && (
                <>
                  <span className="text-gray-300 dark:text-dusk-700" aria-hidden="true">|</span>
                  <span>{dateRange}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Trip List */}
        <div className="panel mb-4">
          <div className="mb-3">
            <h2 className="font-display text-lg font-semibold text-charcoal dark:text-white">
              Trips in series
            </h2>
          </div>

          {sortedTrips.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-sm text-slate dark:text-dusk-400">
                No trips in this series yet. Add trips below.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-200 dark:divide-dusk-700">
              {sortedTrips.map((trip, index) => (
                <li key={trip.id} className="py-3 flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 sm:gap-4">
                  {/* Order number */}
                  <div className="w-8 h-8 rounded-full bg-primary-50 dark:bg-gold/15 flex items-center justify-center text-sm font-semibold tabular-nums text-primary-700 dark:text-gold flex-shrink-0">
                    {index + 1}
                  </div>

                  {/* Trip info */}
                  <div className="flex-1 min-w-0">
                    <Link
                      to={`/trips/${trip.id}`}
                      className="focus-ring inline-block py-3 -my-3 text-base font-display font-semibold break-words [overflow-wrap:anywhere] text-charcoal dark:text-white hover:text-primary-700 dark:hover:text-gold transition-colors rounded"
                    >
                      {trip.tripTypeEmoji && <span className="mr-1">{trip.tripTypeEmoji}</span>}
                      {trip.title}
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                      <span className={`inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md ${getTripStatusRibbonColor(trip.status)}`}>
                        {trip.status}
                      </span>
                      <span className="text-xs tabular-nums text-slate dark:text-dusk-400 whitespace-nowrap">
                        {formatDate(trip.startDate, 'medium', 'No date')}
                        {trip.endDate && ` - ${formatDate(trip.endDate, 'medium', 'No date')}`}
                      </span>
                    </div>
                  </div>

                  {/* Row actions: own line below sm */}
                  <div className="flex w-full sm:w-auto items-center justify-end gap-1 sm:gap-4 flex-shrink-0">
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => handleMoveUp(index)}
                      disabled={index === 0}
                      className="focus-ring p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate dark:text-dusk-400 hover:bg-cream dark:hover:bg-navy-900 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      title="Move up"
                      aria-label={`Move ${trip.title} up`}
                    >
                      <Icon name="arrowUp" size={16} />
                    </button>
                    <button
                      onClick={() => handleMoveDown(index)}
                      disabled={index === sortedTrips.length - 1}
                      className="focus-ring p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate dark:text-dusk-400 hover:bg-cream dark:hover:bg-navy-900 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      title="Move down"
                      aria-label={`Move ${trip.title} down`}
                    >
                      <Icon name="arrowDown" size={16} />
                    </button>
                  </div>

                  {/* Remove button */}
                  <button
                    onClick={() => handleRemoveTrip(trip)}
                    className="focus-ring p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors flex-shrink-0"
                    title="Remove from series"
                    aria-label={`Remove ${trip.title} from series`}
                  >
                    <Icon name="close" size={16} />
                  </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Add Trip Section */}
        <div className="panel mb-4">
          <div className="mb-3">
            <h2 className="font-display text-lg font-semibold text-charcoal dark:text-white">
              Add trip to series
            </h2>
          </div>
          <div>
            {availableTrips.length === 0 ? (
              <p className="text-sm text-slate dark:text-dusk-400">
                All your trips are already in this series, or you have no other trips.{' '}
                <Link to="/trips/new" className="text-primary-700 dark:text-gold hover:underline">
                  Create a new trip
                </Link>
              </p>
            ) : (
              <div className="flex gap-3">
                <select
                  value={selectedTripToAdd}
                  onChange={(e) => setSelectedTripToAdd(e.target.value)}
                  className="input flex-1"
                >
                  <option value="">Select a trip to add…</option>
                  {availableTrips.map((t) => (
                    <option key={t.id} value={t.id.toString()}>
                      {t.title} ({t.status})
                    </option>
                  ))}
                </select>
                <button
                  onClick={handleAddTrip}
                  disabled={!selectedTripToAdd || addingTrip}
                  className="btn btn-primary btn-sm px-6"
                >
                  {addingTrip ? 'Adding…' : 'Add'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Danger Zone */}
        <div className="panel !border-red-200 dark:!border-red-900/50">
          <div className="mb-3">
            <h2 className="font-display text-lg font-semibold text-red-700 dark:text-red-300">
              Danger zone
            </h2>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-charcoal dark:text-warm-gray">Delete this series</p>
              <p className="text-xs text-slate dark:text-dusk-400">
                Trips will be unlinked but not deleted.
              </p>
            </div>
            <button
              onClick={handleDeleteSeries}
              className="btn btn-danger btn-sm"
            >
              Delete series
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
