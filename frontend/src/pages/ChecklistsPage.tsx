import { useEffect, useRef, useState } from 'react';
import { LIBRARY_BACK_LINK } from '../components/LibraryBackLink';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChecklistType } from '../types/checklist';
import checklistService from '../services/checklist.service';
import tripService from '../services/trip.service';
import { queryKeys } from '../lib/queryKeys';
import ChecklistSelectorModal from '../components/ChecklistSelectorModal';
import toast from 'react-hot-toast';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

// Import reusable components
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import Icon, { type IconName } from '../components/ui/Icon';

export default function ChecklistsPage() {
  const queryClient = useQueryClient();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newChecklistName, setNewChecklistName] = useState('');
  const [newChecklistDescription, setNewChecklistDescription] = useState('');
  const [newChecklistTripId, setNewChecklistTripId] = useState<number | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);
  const [isAutoChecking, setIsAutoChecking] = useState(false);
  const [showSelectorModal, setShowSelectorModal] = useState(false);
  const [selectorMode, setSelectorMode] = useState<'add' | 'remove'>('add');
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  const {
    data: checklists = [],
    isLoading,
    isError: checklistsError,
    errorUpdatedAt: checklistsErrorAt,
  } = useQuery({
    queryKey: queryKeys.checklists.all,
    queryFn: () => checklistService.getChecklists(),
  });

  const lastErrorAtRef = useRef(0);
  useEffect(() => {
    if (checklistsError && checklistsErrorAt > lastErrorAtRef.current) {
      lastErrorAtRef.current = checklistsErrorAt;
      toast.error("Couldn't load checklists. Try again.");
    }
  }, [checklistsError, checklistsErrorAt]);

  const { data: defaultChecklistsStatus = [] } = useQuery({
    queryKey: queryKeys.checklists.defaultsStatus(),
    queryFn: () => checklistService.getDefaultsStatus(),
  });

  const { data: tripsData } = useQuery({
    queryKey: queryKeys.trips.list({ limit: 1000, sort: 'title-asc' }),
    queryFn: () => tripService.getTrips({ limit: 1000, sort: 'title-asc' }),
  });
  const trips = tripsData?.trips ?? [];

  const invalidateChecklists = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.checklists.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.checklists.detailAll }),
    ]);

  const handleInitializeDefaults = async () => {
    const confirmed = await confirm({
      title: 'Add default checklists',
      message: 'Adds default checklists for airports, countries and cities.',
      confirmLabel: 'Add checklists',
      variant: 'info',
    });
    if (!confirmed) {
      return;
    }

    setIsInitializing(true);
    try {
      await checklistService.initializeDefaults();
      await invalidateChecklists();
      toast.success('Default checklists initialized');
    } catch (err) {
      console.error('Failed to initialize defaults:', err);
      toast.error("Couldn't add the default checklists. They may already exist.");
    } finally {
      setIsInitializing(false);
    }
  };

  const handleAutoCheck = async () => {
    setIsAutoChecking(true);
    try {
      const result = await checklistService.autoCheckFromTrips();
      await invalidateChecklists();
      let message = `Checked off ${result.updated} item${result.updated === 1 ? '' : 's'} from your trips.`;
      if (result.added > 0) {
        message += ` Added ${result.added} new airport${result.added === 1 ? '' : 's'} from your trips to the Airports list.`;
      }
      toast.success(message);
    } catch (err) {
      console.error('Failed to auto-check items:', err);
      toast.error("Couldn't auto-check items from trips. Try again.");
    } finally {
      setIsAutoChecking(false);
    }
  };

  const handleCreateChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChecklistName.trim()) return;

    try {
      await checklistService.createChecklist({
        name: newChecklistName,
        description: newChecklistDescription || null,
        type: 'custom',
        tripId: newChecklistTripId,
      });

      setNewChecklistName('');
      setNewChecklistDescription('');
      setNewChecklistTripId(null);
      setShowCreateForm(false);
      await invalidateChecklists();
    } catch (err) {
      console.error('Failed to create checklist:', err);
      toast.error("Couldn't create checklist. Try again.");
    }
  };

  const handleDeleteChecklist = async (id: number) => {
    const confirmed = await confirm({
      title: 'Delete checklist',
      message: 'This checklist and all its items are deleted. You can\'t undo this.',
      confirmLabel: 'Delete checklist',
      variant: 'danger',
    });
    if (!confirmed) {
      return;
    }

    try {
      await checklistService.deleteChecklist(id);
      await invalidateChecklists();
    } catch (err) {
      console.error('Failed to delete checklist:', err);
      toast.error("Couldn't delete checklist. Try again.");
    }
  };

  const handleOpenAddModal = () => {
    setSelectorMode('add');
    setShowSelectorModal(true);
  };

  const handleOpenRemoveModal = () => {
    setSelectorMode('remove');
    setShowSelectorModal(true);
  };

  const handleSelectorConfirm = async (selectedTypes: ChecklistType[]) => {
    if (selectorMode === 'add') {
      const result = await checklistService.addDefaults(selectedTypes);
      await invalidateChecklists();
      toast.success(`Added ${result.added} default checklists`);
    } else {
      const result = await checklistService.removeDefaultsByType(selectedTypes);
      await invalidateChecklists();
      toast.success(`Removed ${result.removed} default checklists`);
    }
  };

  const getChecklistIcon = (type: string): IconName => {
    switch (type) {
      case 'airports':
        return 'flight';
      case 'countries':
        return 'globe';
      case 'cities':
        return 'city';
      case 'us_states':
        return 'landmark';
      default:
        return 'checklist';
    }
  };

  // Build secondary actions for the header
  const secondaryActions = [];
  
  if (checklists.length === 0) {
    secondaryActions.push({
      label: isInitializing ? 'Initializing…' : 'Add all defaults',
      onClick: handleInitializeDefaults,
      disabled: isInitializing,
      variant: 'secondary' as const,
    });
  }
  
  if (defaultChecklistsStatus.some(c => !c.exists)) {
    secondaryActions.push({
      label: 'Add defaults',
      icon: 'add' as const,
      onClick: handleOpenAddModal,
      variant: 'secondary' as const,
    });
  }

  secondaryActions.push({
    label: isAutoChecking ? 'Syncing…' : 'Sync default lists from trips',
    onClick: handleAutoCheck,
    disabled: isAutoChecking || checklists.length === 0,
    variant: 'secondary' as const,
    title: 'Automatically check off airports, countries, cities, and states you\'ve visited based on your trip data',
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
          <LoadingSpinner.FullPage message="Loading checklists…" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <PageHeader
          title="Checklists"
          subtitle="Track your travel achievements"
          backLink={LIBRARY_BACK_LINK}
          size="compact"
          action={{
            label: showCreateForm ? 'Cancel' : 'Create custom list',
            icon: showCreateForm ? 'close' : 'add',
            onClick: () => setShowCreateForm(!showCreateForm),
          }}
          secondaryActions={secondaryActions}
        />

        {showCreateForm && (
          <div className="panel mb-6">
            <h2 className="font-display text-lg font-semibold text-charcoal dark:text-white mb-4">
              Create custom checklist
            </h2>
            <form onSubmit={handleCreateChecklist}>
              <div className="mb-4">
                <label htmlFor="checklist-name" className="label">
                  Name*
                </label>
                <input
                  id="checklist-name"
                  type="text"
                  value={newChecklistName}
                  onChange={(e) => setNewChecklistName(e.target.value)}
                  className="input"
                  placeholder="e.g., National Parks, UNESCO Sites"
                  required
                />
              </div>
              <div className="mb-4">
                <label htmlFor="checklist-description" className="label">
                  Description
                </label>
                <textarea
                  id="checklist-description"
                  value={newChecklistDescription}
                  onChange={(e) => setNewChecklistDescription(e.target.value)}
                  className="input"
                  rows={3}
                  placeholder="Optional description…"
                />
              </div>
              <div className="mb-4">
                <label htmlFor="checklist-trip-select" className="label">
                  Associate with trip (optional)
                </label>
                <select
                  id="checklist-trip-select"
                  value={newChecklistTripId ?? ''}
                  onChange={(e) => setNewChecklistTripId(e.target.value ? parseInt(e.target.value) : null)}
                  className="input"
                  aria-label="Associate with trip"
                >
                  <option value="">None (General checklist)</option>
                  {trips.map((trip) => (
                    <option key={trip.id} value={trip.id}>
                      {trip.title}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-slate dark:text-dusk-400 mt-1">
                  Link this checklist to a specific trip. It will appear in the trip header.
                </p>
              </div>
              <div className="flex gap-2">
                <button type="submit" className="btn btn-primary btn-sm">
                  Create checklist
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {checklists.length === 0 ? (
          <EmptyState
            icon="checklist"
            message="No checklists yet"
            subMessage="Add the default packing and pre-trip lists, or start one of your own."
            actionLabel={isInitializing ? 'Adding…' : 'Add default lists'}
            onAction={handleInitializeDefaults}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {checklists.map((checklist) => (
              <Link
                key={checklist.id}
                to={`/checklists/${checklist.id}`}
                className="panel block focus-ring transition-colors hover:border-primary-300 dark:hover:border-dusk-500"
              >
                <div>
                  <div className="flex justify-between items-start mb-4">
                    <div className="flex items-center gap-2">
                      <Icon name={getChecklistIcon(checklist.type)} size={28} />
                      <div>
                        <h3 className="font-display text-base font-semibold text-charcoal dark:text-white">
                          {checklist.name}
                        </h3>
                        {checklist.description && (
                          <p className="text-xs text-slate dark:text-dusk-400 mt-1">
                            {checklist.description}
                          </p>
                        )}
                      </div>
                    </div>
                    {!checklist.isDefault && (
                      <button
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleDeleteChecklist(checklist.id);
                        }}
                        className="btn-link-danger-sm min-w-[36px] justify-center"
                        title="Delete checklist"
                        aria-label="Delete checklist"
                      >
                        <Icon name="delete" size={18} />
                      </button>
                    )}
                  </div>

                  {checklist.stats && (
                    <div className="mt-4">
                      <div className="flex justify-between text-xs tabular-nums text-slate dark:text-dusk-400 mb-2">
                        <span>
                          {checklist.stats.checked} / {checklist.stats.total} completed
                        </span>
                        <span>{checklist.stats.percentage}%</span>
                      </div>
                      <div className="w-full bg-warm-gray dark:bg-dusk-700 rounded-full h-2">
                        {/* Dynamic progress width requires CSS variable - cannot be moved to static CSS */}
                        <div
                          className="bg-primary-600 dark:bg-gold h-2 rounded-full transition-[width] progress-bar"
                          style={{ '--progress-width': `${checklist.stats.percentage}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}

        {/* Remove Defaults button at bottom of page */}
        {checklists.some(c => c.isDefault) && (
          <div className="mt-8 pt-6 border-t border-warm-gray dark:border-dusk-700">
            <button
              onClick={handleOpenRemoveModal}
              className="btn-link-danger-sm"
            >
              Remove default checklists
            </button>
          </div>
        )}

        <ChecklistSelectorModal
          isOpen={showSelectorModal}
          onClose={() => setShowSelectorModal(false)}
          onConfirm={handleSelectorConfirm}
          availableChecklists={defaultChecklistsStatus}
          mode={selectorMode}
        />
        <ConfirmDialogComponent />
      </div>
    </div>
  );
}
