import type { Photo } from "../../types/photo";
import type { EntityLinkSummary } from "../../types/entityLink";
import LinkButton from "../LinkButton";
import LinkedEntitiesDisplay from "../LinkedEntitiesDisplay";
import FavoriteStarButton from "../FavoriteStarButton";
import Icon from "../ui/Icon";

interface PhotoLightboxControlsProps {
  photo: Photo;
  isVideo: boolean;
  zoom: number;
  tripId?: number;
  linkSummary?: EntityLinkSummary;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onShowDetails: () => void;
  onToggleFavorite?: () => void;
  onEdit?: () => void;
  onLinksUpdated: () => void;
  showCoverButton: boolean;
  onSetCover?: () => void;
  onDelete?: () => void;
}

export function PhotoLightboxControls({
  photo,
  isVideo,
  zoom,
  tripId,
  linkSummary,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onShowDetails,
  onToggleFavorite,
  onEdit,
  onLinksUpdated,
  showCoverButton,
  onSetCover,
  onDelete,
}: PhotoLightboxControlsProps) {
  return (
    <div className="flex flex-col md:flex-row justify-between items-center gap-3">
      {/* Photo details */}
      <div className="flex-1">
        <div className="flex gap-2 md:gap-4 text-white text-xs md:text-sm flex-wrap justify-center md:justify-start">
          {photo.takenAt && (
            <span className="flex items-center gap-1">
              <Icon name="calendar" size={16} />
              {new Date(photo.takenAt).toLocaleDateString()}
            </span>
          )}
          {photo.location && (
            <span className="flex items-center gap-1" data-testid="photo-place">
              <Icon name="place" size={16} />
              {photo.location.city ? `${photo.location.name} · ${photo.location.city}` : photo.location.name}
            </span>
          )}
          <span className="hidden sm:inline px-2 py-0.5 bg-white/20 rounded text-xs">
            {photo.source === "local" ? "Uploaded" : "Immich"}
          </span>
        </div>
        {/* Linked entities */}
        {tripId && (
          <div className="pointer-events-auto mt-2 hidden md:block [&_.mt-3]:mt-1 [&_*]:text-white/90 [&_.text-gray-500]:text-white/60 [&_.dark\\:text-gray-400]:text-white/60 [&_.bg-blue-100]:bg-blue-500/30 [&_.dark\\:bg-blue-900\\/50]:bg-blue-500/30 [&_.bg-green-100]:bg-green-500/30 [&_.dark\\:bg-green-900\\/50]:bg-green-500/30 [&_.bg-purple-100]:bg-purple-500/30 [&_.dark\\:bg-purple-900\\/50]:bg-purple-500/30 [&_.bg-orange-100]:bg-orange-500/30 [&_.dark\\:bg-orange-900\\/50]:bg-orange-500/30 [&_.bg-yellow-100]:bg-yellow-500/30 [&_.dark\\:bg-yellow-900\\/50]:bg-yellow-500/30 [&_.bg-pink-100]:bg-pink-500/30 [&_.dark\\:bg-pink-900\\/50]:bg-pink-500/30 [&_.bg-gray-100]:bg-gray-500/30 [&_.dark\\:bg-gray-700]:bg-gray-500/30 [&_.border-blue-300]:border-blue-400/50 [&_.border-green-300]:border-green-400/50 [&_.border-purple-300]:border-purple-400/50 [&_.border-orange-300]:border-orange-400/50 [&_.border-yellow-300]:border-yellow-400/50 [&_.border-pink-300]:border-pink-400/50 [&_.border-gray-300]:border-gray-400/50 [&_.dark\\:border-blue-700]:border-blue-400/50 [&_.dark\\:border-green-700]:border-green-400/50 [&_.dark\\:border-purple-700]:border-purple-400/50 [&_.dark\\:border-orange-700]:border-orange-400/50 [&_.dark\\:border-yellow-700]:border-yellow-400/50 [&_.dark\\:border-pink-700]:border-pink-400/50 [&_.dark\\:border-gray-600]:border-gray-400/50">
            <LinkedEntitiesDisplay
              tripId={tripId}
              entityType="PHOTO"
              entityId={photo.id}
              excludeTypes={['PHOTO']}
              compact
              maxItemsPerType={3}
            />
          </div>
        )}
      </div>

      {/* Zoom and action controls */}
      <div className="pointer-events-auto flex items-center gap-2">
        {/* Zoom controls - hidden on small screens and for videos */}
        {!isVideo && (
          <div className="hidden sm:flex items-center bg-black/50 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={onZoomOut}
              disabled={zoom <= 1}
              className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-white hover:bg-white/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              aria-label="Zoom out"
            >
              <Icon name="zoomOut" />
            </button>
            <span className="px-2 text-white text-sm min-w-[3rem] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={onZoomIn}
              disabled={zoom >= 4}
              className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-white hover:bg-white/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              aria-label="Zoom in"
            >
              <Icon name="zoomIn" />
            </button>
            {zoom > 1 && (
              <button
                type="button"
                onClick={onResetZoom}
                className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-white hover:bg-white/20 border-l border-white/20 transition-colors"
                aria-label="Reset zoom"
              >
                <Icon name="refresh" />
              </button>
            )}
          </div>
        )}

        {/* Divider - hidden on small screens and for videos */}
        {!isVideo && <div className="hidden sm:block w-px h-8 bg-white/30" />}

        {/* Action buttons */}
        <div className="flex gap-2">
          {/* Details button */}
          <button
            type="button"
            onClick={onShowDetails}
            className="p-3 text-white bg-black/50 hover:bg-white/20 rounded-lg transition-colors"
            aria-label="View photo details"
            title="View details"
          >
            <Icon name="info" />
          </button>
          {/* Editors get a toggle; view-only users only see that the photo is starred */}
          <FavoriteStarButton
            variant="toolbar"
            readOnly={!onToggleFavorite}
            isFavorite={photo.isFavorite === true}
            onToggle={onToggleFavorite ?? (() => {})}
          />
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="p-3 text-white bg-black/50 hover:bg-white/20 rounded-lg transition-colors"
              aria-label="Edit caption"
            >
              <Icon name="edit" />
            </button>
          )}
          {tripId && (
            <div className="bg-black/50 rounded-lg">
              <LinkButton
                tripId={tripId}
                entityType="PHOTO"
                entityId={photo.id}
                linkSummary={linkSummary}
                onUpdate={onLinksUpdated}
                className="text-white hover:text-blue-400"
              />
            </div>
          )}
          {showCoverButton && onSetCover && (
            <button
              type="button"
              onClick={onSetCover}
              className="p-3 text-white bg-black/50 hover:bg-green-600/70 rounded-lg transition-colors"
              aria-label="Set as cover photo"
            >
              <Icon name="photo" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="p-3 text-white bg-black/50 hover:bg-red-600/70 rounded-lg transition-colors"
              aria-label="Delete photo"
            >
              <Icon name="delete" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
