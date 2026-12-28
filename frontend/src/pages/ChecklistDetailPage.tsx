import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import type { ChecklistItem } from "../types/checklist";
import checklistService from "../services/checklist.service";
import { queryKeys } from "../lib/queryKeys";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import Breadcrumbs from "../components/Breadcrumbs";
import AirportSearchInput from "../components/AirportSearchInput";
import Icon from '../components/ui/Icon';
import LoadingSpinner from "../components/LoadingSpinner";
import EmptyState from "../components/EmptyState";

export default function ChecklistDetailPage() {
  const { id } = useParams<{ id: string }>();
  const checklistId = id ? parseInt(id, 10) : NaN;
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [showAddForm, setShowAddForm] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [newItemDescription, setNewItemDescription] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [checklistName, setChecklistName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const {
    data: checklist = null,
    isLoading,
    isError: checklistError,
    errorUpdatedAt: checklistErrorAt,
  } = useQuery({
    queryKey: queryKeys.checklists.detail(checklistId),
    queryFn: () => checklistService.getChecklistById(checklistId),
    enabled: Number.isFinite(checklistId),
  });

  const lastErrorAtRef = useRef(0);
  useEffect(() => {
    if (checklistError && checklistErrorAt > lastErrorAtRef.current) {
      lastErrorAtRef.current = checklistErrorAt;
      toast.error("Couldn't load checklist. Try again.");
    }
  }, [checklistError, checklistErrorAt]);

  const invalidateChecklist = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.checklists.detail(checklistId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.checklists.all }),
    ]);
  }, [queryClient, checklistId]);

  const handleToggleItem = async (item: ChecklistItem) => {
    try {
      await checklistService.updateChecklistItem(item.id, {
        isChecked: !item.isChecked,
      });
      await invalidateChecklist();
    } catch (err) {
      console.error("Failed to update item:", err);
      toast.error("Couldn't update item. Try again.");
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(checklistId) || !newItemName.trim()) return;

    try {
      await checklistService.addChecklistItem(checklistId, {
        name: newItemName,
        description: newItemDescription || null,
      });

      setNewItemName("");
      setNewItemDescription("");
      setShowAddForm(false);
      await invalidateChecklist();
    } catch (err) {
      console.error("Failed to add item:", err);
      toast.error("Couldn't add item. Try again.");
    }
  };

  const handleDeleteItem = async (itemId: number) => {
    const confirmed = await confirm({
      title: "Delete item",
      message: "This item comes off the checklist.",
      confirmLabel: "Delete item",
      variant: "danger",
    });
    if (!confirmed) {
      return;
    }

    try {
      await checklistService.deleteChecklistItem(itemId);
      await invalidateChecklist();
    } catch (err) {
      console.error("Failed to delete item:", err);
      toast.error("Couldn't delete item. Try again.");
    }
  };

  const handleSaveName = async () => {
    if (!Number.isFinite(checklistId) || !checklistName.trim()) return;

    try {
      await checklistService.updateChecklist(checklistId, {
        name: checklistName,
      });
      setEditingName(false);
      await invalidateChecklist();
    } catch (err) {
      console.error("Failed to update checklist name:", err);
      toast.error("Couldn't update checklist name. Try again.");
    }
  };

  const getFilteredItems = () => {
    if (!checklist) return { unchecked: [], checked: [] };

    let items = checklist.items;

    // Filter by search query
    if (searchQuery) {
      items = items.filter(
        (item) =>
          item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.description?.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    // Separate into unchecked and checked
    const unchecked = items.filter((item) => !item.isChecked);
    const checked = items.filter((item) => item.isChecked);

    return { unchecked, checked };
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
          <LoadingSpinner.FullPage message="Loading checklist…" />
        </div>
      </div>
    );
  }

  if (!checklist) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
          <EmptyState
            icon="checklist"
            message="We can't find that checklist"
            subMessage="It may have been deleted."
            actionLabel="Back to checklists"
            actionHref="/checklists"
          />
        </div>
      </div>
    );
  }

  const { unchecked, checked } = getFilteredItems();

  // Airports checklists use a dedicated airport picker instead of the generic
  // name/description form, so added airports carry proper `code` metadata.
  const isAirports = checklist.type === "airports";
  const existingAirportCodes = new Set(
    checklist.items
      .map((item) => {
        const meta = item.metadata;
        return meta && typeof meta.code === "string"
          ? meta.code.toUpperCase()
          : null;
      })
      .filter((code): code is string => code !== null)
  );

  const renderItem = (item: ChecklistItem, isChecked: boolean) => (
    <div
      key={item.id}
      className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${
        isChecked
          ? "border-primary-500/30 bg-primary-50 hover:border-primary-500/50 dark:border-gold/30 dark:bg-gold/10 dark:hover:border-gold/50"
          : "border-gray-200 bg-white hover:border-primary-300 dark:border-dusk-700 dark:bg-navy-800 dark:hover:border-dusk-500"
      }`}
    >
      <input
        type="checkbox"
        checked={item.isChecked}
        onChange={() => handleToggleItem(item)}
        className="focus-ring w-5 h-5 text-primary-600 rounded mt-0.5"
        aria-label={`Toggle ${item.name}`}
      />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-charcoal dark:text-warm-gray break-words [overflow-wrap:anywhere]">
          {item.name}
        </div>
        {item.description && (
          <div className="text-xs text-slate dark:text-dusk-400 mt-1 break-words [overflow-wrap:anywhere]">
            {item.description}
          </div>
        )}
        {item.checkedAt && (
          <div className="text-xs tabular-nums text-slate dark:text-dusk-400 mt-1">
            Checked: {new Date(item.checkedAt).toLocaleDateString()}
          </div>
        )}
      </div>
      {!item.isDefault && (
        <button
          onClick={() => handleDeleteItem(item.id)}
          className="btn-link-danger-sm min-w-[36px] flex-shrink-0 justify-center"
          title="Delete item"
          aria-label="Delete item"
        >
          <Icon name="delete" size={18} />
        </button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <div className="mb-6">
          <Breadcrumbs
            items={[
              { label: 'Checklists', href: '/checklists' },
              { label: checklist?.name || 'Checklist' }
            ]}
          />

          <div className="flex justify-between items-start gap-2">
            <div className="flex-1 min-w-0">
              {editingName ? (
                <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                  <input
                    type="text"
                    value={checklistName}
                    onChange={(e) => setChecklistName(e.target.value)}
                    className="input text-xl sm:text-2xl font-semibold sm:flex-1 min-w-0"
                    autoFocus
                    aria-label="Checklist name"
                    placeholder="Enter checklist name"
                  />
                  <div className="flex gap-2 [&>button]:flex-1 sm:[&>button]:flex-none">
                    <button onClick={handleSaveName} className="btn btn-primary btn-sm">
                      Save
                    </button>
                    <button
                      onClick={() => {
                        setEditingName(false);
                        setChecklistName(checklist.name);
                      }}
                      className="btn btn-secondary btn-sm"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2 items-center min-w-0">
                  <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight leading-tight text-charcoal dark:text-warm-gray break-words [overflow-wrap:anywhere] min-w-0">
                    {checklist.name}
                  </h1>
                  {!checklist.isDefault && (
                    <button
                      onClick={() => {
                        setChecklistName(checklist.name);
                        setEditingName(true);
                      }}
                      className="focus-ring inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white"
                      aria-label="Edit name"
                    >
                      <Icon name="edit" size={20} />
                    </button>
                  )}
                </div>
              )}
              {checklist.description && (
                <p className="text-sm text-slate dark:text-dusk-400 mt-2 break-words [overflow-wrap:anywhere]">
                  {checklist.description}
                </p>
              )}
            </div>
          </div>

          {checklist.stats && (
            <div className="panel mt-4">
              <div className="flex justify-between text-sm tabular-nums text-slate dark:text-dusk-400 mb-2">
                <span>
                  {checklist.stats.checked} / {checklist.stats.total} completed
                </span>
                <span className="font-semibold">
                  {checklist.stats.percentage}%
                </span>
              </div>
              <div className="w-full bg-warm-gray dark:bg-dusk-700 rounded-full h-3">
                <div
                  className="bg-primary-600 dark:bg-gold h-3 rounded-full transition-all"
                  style={{ width: `${checklist.stats.percentage}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="panel mb-6">
          <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 mb-4">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input flex-1"
              placeholder="Search items…"
              aria-label="Search checklist items"
            />
            {/* The inline item form has its own Cancel; the airport picker does not. */}
            {(isAirports || !showAddForm) && (
              <button
                onClick={() => setShowAddForm(!showAddForm)}
                className="btn btn-primary btn-sm"
              >
                <Icon name={showAddForm ? "close" : "add"} size={16} />
                {showAddForm
                  ? "Cancel"
                  : isAirports
                    ? "Add airport"
                    : "Add item"}
              </button>
            )}
          </div>

          {showAddForm && isAirports && (
            <AirportSearchInput
              checklistId={checklist.id}
              existingCodes={existingAirportCodes}
              onAdded={invalidateChecklist}
            />
          )}

          {showAddForm && !isAirports && (
            <form
              onSubmit={handleAddItem}
              className="mb-6 rounded-xl border border-gray-200 bg-cream p-3 dark:border-dusk-700 dark:bg-navy-900"
            >
              <div className="mb-3">
                <label htmlFor="checklist-new-item-name" className="label">
                  Item name*
                </label>
                <input
                  id="checklist-new-item-name"
                  type="text"
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  className="input"
                  placeholder="e.g., Grand Canyon"
                  required
                />
              </div>
              <div className="mb-3">
                <label htmlFor="checklist-new-item-description" className="label">
                  Description
                </label>
                <input
                  id="checklist-new-item-description"
                  type="text"
                  value={newItemDescription}
                  onChange={(e) => setNewItemDescription(e.target.value)}
                  className="input"
                  placeholder="Optional description…"
                />
              </div>
              <div className="flex gap-2">
                <button type="submit" className="btn btn-primary btn-sm">
                  Add item
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {unchecked.length === 0 && checked.length === 0 ? (
            <EmptyState.Compact
              icon="checklist"
              message={
                searchQuery
                  ? "Nothing matches your search"
                  : "No items in this checklist yet"
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Unchecked Items Column */}
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold tabular-nums text-charcoal dark:text-white mb-3">
                  To do ({unchecked.length})
                </h2>
                <div className="space-y-2">
                  {unchecked.length === 0 ? (
                    <div className="text-center py-8 text-sm text-slate dark:text-dusk-400">
                      All items checked!
                    </div>
                  ) : (
                    unchecked.map((item) => renderItem(item, false))
                  )}
                </div>
              </div>

              {/* Checked Items Column */}
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold tabular-nums text-charcoal dark:text-white mb-3">
                  Completed ({checked.length})
                </h2>
                <div className="space-y-2">
                  {checked.length === 0 ? (
                    <div className="text-center py-8 text-sm text-slate dark:text-dusk-400">
                      No completed items yet
                    </div>
                  ) : (
                    checked.map((item) => renderItem(item, true))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
        <ConfirmDialogComponent />
      </div>
    </div>
  );
}
