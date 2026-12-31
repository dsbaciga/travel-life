import { useState } from "react";
import toast from "react-hot-toast";
import userService from "../../services/user.service";
import type { ActivityCategory, TripTypeCategory } from "../../types/user";
import type { ConfirmDialogProps } from "../ConfirmDialog";
import EmojiPicker from "../EmojiPicker";
import Icon from "../ui/Icon";
import SettingsPanel from "./SettingsPanel";
import type { AutoSavedSetting } from "../../hooks/useAutoSavedSetting";
import { useInvalidateCurrentUser } from "../../hooks/useCurrentUser";

/** The list with the entries at `from` and `from + 1` swapped. */
function swapped<T>(list: T[], from: number): T[] {
  if (from < 0 || from + 1 >= list.length) return list;
  const next = [...list];
  [next[from], next[from + 1]] = [next[from + 1], next[from]];
  return next;
}

type ConfirmOptions = Omit<
  ConfirmDialogProps,
  "isOpen" | "onClose" | "onConfirm" | "isLoading"
>;

interface CategoryManagerPanelProps {
  categories: AutoSavedSetting<ActivityCategory[]>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

export function CategoryManagerPanel({
  categories: categorySetting,
  confirm,
}: CategoryManagerPanelProps) {
  const invalidateCurrentUser = useInvalidateCurrentUser();
  const categories = categorySetting.value;

  const [newCategory, setNewCategory] = useState("");
  const [newCategoryEmoji, setNewCategoryEmoji] = useState("😀");
  const [editingCategoryName, setEditingCategoryName] = useState<string | null>(
    null
  );
  const [editingCategoryNewName, setEditingCategoryNewName] = useState("");

  const handleAddCategory = () => {
    if (!newCategory.trim()) return;
    if (
      categories.some(
        (c) => c.name.toLowerCase() === newCategory.trim().toLowerCase()
      )
    ) {
      toast.error("Category already exists");
      return;
    }
    const added = { name: newCategory.trim(), emoji: newCategoryEmoji };
    categorySetting.change((prev) => [...prev, added]);
    setNewCategory("");
    setNewCategoryEmoji("😀");
  };

  const handleDeleteCategory = async (categoryName: string) => {
    const confirmed = await confirm({
      title: "Delete category",
      message: `"${categoryName}" is removed from all activities that use it.`,
      confirmLabel: "Delete category",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      await categorySetting.run(
        () => userService.deleteCategory(categoryName),
        (prev) => prev.filter((c) => c.name !== categoryName)
      );
      invalidateCurrentUser();
      toast.success("Category deleted");
    } catch {
      toast.error("Couldn't delete category. Try again.");
    }
  };

  const handleStartRenameCategory = (categoryName: string) => {
    setEditingCategoryName(categoryName);
    setEditingCategoryNewName(categoryName);
  };

  const handleCancelRenameCategory = () => {
    setEditingCategoryName(null);
    setEditingCategoryNewName("");
  };

  const handleSaveRenameCategory = async (oldName: string) => {
    const newName = editingCategoryNewName.trim();
    if (!newName || newName === oldName) {
      handleCancelRenameCategory();
      return;
    }
    if (
      categories.some(
        (c) =>
          c.name.toLowerCase() === newName.toLowerCase() && c.name !== oldName
      )
    ) {
      toast.error("A category with that name already exists");
      return;
    }

    try {
      await categorySetting.run(
        () => userService.renameCategory(oldName, newName),
        (prev) => prev.map((c) => (c.name === oldName ? { ...c, name: newName } : c))
      );
      invalidateCurrentUser();
      setEditingCategoryName(null);
      setEditingCategoryNewName("");
      toast.success("Category renamed");
    } catch {
      toast.error("Couldn't rename category. Try again.");
    }
  };

  const handleMoveCategoryUp = (index: number) => {
    categorySetting.change((prev) => swapped(prev, index - 1));
  };

  const handleMoveCategoryDown = (index: number) => {
    categorySetting.change((prev) => swapped(prev, index));
  };

  const handleUpdateCategoryEmoji = (
    categoryName: string,
    newEmoji: string
  ) => {
    categorySetting.change((prev) =>
      prev.map((c) =>
        c.name === categoryName ? { ...c, emoji: newEmoji } : c
      )
    );
  };

  return (
    <SettingsPanel title="Activity categories">
      <p className="mb-4 text-sm text-slate dark:text-dusk-400">
        Customize the activity categories available when creating activities in
        your trips. Changes save as you make them.
      </p>

      {/* Add New Category */}
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 dark:border-dusk-700 dark:bg-navy-900">
          <EmojiPicker
            value={newCategoryEmoji}
            onChange={setNewCategoryEmoji}
          />
        </div>
        <input
          type="text"
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAddCategory()}
          placeholder="New category name"
          aria-label="New category name"
          className="input flex-1 min-w-[8rem]"
        />
        <button
          onClick={handleAddCategory}
          type="button"
          className="btn btn-secondary w-full sm:w-auto btn-sm"
        >
          Add category
        </button>
      </div>

      {/* Categories List */}
      <div className="divide-y divide-gray-200 dark:divide-dusk-700">
        {categories.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate dark:text-dusk-400">
            No categories yet. Add your first category above.
          </p>
        ) : (
          categories.map((category, index) => (
            <div
              key={category.name}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between py-2"
            >
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 flex-1 min-w-0">
                <div className="flex flex-col">
                  <button
                    onClick={() => handleMoveCategoryUp(index)}
                    type="button"
                    disabled={index === 0}
                    className="focus-ring rounded-lg text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed text-xs leading-none"
                    title="Move up"
                    aria-label={`Move ${category.name} up`}
                  >
                    <Icon name="collapse" size={16} />
                  </button>
                  <button
                    onClick={() => handleMoveCategoryDown(index)}
                    type="button"
                    disabled={index === categories.length - 1}
                    className="focus-ring rounded-lg text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed text-xs leading-none"
                    title="Move down"
                    aria-label={`Move ${category.name} down`}
                  >
                    <Icon name="expand" size={16} />
                  </button>
                </div>
                <EmojiPicker
                  value={category.emoji}
                  onChange={(emoji) =>
                    handleUpdateCategoryEmoji(category.name, emoji)
                  }
                />
                {editingCategoryName === category.name ? (
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0">
                    <input
                      type="text"
                      value={editingCategoryNewName}
                      onChange={(e) =>
                        setEditingCategoryNewName(e.target.value)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter")
                          handleSaveRenameCategory(category.name);
                        if (e.key === "Escape")
                          handleCancelRenameCategory();
                      }}
                      className="input basis-full sm:basis-0 flex-1 min-w-0"
                      aria-label="Edit category name"
                      autoFocus
                    />
                    <button
                      onClick={() => handleSaveRenameCategory(category.name)}
                      type="button"
                      className="btn-link-sm"
                    >
                      Save
                    </button>
                    <button
                      onClick={handleCancelRenameCategory}
                      type="button"
                      className="btn-ghost-sm"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="focus-ring rounded text-sm text-charcoal dark:text-warm-gray cursor-pointer hover:text-primary-700 dark:hover:text-gold bg-transparent border-none p-0 text-left font-inherit min-w-0 max-w-full break-words [overflow-wrap:anywhere]"
                    onClick={() => handleStartRenameCategory(category.name)}
                    title="Click to rename"
                  >
                    {category.name}
                  </button>
                )}
              </div>
              {editingCategoryName !== category.name && (
                <div className="flex gap-2">
                  <button
                    onClick={() => handleStartRenameCategory(category.name)}
                    type="button"
                    className="btn-link-sm"
                  >
                    Rename
                  </button>
                  <button
                    onClick={() => handleDeleteCategory(category.name)}
                    type="button"
                    className="btn-link-danger-sm"
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </SettingsPanel>
  );
}

interface TripTypeManagerPanelProps {
  tripTypes: AutoSavedSetting<TripTypeCategory[]>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

export function TripTypeManagerPanel({
  tripTypes: tripTypeSetting,
  confirm,
}: TripTypeManagerPanelProps) {
  const invalidateCurrentUser = useInvalidateCurrentUser();
  const tripTypes = tripTypeSetting.value;

  const [newTripType, setNewTripType] = useState("");
  const [newTripTypeEmoji, setNewTripTypeEmoji] = useState("🌍");
  const [editingTripTypeName, setEditingTripTypeName] = useState<string | null>(
    null
  );
  const [editingTripTypeNewName, setEditingTripTypeNewName] = useState("");

  const handleAddTripType = () => {
    if (!newTripType.trim()) return;
    if (
      tripTypes.some(
        (t) => t.name.toLowerCase() === newTripType.trim().toLowerCase()
      )
    ) {
      toast.error("Trip type already exists");
      return;
    }
    const added = { name: newTripType.trim(), emoji: newTripTypeEmoji };
    tripTypeSetting.change((prev) => [...prev, added]);
    setNewTripType("");
    setNewTripTypeEmoji("🌍");
  };

  const handleRemoveTripType = async (typeName: string) => {
    const confirmed = await confirm({
      title: "Delete trip type",
      message: `"${typeName}" is removed from all trips that use it.`,
      confirmLabel: "Delete trip type",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      await tripTypeSetting.run(
        () => userService.deleteTripType(typeName),
        (prev) => prev.filter((t) => t.name !== typeName)
      );
      invalidateCurrentUser();
      toast.success("Trip type deleted");
    } catch {
      toast.error("Couldn't delete trip type. Try again.");
    }
  };

  const handleUpdateTripTypeEmoji = (typeName: string, newEmoji: string) => {
    tripTypeSetting.change((prev) =>
      prev.map((t) =>
        t.name === typeName ? { ...t, emoji: newEmoji } : t
      )
    );
  };

  const handleStartRenameTripType = (typeName: string) => {
    setEditingTripTypeName(typeName);
    setEditingTripTypeNewName(typeName);
  };

  const handleCancelRenameTripType = () => {
    setEditingTripTypeName(null);
    setEditingTripTypeNewName("");
  };

  const handleSaveRenameTripType = async (oldName: string) => {
    const newName = editingTripTypeNewName.trim();
    if (!newName || newName === oldName) {
      handleCancelRenameTripType();
      return;
    }
    if (
      tripTypes.some(
        (t) =>
          t.name.toLowerCase() === newName.toLowerCase() && t.name !== oldName
      )
    ) {
      toast.error("A trip type with that name already exists");
      return;
    }

    try {
      await tripTypeSetting.run(
        () => userService.renameTripType(oldName, newName),
        (prev) => prev.map((t) => (t.name === oldName ? { ...t, name: newName } : t))
      );
      invalidateCurrentUser();
      setEditingTripTypeName(null);
      setEditingTripTypeNewName("");
      toast.success("Trip type renamed");
    } catch {
      toast.error("Couldn't rename trip type. Try again.");
    }
  };

  const handleMoveTripTypeUp = (index: number) => {
    tripTypeSetting.change((prev) => swapped(prev, index - 1));
  };

  const handleMoveTripTypeDown = (index: number) => {
    tripTypeSetting.change((prev) => swapped(prev, index));
  };

  return (
    <SettingsPanel title="Trip types">
      <p className="mb-4 text-sm text-slate dark:text-dusk-400">
        Customize the trip types available when creating trips. Changes save as
        you make them.
      </p>

      {/* Add New Trip Type */}
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 dark:border-dusk-700 dark:bg-navy-900">
          <EmojiPicker
            value={newTripTypeEmoji}
            onChange={setNewTripTypeEmoji}
          />
        </div>
        <input
          type="text"
          value={newTripType}
          onChange={(e) => setNewTripType(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAddTripType()}
          placeholder="New trip type name"
          aria-label="New trip type name"
          className="input flex-1 min-w-[8rem]"
        />
        <button
          onClick={handleAddTripType}
          type="button"
          className="btn btn-secondary w-full sm:w-auto btn-sm"
        >
          Add type
        </button>
      </div>

      {/* Trip Types List */}
      <div className="divide-y divide-gray-200 dark:divide-dusk-700">
        {tripTypes.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate dark:text-dusk-400">
            No trip types yet. Add your first trip type above.
          </p>
        ) : (
          tripTypes.map((tripType, index) => (
            <div
              key={tripType.name}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between py-2"
            >
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 flex-1 min-w-0">
                <div className="flex flex-col">
                  <button
                    onClick={() => handleMoveTripTypeUp(index)}
                    type="button"
                    disabled={index === 0}
                    className="focus-ring rounded-lg text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed text-xs leading-none"
                    title="Move up"
                    aria-label="Move up"
                  >
                    <Icon name="collapse" size={16} />
                  </button>
                  <button
                    onClick={() => handleMoveTripTypeDown(index)}
                    type="button"
                    disabled={index === tripTypes.length - 1}
                    className="focus-ring rounded-lg text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed text-xs leading-none"
                    title="Move down"
                    aria-label="Move down"
                  >
                    <Icon name="expand" size={16} />
                  </button>
                </div>
                <EmojiPicker
                  value={tripType.emoji}
                  onChange={(emoji) =>
                    handleUpdateTripTypeEmoji(tripType.name, emoji)
                  }
                />
                {editingTripTypeName === tripType.name ? (
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0">
                    <input
                      type="text"
                      value={editingTripTypeNewName}
                      onChange={(e) =>
                        setEditingTripTypeNewName(e.target.value)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter")
                          handleSaveRenameTripType(tripType.name);
                        if (e.key === "Escape")
                          handleCancelRenameTripType();
                      }}
                      className="input basis-full sm:basis-0 flex-1 min-w-0"
                      aria-label="Edit trip type name"
                      autoFocus
                    />
                    <button
                      onClick={() => handleSaveRenameTripType(tripType.name)}
                      type="button"
                      className="btn-link-sm"
                    >
                      Save
                    </button>
                    <button
                      onClick={handleCancelRenameTripType}
                      type="button"
                      className="btn-ghost-sm"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="focus-ring rounded text-sm text-charcoal dark:text-warm-gray cursor-pointer hover:text-primary-700 dark:hover:text-gold bg-transparent border-none p-0 text-left font-inherit min-w-0 max-w-full break-words [overflow-wrap:anywhere]"
                    onClick={() => handleStartRenameTripType(tripType.name)}
                    title="Click to rename"
                  >
                    {tripType.name}
                  </button>
                )}
              </div>
              {editingTripTypeName !== tripType.name && (
                <div className="flex gap-2">
                  <button
                    onClick={() => handleStartRenameTripType(tripType.name)}
                    type="button"
                    className="btn-link-sm"
                  >
                    Rename
                  </button>
                  <button
                    onClick={() => handleRemoveTripType(tripType.name)}
                    type="button"
                    className="btn-link-danger-sm"
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </SettingsPanel>
  );
}
