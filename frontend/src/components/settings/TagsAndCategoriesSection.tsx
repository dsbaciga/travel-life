import type { ActivityCategory, TripTypeCategory } from "../../types/user";
import type { TripTag } from "../../types/tag";
import type { ConfirmDialogProps } from "../ConfirmDialog";
import type { AutoSavedSetting } from "../../hooks/useAutoSavedSetting";
import { CategoryManagerPanel, TripTypeManagerPanel } from "./CategoryManagerPanel";
import { TagManagerPanel } from "./TagManagerPanel";

type ConfirmOptions = Omit<
  ConfirmDialogProps,
  "isOpen" | "onClose" | "onConfirm" | "isLoading"
>;

interface TagsAndCategoriesSectionProps {
  categories: AutoSavedSetting<ActivityCategory[]>;
  tripTypes: AutoSavedSetting<TripTypeCategory[]>;
  tags: TripTag[];
  onTagsChange: React.Dispatch<React.SetStateAction<TripTag[]>>;
  onReloadTags: () => Promise<void>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

export default function TagsAndCategoriesSection({
  categories,
  tripTypes,
  tags,
  onTagsChange,
  onReloadTags,
  confirm,
}: TagsAndCategoriesSectionProps) {
  return (
    <div className="space-y-4">
      {/* Activity Categories */}
      <CategoryManagerPanel categories={categories} confirm={confirm} />

      {/* Trip Types */}
      <TripTypeManagerPanel tripTypes={tripTypes} confirm={confirm} />

      {/* Global Tag Management */}
      <TagManagerPanel
        tags={tags}
        onTagsChange={onTagsChange}
        onReloadTags={onReloadTags}
        confirm={confirm}
      />
    </div>
  );
}
