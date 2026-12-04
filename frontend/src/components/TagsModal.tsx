import Icon from './ui/Icon';
import { useState, useEffect, useCallback, useId } from "react";
import toast from "react-hot-toast";
import tagService from "../services/tag.service";
import type { TripTag } from "../types/tag";
import {
  DEFAULT_TAG_COLOR,
  DEFAULT_TEXT_COLOR,
  getRandomTagColor,
} from "../utils/tagColors";

interface TagsModalProps {
  tripId: number;
  onClose: () => void;
  onTagsUpdated: () => void;
}

export default function TagsModal({
  tripId,
  onClose,
  onTagsUpdated,
}: TagsModalProps) {
  const [tripTags, setTripTags] = useState<TripTag[]>([]);
  const [allTags, setAllTags] = useState<TripTag[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState(getRandomTagColor);
  const [newTagTextColor, setNewTagTextColor] = useState(DEFAULT_TEXT_COLOR);
  const [loading, setLoading] = useState(true);
  const headingId = useId();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const loadTags = useCallback(async () => {
    try {
      setLoading(true);
      const [tripTagsData, allTagsData] = await Promise.all([
        tagService.getTagsByTrip(tripId),
        tagService.getAllTags(),
      ]);
      setTripTags(tripTagsData);
      setAllTags(allTagsData);
    } catch {
      toast.error("Couldn't load tags. Try again.");
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    loadTags();
  }, [loadTags]);

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;

    try {
      const newTag = await tagService.createTag({
        name: newTagName.trim(),
        color: newTagColor,
        textColor: newTagTextColor,
      });

      // Automatically add the new tag to the current trip
      await tagService.assignTagToTrip(tripId, newTag.id);

      setNewTagName("");
      setNewTagColor(getRandomTagColor());
      setNewTagTextColor(DEFAULT_TEXT_COLOR);
      await loadTags();
      onTagsUpdated();
      toast.success("Tag created and added to trip");
    } catch {
      toast.error("Couldn't create tag. Try again.");
    }
  };

  const handleAddTag = async (tagId: number) => {
    try {
      await tagService.assignTagToTrip(tripId, tagId);
      await loadTags();
      onTagsUpdated();
      toast.success("Tag added to trip");
    } catch {
      toast.error("Couldn't add tag. Try again.");
    }
  };

  const handleRemoveTag = async (tagId: number) => {
    try {
      await tagService.removeTagFromTrip(tripId, tagId);
      await loadTags();
      onTagsUpdated();
      toast.success("Tag removed from trip");
    } catch {
      toast.error("Couldn't remove tag. Try again.");
    }
  };

  const filteredAvailableTags = allTags.filter(
    (tag) =>
      !tripTags.some((t) => t.id === tag.id) &&
      tag.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[80] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
    >
      <div className="bg-white dark:bg-dusk-800 rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-dusk-700">
          <h2 id={headingId} className="text-2xl font-bold text-gray-900 dark:text-white">
            Manage tags
          </h2>
          <button
            onClick={onClose}
            type="button"
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] p-2 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-dusk-200 hover:bg-gray-100 dark:hover:bg-dusk-700"
          >
            <Icon name="close" size={24} className="w-6 h-6" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <div className="text-center py-8">
              <p className="text-gray-500 dark:text-dusk-400">
                Loading tags…
              </p>
            </div>
          ) : (
            <>
              {/* Current Trip Tags */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
                  Current tags
                </h3>
                {tripTags.length === 0 ? (
                  <p className="text-gray-500 dark:text-dusk-400 text-sm">
                    No tags added to this trip yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {tripTags.map((tag) => (
                      <div
                        key={tag.id}
                        className="flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium max-w-full"
                        style={{
                          backgroundColor: tag.color || DEFAULT_TAG_COLOR,
                          color: tag.textColor || DEFAULT_TEXT_COLOR,
                        }}
                      >
                        <span className="truncate">{tag.name}</span>
                        <button
                          onClick={() => handleRemoveTag(tag.id)}
                          type="button"
                          aria-label={`Remove tag ${tag.name}`}
                          className="hover:bg-white hover:bg-opacity-20 rounded-full p-0.5"
                        >
                          <Icon name="close" size={16} className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Create New Tag */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
                  Create new tag
                </h3>
                <form onSubmit={handleCreateTag} className="space-y-3">
                  <label htmlFor="tag-name-input" className="sr-only">
                    Tag name
                  </label>
                  <input
                    type="text"
                    id="tag-name-input"
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    placeholder="Tag name"
                    className="input w-full"
                  />
                  <div className="flex gap-4">
                    <div className="flex-1">
                      <label
                        htmlFor="tag-background-color"
                        className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1"
                      >
                        Background color
                      </label>
                      <input
                        type="color"
                        id="tag-background-color"
                        value={newTagColor}
                        onChange={(e) => setNewTagColor(e.target.value)}
                        className="h-10 w-full rounded border border-gray-300 dark:border-dusk-600"
                      />
                    </div>
                    <div className="flex-1">
                      <label
                        htmlFor="tag-text-color"
                        className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1"
                      >
                        Text color
                      </label>
                      <input
                        type="color"
                        id="tag-text-color"
                        value={newTagTextColor}
                        onChange={(e) => setNewTagTextColor(e.target.value)}
                        className="h-10 w-full rounded border border-gray-300 dark:border-dusk-600"
                      />
                    </div>
                  </div>
                  <button type="submit" className="btn btn-primary">
                    Create and Add to Trip
                  </button>
                </form>
              </div>

              {/* Search and Add Existing Tags */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
                  Add existing tags
                </h3>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search tags…"
                  className="input mb-3"
                />
                {filteredAvailableTags.length === 0 ? (
                  <p className="text-gray-500 dark:text-dusk-400 text-sm">
                    {searchQuery
                      ? "No tags match your search."
                      : "All tags are already added to this trip."}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {filteredAvailableTags.map((tag) => (
                      <div
                        key={tag.id}
                        className="flex items-center justify-between gap-2 p-3 bg-gray-50 dark:bg-dusk-700 rounded-lg"
                      >
                        <span
                          className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium min-w-0 max-w-full truncate"
                          style={{
                            backgroundColor: tag.color || DEFAULT_TAG_COLOR,
                            color: tag.textColor || DEFAULT_TEXT_COLOR,
                          }}
                        >
                          {tag.name}
                        </span>
                        <button
                          onClick={() => handleAddTag(tag.id)}
                          type="button"
                          aria-label={`Add tag ${tag.name}`}
                          className="btn btn-primary text-sm shrink-0"
                        >
                          Add to Trip
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end p-6 border-t border-gray-200 dark:border-dusk-700">
          <button onClick={onClose} className="btn btn-primary">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
