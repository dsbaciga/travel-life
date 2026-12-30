import PlacePicker from "../PlacePicker";
import Icon from "../ui/Icon";

interface PhotoLightboxEditFormProps {
  editCaption: string;
  onEditCaptionChange?: (caption: string) => void;
  editTakenAt?: string | null;
  onEditTakenAtChange?: (date: string | null) => void;
  tripId?: number;
  editLocationId?: number | null;
  onEditLocationChange?: (placeId: number | null) => void;
  onSaveEdit?: () => void;
  onCancelEdit?: () => void;
}

export function PhotoLightboxEditForm({
  editCaption,
  onEditCaptionChange,
  editTakenAt,
  onEditTakenAtChange,
  tripId,
  editLocationId,
  onEditLocationChange,
  onSaveEdit,
  onCancelEdit,
}: PhotoLightboxEditFormProps) {
  return (
    <div className="panel pointer-events-auto max-w-lg mx-auto">
      {/* Caption field */}
      <label htmlFor="photo-edit-caption" className="label">
        Caption
      </label>
      <textarea
        id="photo-edit-caption"
        value={editCaption}
        onChange={(e) => onEditCaptionChange?.(e.target.value)}
        rows={2}
        className="input"
        placeholder="Add a caption…"
        autoFocus
      />

      {/* Date/Time field */}
      <label htmlFor="photo-edit-taken-at" className="label mt-4">
        Date and time taken
      </label>
      <div className="flex gap-2 items-center">
        <input
          id="photo-edit-taken-at"
          type="datetime-local"
          value={editTakenAt || ""}
          onChange={(e) => onEditTakenAtChange?.(e.target.value || null)}
          className="input flex-1 tabular-nums"
        />
        {editTakenAt && (
          <button
            type="button"
            onClick={() => onEditTakenAtChange?.(null)}
            className="focus-ring rounded-lg p-2 text-gray-500 hover:text-red-700 dark:text-dusk-400 dark:hover:text-red-300 transition-colors"
            title="Clear date"
            aria-label="Clear date"
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      <p className="text-xs text-slate dark:text-dusk-400 mt-1">
        Set when this photo was taken so it lands on the right day.
      </p>

      {/* Place field */}
      {tripId && onEditLocationChange && (
        <>
          <label htmlFor="photo-place" className="label mt-4">
            Place
          </label>
          <PlacePicker
            id="photo-place"
            tripId={tripId}
            value={editLocationId ?? null}
            onChange={(placeId) => onEditLocationChange(placeId)}
          />
        </>
      )}

      <div className="flex gap-2 mt-4">
        <button
          type="button"
          onClick={onSaveEdit}
          className="btn btn-primary btn-sm"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancelEdit}
          className="btn btn-secondary btn-sm"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
