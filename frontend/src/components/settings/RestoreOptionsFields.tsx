import type { RestoreOptions } from "../../types/backup";

interface RestoreOptionsFieldsProps {
  value: RestoreOptions;
  onChange: (value: RestoreOptions) => void;
}

const CHECKBOX_CLASSES =
  "rounded border-warm-gray text-primary-600 focus:ring-primary-500 dark:focus:ring-gold dark:border-dusk-600 dark:bg-dusk-700";

/** The two checkboxes shared by restoring from a file and restoring from Google Drive. */
export default function RestoreOptionsFields({ value, onChange }: RestoreOptionsFieldsProps) {
  return (
    <div className="space-y-3">
      <label className="flex items-center">
        <input
          type="checkbox"
          checked={value.clearExistingData}
          onChange={(e) => onChange({ ...value, clearExistingData: e.target.checked })}
          className={CHECKBOX_CLASSES}
        />
        <span className="ml-2 text-sm text-charcoal dark:text-warm-gray">
          Clear existing data (recommended)
        </span>
      </label>
      <label className="flex items-center">
        <input
          type="checkbox"
          checked={value.importPhotos}
          onChange={(e) => onChange({ ...value, importPhotos: e.target.checked })}
          className={CHECKBOX_CLASSES}
        />
        <span className="ml-2 text-sm text-charcoal dark:text-warm-gray">
          Import photo metadata
        </span>
      </label>
    </div>
  );
}
