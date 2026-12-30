import { useState } from 'react';
import { LIBRARY_BACK_LINK } from '../components/LibraryBackLink';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import tripSeriesService from '../services/tripSeries.service';
import type { TripSeries } from '../types/tripSeries';
import { queryKeys } from '../lib/queryKeys';
import toast from 'react-hot-toast';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import FormModal from '../components/FormModal';
import FormModalFooter from '../components/shared/FormModalFooter';
import { useSubmitLock } from '../hooks/useSubmitLock';
import PageHeader from '../components/PageHeader';
import Icon from '../components/ui/Icon';

/**
 * Compute a date range string from a series' trips.
 */
function getSeriesDateRange(series: TripSeries): string {
  if (!series.trips || series.trips.length === 0) return 'No trips yet';

  const dates = series.trips
    .flatMap((t) => [t.startDate, t.endDate])
    .filter((d): d is string => d !== null)
    .map((d) => new Date(d).getTime())
    .filter((d) => !isNaN(d));

  if (dates.length === 0) return 'No dates set';

  const earliest = new Date(Math.min(...dates));
  const latest = new Date(Math.max(...dates));

  const format = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

  if (earliest.getTime() === latest.getTime()) return format(earliest);
  return `${format(earliest)} - ${format(latest)}`;
}

export default function TripSeriesListPage() {
  const queryClient = useQueryClient();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const { run } = useSubmitLock();

  const { data: seriesList = [], isLoading } = useQuery({
    queryKey: queryKeys.tripSeries.all,
    queryFn: () => tripSeriesService.getAll(),
  });

  const closeCreateModal = () => {
    setShowCreateModal(false);
    setNewName('');
    setNewDescription('');
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    return run(async () => {
      if (!newName.trim()) {
        toast.error('Name is required');
        return;
      }
      try {
        setCreating(true);
        await tripSeriesService.create({
          name: newName.trim(),
          description: newDescription.trim() || null,
        });
        await queryClient.invalidateQueries({ queryKey: queryKeys.tripSeries.all });
        closeCreateModal();
        toast.success('Series created');
      } catch {
        toast.error("Couldn't create series. Try again.");
      } finally {
        setCreating(false);
      }
    });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
          <LoadingSpinner.FullPage message="Loading trip series…" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <PageHeader
          title="Trip series"
          subtitle="Group related trips together into a series"
          backLink={LIBRARY_BACK_LINK}
          size="compact"
          action={{ label: 'Create series', icon: 'add', onClick: () => setShowCreateModal(true) }}
        />

        {/* Content */}
        {seriesList.length === 0 ? (
          <EmptyState
            icon="series"
            message="No trip series yet"
            subMessage="Create a series to group related trips together, like a multi-city tour or annual vacation tradition."
            actionLabel="Create series"
            onAction={() => setShowCreateModal(true)}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
            {seriesList.map((series) => (
              <Link
                key={series.id}
                to={`/trip-series/${series.id}`}
                className="panel focus-ring group transition-colors hover:border-primary-300 dark:hover:border-dusk-500"
              >
                <div>
                  {/* Series icon and name */}
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-10 h-10 rounded-lg bg-primary-100 dark:bg-navy-900 flex items-center justify-center flex-shrink-0">
                      <Icon name="series" size={24} className="text-primary-600 dark:text-gold" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-display font-semibold text-charcoal dark:text-white truncate">
                        {series.name}
                      </h3>
                      {series.description && (
                        <p className="text-xs text-slate dark:text-dusk-400 line-clamp-2 mt-0.5">
                          {series.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Stats */}
                  <div className="flex items-center gap-4 pt-3 border-t border-gray-200 dark:border-dusk-700">
                    <div className="flex items-center gap-1.5 text-xs tabular-nums text-slate dark:text-dusk-400">
                      <Icon name="globe" size={16} className="text-primary-600 dark:text-gold" />
                      <span>
                        {series._count?.trips ?? series.trips?.length ?? 0} trip{(series._count?.trips ?? series.trips?.length ?? 0) !== 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="text-xs tabular-nums text-slate dark:text-dusk-400">
                      {getSeriesDateRange(series)}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Create Series Modal */}
      <FormModal
        isOpen={showCreateModal}
        onClose={closeCreateModal}
        title="Create trip series"
        icon="series"
        maxWidth="lg"
        formId="trip-series-form"
        footer={
          <FormModalFooter
            onCancel={closeCreateModal}
            formId="trip-series-form"
            isSubmitting={creating}
            submitLabel="Create series"
            submittingLabel="Creating…"
          />
        }
      >
        <form id="trip-series-form" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="seriesName" className="label">
              Name *
            </label>
            <input
              type="text"
              id="seriesName"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="input"
              placeholder="e.g., European Adventure 2025"
              required
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="seriesDescription" className="label">
              Description
            </label>
            <textarea
              id="seriesDescription"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              className="input"
              rows={3}
              placeholder="Describe your trip series…"
            />
          </div>
        </form>
      </FormModal>
    </div>
  );
}
