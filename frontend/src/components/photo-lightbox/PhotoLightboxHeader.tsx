import type { Photo } from "../../types/photo";
import Icon from "../ui/Icon";

interface PhotoLightboxHeaderProps {
  photo: Photo;
  currentIndex: number;
  totalPhotos: number;
  showControls: boolean;
  expandedCaptionId: number | null;
  onToggleCaption: (photoId: number) => void;
  onClose: () => void;
}

export function PhotoLightboxHeader({
  photo,
  currentIndex,
  totalPhotos,
  showControls,
  expandedCaptionId,
  onToggleCaption,
  onClose,
}: PhotoLightboxHeaderProps) {
  return (
    <div
      className={`absolute top-0 left-0 right-0 p-4 pointer-events-none bg-gradient-to-b from-black/70 to-transparent transition-opacity duration-300 ${
        showControls ? "opacity-100" : "opacity-0"
      }`}
    >
      <div className="flex justify-between items-start gap-3 max-w-[1600px] mx-auto">
        {/* Photo info */}
        <div className="text-white min-w-0 flex-1">
          <p className="text-sm font-medium">
            {currentIndex + 1} / {totalPhotos}
          </p>
          {photo.caption && (
            <button
              type="button"
              onClick={() => onToggleCaption(photo.id)}
              aria-expanded={expandedCaptionId === photo.id}
              className={`touch-compact pointer-events-auto max-w-md text-left text-sm mt-1 break-words [overflow-wrap:anywhere] ${
                expandedCaptionId === photo.id
                  ? "block max-h-[40vh] overflow-y-auto"
                  : "line-clamp-2"
              }`}
            >
              {photo.caption}
            </button>
          )}
        </div>

        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          className="text-white bg-black/50 hover:bg-black/75 pointer-events-auto rounded-full w-11 h-11 min-w-[44px] min-h-[44px] flex-shrink-0 flex items-center justify-center transition-colors"
          aria-label="Close lightbox"
        >
          <Icon name="close" size={24} />
        </button>
      </div>
    </div>
  );
}
