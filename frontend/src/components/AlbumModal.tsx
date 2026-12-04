import { useState, useId } from "react";
import type { PhotoAlbum } from "../types/photo";
import LinkButton from "./LinkButton";
import { useTripLinkSummary } from "../hooks/useTripLinkSummary";
import MarkdownEditor from "./MarkdownEditor";
import ImmichAlbumPanel from "./ImmichAlbumPanel";
import Icon from "./ui/Icon";
import FormModal from "./FormModal";

interface AlbumModalProps {
  album?: PhotoAlbum; // If provided, we're editing; otherwise creating
  tripId: number;
  onSave: (data: {
    name: string;
    description: string;
  }) => Promise<void>;
  onClose: () => void;
  onUpdate?: () => void; // Callback to refresh data after linking
}

export default function AlbumModal({
  album,
  tripId,
  onSave,
  onClose,
  onUpdate,
}: AlbumModalProps) {
  const [name, setName] = useState(album?.name || "");
  const [description, setDescription] = useState(album?.description || "");
  const [saving, setSaving] = useState(false);
  const formId = useId();
  const nameId = useId();

  // Fetch link summary for this album
  const { getLinkSummary, invalidate: invalidateLinkSummary } = useTripLinkSummary(tripId);

  const isEdit = !!album;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    try {
      setSaving(true);
      await onSave({
        name: name.trim(),
        description: description.trim() || "",
      });
      onClose();
    } catch (error) {
      console.error("Failed to save album:", error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      isOpen
      onClose={onClose}
      title={isEdit ? "Edit album" : "Create album"}
      maxWidth="md"
      formId={formId}
      footer={
        <div className="flex w-full justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary"
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
            className="btn btn-primary"
            disabled={saving || !name.trim()}
          >
            {saving ? "Saving…" : isEdit ? "Save changes" : "Create album"}
          </button>
        </div>
      }
    >
        {/* Form */}
        <form id={formId} onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor={nameId}
              className="label"
            >
              Album name *
            </label>
            <input
              type="text"
              id={nameId}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input"
              placeholder="e.g., Beach Photos, Food Tour, Sunset Views"
              required
              autoFocus
            />
          </div>

          <MarkdownEditor
            value={description}
            onChange={(val) => setDescription(val)}
            rows={3}
            placeholder="Add a description for this album…"
            label="Description (optional)"
            compact
          />

          {/* Entity Linking Section */}
          {isEdit ? (
            <div>
              <label className="label">
                Links
              </label>
              <div className="flex items-center gap-2">
                <LinkButton
                  tripId={tripId}
                  entityType="PHOTO_ALBUM"
                  entityId={album.id}
                  linkSummary={getLinkSummary('PHOTO_ALBUM', album.id)}
                  onUpdate={() => {
                    invalidateLinkSummary();
                    onUpdate?.();
                  }}
                  size="md"
                />
                <span className="text-sm text-slate dark:text-dusk-400">
                  Link this album to places, activities, photos, and more
                </span>
              </div>
            </div>
          ) : (
            <div className="bg-primary-50 dark:bg-gold/10 border border-primary-200 dark:border-gold/25 rounded-lg p-3">
              <p className="text-sm text-primary-800 dark:text-accent-200">
                <Icon name="lightbulb" size={16} className="align-text-bottom" /> After creating this album, you'll be able to link it to places, activities, and other trip items.
              </p>
            </div>
          )}

          {isEdit && album && <ImmichAlbumPanel album={album} onChanged={onUpdate} />}
        </form>
    </FormModal>
  );
}
