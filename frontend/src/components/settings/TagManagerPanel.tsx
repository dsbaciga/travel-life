import { useState, useId } from "react";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import tagService from "../../services/tag.service";
import type { TripTag } from "../../types/tag";
import type { ConfirmDialogProps } from "../ConfirmDialog";
import Icon from "../ui/Icon";
import SettingsPanel from "./SettingsPanel";
import { getRandomTagColor } from "../../utils/tagColors";
import { QUERY_KEY_ROOTS, queryKeys } from "../../lib/queryKeys";

type ConfirmOptions = Omit<
  ConfirmDialogProps,
  "isOpen" | "onClose" | "onConfirm" | "isLoading"
>;

interface TagManagerPanelProps {
  tags: TripTag[];
  onTagsChange: React.Dispatch<React.SetStateAction<TripTag[]>>;
  onReloadTags: () => Promise<void>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

export function TagManagerPanel({
  tags,
  onTagsChange,
  onReloadTags,
  confirm,
}: TagManagerPanelProps) {
  const queryClient = useQueryClient();

  const [editingTagName, setEditingTagName] = useState<number | null>(null);
  const [editingTagNewName, setEditingTagNewName] = useState("");
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState(getRandomTagColor);
  const [newTagTextColor, setNewTagTextColor] = useState("#FFFFFF");
  const [editingTagId, setEditingTagId] = useState<number | null>(null);
  const [editingTagColor, setEditingTagColor] = useState("#3B82F6");
  const [editingTagTextColor, setEditingTagTextColor] = useState("#FFFFFF");

  const newTagColorId = useId();
  const newTagTextColorId = useId();

  // Tag edits (delete/rename/recolor) change tagAssignments embedded in the
  // cached trip and trips-list queries, which are persisted offline. Invalidate
  // them so the Trips page reflects the change instead of serving stale tags.
  const invalidateTripTagCaches = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
    queryClient.invalidateQueries({ queryKey: [QUERY_KEY_ROOTS.trip] });
  };

  const handleCreateTag = async () => {
    if (!newTagName.trim()) return;

    try {
      await tagService.createTag({
        name: newTagName.trim(),
        color: newTagColor,
        textColor: newTagTextColor,
      });
      setNewTagName("");
      setNewTagColor(getRandomTagColor());
      setNewTagTextColor("#FFFFFF");
      await onReloadTags();
      toast.success("Tag created");
    } catch {
      toast.error("Couldn't create tag. Try again.");
    }
  };

  const handleDeleteTag = async (tagId: number) => {
    const confirmed = await confirm({
      title: "Delete tag",
      message: "This tag is removed from all trips.",
      confirmLabel: "Delete tag",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      await tagService.deleteTag(tagId);
      await onReloadTags();
      invalidateTripTagCaches();
      toast.success("Tag deleted");
    } catch {
      toast.error("Couldn't delete tag. Try again.");
    }
  };

  const handleStartRenameTag = (tag: TripTag) => {
    setEditingTagName(tag.id);
    setEditingTagNewName(tag.name);
  };

  const handleCancelRenameTag = () => {
    setEditingTagName(null);
    setEditingTagNewName("");
  };

  const handleSaveRenameTag = async (tagId: number) => {
    const newName = editingTagNewName.trim();
    if (!newName) {
      handleCancelRenameTag();
      return;
    }
    const currentTag = tags.find((t) => t.id === tagId);
    if (currentTag && newName === currentTag.name) {
      handleCancelRenameTag();
      return;
    }
    if (
      tags.some(
        (t) =>
          t.name.toLowerCase() === newName.toLowerCase() && t.id !== tagId
      )
    ) {
      toast.error("A tag with that name already exists");
      return;
    }

    try {
      await tagService.updateTag(tagId, { name: newName });
      await onReloadTags();
      invalidateTripTagCaches();
      setEditingTagName(null);
      setEditingTagNewName("");
      toast.success("Tag renamed");
    } catch {
      toast.error("Couldn't rename tag. Try again.");
    }
  };

  const handleMoveTagUp = async (index: number) => {
    if (index === 0) return;
    const newTags = [...tags];
    [newTags[index - 1], newTags[index]] = [newTags[index], newTags[index - 1]];
    onTagsChange(newTags);
    try {
      await tagService.reorderTags(newTags.map((t) => t.id));
    } catch {
      toast.error("Couldn't reorder tags. Try again.");
      await onReloadTags();
    }
  };

  const handleMoveTagDown = async (index: number) => {
    if (index === tags.length - 1) return;
    const newTags = [...tags];
    [newTags[index], newTags[index + 1]] = [newTags[index + 1], newTags[index]];
    onTagsChange(newTags);
    try {
      await tagService.reorderTags(newTags.map((t) => t.id));
    } catch {
      toast.error("Couldn't reorder tags. Try again.");
      await onReloadTags();
    }
  };

  const handleStartEditTag = (tag: TripTag) => {
    setEditingTagId(tag.id);
    setEditingTagColor(tag.color || "#3B82F6");
    setEditingTagTextColor(tag.textColor || "#FFFFFF");
  };

  const handleCancelEditTag = () => {
    setEditingTagId(null);
    setEditingTagColor("#3B82F6");
    setEditingTagTextColor("#FFFFFF");
  };

  const handleSaveTagColors = async (tagId: number) => {
    try {
      await tagService.updateTag(tagId, {
        color: editingTagColor,
        textColor: editingTagTextColor,
      });
      await onReloadTags();
      invalidateTripTagCaches();
      setEditingTagId(null);
      toast.success("Tag colors updated");
    } catch {
      toast.error("Couldn't update tag colors. Try again.");
    }
  };

  return (
    <SettingsPanel title="Trip tags">
      <p className="mb-4 text-sm text-slate dark:text-dusk-400">
        Create and manage tags that can be assigned to trips. Tags help
        organize and categorize your trips.
      </p>

      {/* Create New Tag */}
      <div className="space-y-3 mb-4">
        <input
          type="text"
          value={newTagName}
          onChange={(e) => setNewTagName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleCreateTag()}
          placeholder="New tag name"
          aria-label="New tag name"
          className="input w-full"
        />
        <div className="flex gap-4">
          <div className="flex-1">
            <label className="label" htmlFor={newTagColorId}>
              Background color
            </label>
            <input
              type="color"
              id={newTagColorId}
              value={newTagColor}
              onChange={(e) => setNewTagColor(e.target.value)}
              className="h-9 w-full rounded-lg border border-gray-200 dark:border-dusk-700"
            />
          </div>
          <div className="flex-1">
            <label className="label" htmlFor={newTagTextColorId}>
              Text color
            </label>
            <input
              type="color"
              id={newTagTextColorId}
              value={newTagTextColor}
              onChange={(e) => setNewTagTextColor(e.target.value)}
              className="h-9 w-full rounded-lg border border-gray-200 dark:border-dusk-700"
            />
          </div>
        </div>
        <button
          onClick={handleCreateTag}
          type="button"
          className="btn btn-secondary btn-sm w-full sm:w-auto"
        >
          Create tag
        </button>
      </div>

      {/* Tags List */}
      <div className="divide-y divide-gray-200 dark:divide-dusk-700">
        {tags.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate dark:text-dusk-400">
            No tags yet. Create your first tag above.
          </p>
        ) : (
          tags.map((tag, index) => (
            <div key={tag.id} className="py-2">
              {editingTagId === tag.id ? (
                // Edit colors mode
                <div className="space-y-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="px-3 py-1 rounded-full text-sm font-medium truncate max-w-full"
                      style={{
                        backgroundColor: editingTagColor,
                        color: editingTagTextColor,
                      }}
                    >
                      {tag.name}
                    </span>
                    <span className="text-xs text-slate dark:text-dusk-400 shrink-0">
                      (Preview)
                    </span>
                  </div>
                  <div className="flex gap-4">
                    <div className="flex-1">
                      <label
                        className="label"
                        htmlFor={`edit-tag-bg-${tag.id}`}
                      >
                        Background color
                      </label>
                      <input
                        type="color"
                        id={`edit-tag-bg-${tag.id}`}
                        value={editingTagColor}
                        onChange={(e) => setEditingTagColor(e.target.value)}
                        className="h-9 w-full rounded-lg border border-gray-200 dark:border-dusk-700"
                      />
                    </div>
                    <div className="flex-1">
                      <label
                        className="label"
                        htmlFor={`edit-tag-text-${tag.id}`}
                      >
                        Text color
                      </label>
                      <input
                        type="color"
                        id={`edit-tag-text-${tag.id}`}
                        value={editingTagTextColor}
                        onChange={(e) =>
                          setEditingTagTextColor(e.target.value)
                        }
                        className="h-9 w-full rounded-lg border border-gray-200 dark:border-dusk-700"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleSaveTagColors(tag.id)}
                      type="button"
                      className="btn btn-secondary btn-sm"
                    >
                      Save colors
                    </button>
                    <button
                      onClick={handleCancelEditTag}
                      type="button"
                      className="btn btn-secondary btn-sm"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : editingTagName === tag.id ? (
                // Rename mode
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex flex-col">
                    <button
                      onClick={() => handleMoveTagUp(index)}
                      type="button"
                      disabled={index === 0}
                      className="focus-ring rounded-lg text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed text-xs leading-none"
                      title="Move up"
                      aria-label="Move up"
                    >
                      <Icon name="collapse" size={16} />
                    </button>
                    <button
                      onClick={() => handleMoveTagDown(index)}
                      type="button"
                      disabled={index === tags.length - 1}
                      className="focus-ring rounded-lg text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed text-xs leading-none"
                      title="Move down"
                      aria-label="Move down"
                    >
                      <Icon name="expand" size={16} />
                    </button>
                  </div>
                  <span
                    className="px-3 py-1 rounded-full text-sm font-medium max-w-full break-words [overflow-wrap:anywhere]"
                    style={{
                      backgroundColor: tag.color || "#3B82F6",
                      color: tag.textColor || "#FFFFFF",
                    }}
                  >
                    {editingTagNewName || tag.name}
                  </span>
                  <input
                    type="text"
                    value={editingTagNewName}
                    onChange={(e) => setEditingTagNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveRenameTag(tag.id);
                      if (e.key === "Escape") handleCancelRenameTag();
                    }}
                    className="input flex-1 min-w-[10rem]"
                    aria-label="Edit tag name"
                    autoFocus
                  />
                  <button
                    onClick={() => handleSaveRenameTag(tag.id)}
                    type="button"
                    className="btn-link-sm"
                  >
                    Save
                  </button>
                  <button
                    onClick={handleCancelRenameTag}
                    type="button"
                    className="btn-ghost-sm"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                // View mode
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="flex flex-col">
                      <button
                        onClick={() => handleMoveTagUp(index)}
                        type="button"
                        disabled={index === 0}
                        className="focus-ring rounded-lg text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed text-xs leading-none"
                        title="Move up"
                        aria-label="Move up"
                      >
                        <Icon name="collapse" size={16} />
                      </button>
                      <button
                        onClick={() => handleMoveTagDown(index)}
                        type="button"
                        disabled={index === tags.length - 1}
                        className="focus-ring rounded-lg text-slate dark:text-dusk-400 hover:text-charcoal dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed text-xs leading-none"
                        title="Move down"
                        aria-label="Move down"
                      >
                        <Icon name="expand" size={16} />
                      </button>
                    </div>
                    <button
                      type="button"
                      className="px-3 py-1 rounded-full text-sm font-medium cursor-pointer bg-transparent border-none p-0 min-w-0 max-w-full text-left break-words [overflow-wrap:anywhere]"
                      style={{
                        backgroundColor: tag.color || "#3B82F6",
                        color: tag.textColor || "#FFFFFF",
                      }}
                      onClick={() => handleStartRenameTag(tag)}
                      title="Click to rename"
                    >
                      {tag.name}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 flex-none">
                    <button
                      onClick={() => handleStartRenameTag(tag)}
                      type="button"
                      className="btn-link-sm"
                    >
                      Rename
                    </button>
                    <button
                      onClick={() => handleStartEditTag(tag)}
                      type="button"
                      className="btn-link-sm"
                    >
                      Edit colors
                    </button>
                    <button
                      onClick={() => handleDeleteTag(tag.id)}
                      type="button"
                      className="btn-link-danger-sm"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </SettingsPanel>
  );
}
