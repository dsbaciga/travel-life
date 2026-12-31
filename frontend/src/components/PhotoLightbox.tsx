import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import type { Photo } from "../types/photo";
import { useTripLinkSummary } from "../hooks/useTripLinkSummary";
import PhotoDetailsPanel from "./PhotoDetailsPanel";
import Icon from "./ui/Icon";
import { CloseOverlayContext, OverlayRootContext } from "../hooks/useOverlayRoot";
import { pushModal, popModal, isTopModal } from "../utils/modalStack";
import {
  classifyRelease,
  clampPan,
  distance,
  DOUBLE_TAP_ZOOM,
  isDoubleTap,
  pinchZoom,
  type Point,
  type TapRecord,
} from "../utils/lightboxGestures";
import { HISTORY_MARKER, useImmichVideoUrl } from "./photo-lightbox/useImmichVideoUrl";
import { PhotoLightboxHeader } from "./photo-lightbox/PhotoLightboxHeader";
import { PhotoLightboxEditForm } from "./photo-lightbox/PhotoLightboxEditForm";
import { PhotoLightboxControls } from "./photo-lightbox/PhotoLightboxControls";

interface TouchStart extends Point {
  time: number;
  onImage: boolean;
  onBackdrop: boolean;
}

interface TouchGesture {
  pointers: Map<number, Point>;
  start: TouchStart | null;
  origin: Point;
  pinch: { distance: number; zoom: number } | null;
  lastTap: TapRecord | null;
}

interface PhotoLightboxProps {
  photo: Photo;
  photos: Photo[];
  getPhotoUrl: (photo: Photo) => string | null;
  onClose: () => void;
  onNavigate: (photo: Photo) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onSetCover?: () => void;
  /** Toggles the favorite star. When omitted the star is read-only (indicator only). */
  onToggleFavorite?: () => void;
  showCoverButton?: boolean;
  editMode?: boolean;
  editCaption?: string;
  onEditCaptionChange?: (caption: string) => void;
  editTakenAt?: string | null;
  onEditTakenAtChange?: (date: string | null) => void;
  /** The place picked while editing (a place of the trip), or null. */
  editLocationId?: number | null;
  onEditLocationChange?: (placeId: number | null) => void;
  onSaveEdit?: () => void;
  onCancelEdit?: () => void;
  tripId?: number;
  onPhotoLinksUpdated?: () => void;
}

export default function PhotoLightbox({
  photo,
  photos,
  getPhotoUrl,
  onClose,
  onNavigate,
  onEdit,
  onDelete,
  onSetCover,
  onToggleFavorite,
  showCoverButton = false,
  editMode = false,
  editCaption = "",
  onEditCaptionChange,
  editTakenAt,
  onEditTakenAtChange,
  editLocationId,
  onEditLocationChange,
  onSaveEdit,
  onCancelEdit,
  tripId,
  onPhotoLinksUpdated,
}: PhotoLightboxProps) {
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [showControls, setShowControls] = useState(true);
  const [showDetails, setShowDetails] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Dialogs opened from here portal into this element, so they cover the photo.
  const [overlayRoot, setOverlayRoot] = useState<HTMLDivElement | null>(null);
  const modalStackIdRef = useRef<number | null>(null);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isTouching, setIsTouching] = useState(false);
  const [expandedCaptionId, setExpandedCaptionId] = useState<number | null>(null);
  const gestureRef = useRef<TouchGesture>({
    pointers: new Map(),
    start: null,
    origin: { x: 0, y: 0 },
    pinch: null,
    lastTap: null,
  });
  const zoomRef = useRef(1);
  const positionRef = useRef({ x: 0, y: 0 });
  const onCloseRef = useRef(onClose);
  const backdropTapRef = useRef(false);

  useEffect(() => {
    zoomRef.current = zoom;
    positionRef.current = position;
    onCloseRef.current = onClose;
  });

  const isVideo = photo.mediaType === 'video';

  const { getLinkSummary, invalidate: invalidateLinkSummary } = useTripLinkSummary(tripId);

  const currentIndex = photos.findIndex((p) => p.id === photo.id);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < photos.length - 1;

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPosition({ x: 0, y: 0 });
    setShowDetails(false);
  }, []);

  const handlePrev = useCallback(() => {
    if (hasPrev) {
      resetZoom();
      onNavigate(photos[currentIndex - 1]);
    }
  }, [hasPrev, currentIndex, photos, onNavigate, resetZoom]);

  const handleNext = useCallback(() => {
    if (hasNext) {
      resetZoom();
      onNavigate(photos[currentIndex + 1]);
    }
  }, [hasNext, currentIndex, photos, onNavigate, resetZoom]);

  const handleZoomIn = useCallback(() => {
    setZoom((prev) => Math.min(prev + 0.5, 4));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((prev) => {
      const newZoom = Math.max(prev - 0.5, 1);
      if (newZoom === 1) {
        setPosition({ x: 0, y: 0 });
      }
      return newZoom;
    });
  }, []);

  const handleWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      if (e.deltaY < 0) {
        handleZoomIn();
      } else {
        handleZoomOut();
      }
    },
    [handleZoomIn, handleZoomOut]
  );

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (editMode) return; // Don't intercept keys in edit mode
      // A dialog opened over the photo owns the keyboard.
      if (!isTopModal(modalStackIdRef.current)) return;

      switch (e.key) {
        case "Escape":
          if (showDetails) {
            setShowDetails(false);
          } else {
            onClose();
          }
          break;
        case "ArrowLeft":
          handlePrev();
          break;
        case "ArrowRight":
          handleNext();
          break;
        case "+":
        case "=":
          handleZoomIn();
          break;
        case "-":
          handleZoomOut();
          break;
        case "0":
          resetZoom();
          break;
        case "i":
        case "I":
          setShowDetails((prev) => !prev);
          break;
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    editMode,
    onClose,
    handlePrev,
    handleNext,
    handleZoomIn,
    handleZoomOut,
    resetZoom,
    showDetails,
  ]);

  // Mouse wheel zoom
  useEffect(() => {
    const container = containerRef.current;
    if (container) {
      container.addEventListener("wheel", handleWheel, { passive: false });
      return () => container.removeEventListener("wheel", handleWheel);
    }
  }, [handleWheel]);

  // Prevent body scroll.
  // Uses the shared modal stack rather than writing document.body directly:
  // the lightbox can open on top of an existing Modal, and an unconditional
  // reset on cleanup would re-enable background scrolling while that modal is
  // still open. The stack restores the original value only when the last
  // modal/lightbox closes.
  useEffect(() => {
    const modalId = pushModal();
    modalStackIdRef.current = modalId;
    return () => {
      popModal(modalId);
      modalStackIdRef.current = null;
    };
  }, []);

  // Browser Back closes the lightbox instead of leaving the page. The history
  // entry is pushed after a tick so a StrictMode remount does not push twice.
  useEffect(() => {
    let pushed = false;
    const timer = setTimeout(() => {
      window.history.pushState({ ...(window.history.state ?? {}), [HISTORY_MARKER]: true }, "");
      pushed = true;
    }, 0);
    const handlePopState = () => {
      if (!pushed) return;
      pushed = false;
      onCloseRef.current();
    };
    window.addEventListener("popstate", handlePopState);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("popstate", handlePopState);
      // Closed from the UI while our entry is still current: drop it.
      if (pushed && window.history.state?.[HISTORY_MARKER]) {
        window.history.back();
      }
    };
  }, []);

  // Auto-hide controls
  useEffect(() => {
    const showControlsTemporarily = () => {
      setShowControls(true);
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
      controlsTimeoutRef.current = setTimeout(() => {
        if (!editMode) {
          setShowControls(false);
        }
      }, 3000);
    };

    showControlsTemporarily();

    const handleMouseMove = () => showControlsTemporarily();
    document.addEventListener("mousemove", handleMouseMove);
    // Touch screens have no mouse movement; any touch brings the controls back.
    document.addEventListener("pointerdown", handleMouseMove);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("pointerdown", handleMouseMove);
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
    };
  }, [editMode]);

  // Pan functionality when zoomed (disabled for videos)
  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoom > 1 && !isVideo) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging && zoom > 1) {
      setPosition({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Touch gestures (the mouse keeps its own drag-to-pan above): swipe to
  // navigate, double-tap to zoom, pinch to zoom, drag to pan when zoomed.
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch" || isVideo) return;
    const g = gestureRef.current;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is best effort; moves still arrive while the finger stays over the container.
    }
    backdropTapRef.current = false;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsTouching(true);
    if (g.pointers.size === 2) {
      const [a, b] = Array.from(g.pointers.values());
      g.pinch = { distance: distance(a, b), zoom: zoomRef.current };
      g.start = null;
    } else if (g.pointers.size === 1) {
      g.pinch = null;
      g.origin = { ...positionRef.current };
      g.start = {
        x: e.clientX,
        y: e.clientY,
        time: Date.now(),
        onImage: e.target === imageRef.current,
        onBackdrop: e.target === e.currentTarget,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") return;
    const g = gestureRef.current;
    if (!g.pointers.has(e.pointerId)) return;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const width = imageRef.current?.offsetWidth ?? 0;
    const height = imageRef.current?.offsetHeight ?? 0;
    if (g.pointers.size >= 2 && g.pinch) {
      const [a, b] = Array.from(g.pointers.values());
      const nextZoom = pinchZoom(g.pinch.zoom, g.pinch.distance, distance(a, b));
      setZoom(nextZoom);
      setPosition((prev) => clampPan(prev, nextZoom, width, height));
    } else if (g.pointers.size === 1 && g.start && zoomRef.current > 1) {
      setPosition(
        clampPan(
          { x: g.origin.x + e.clientX - g.start.x, y: g.origin.y + e.clientY - g.start.y },
          zoomRef.current,
          width,
          height
        )
      );
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") return;
    const g = gestureRef.current;
    if (!g.pointers.delete(e.pointerId)) return;
    if (g.pointers.size > 0) {
      // One finger left after a pinch: it never swipes or taps.
      g.pinch = null;
      g.start = null;
      return;
    }
    setIsTouching(false);
    const start = g.start;
    g.start = null;
    g.pinch = null;
    if (zoomRef.current <= 1.01) {
      setZoom(1);
      setPosition({ x: 0, y: 0 });
    }
    if (!start || e.type !== "pointerup") return;

    const kind = classifyRelease(e.clientX - start.x, e.clientY - start.y, Date.now() - start.time);
    if (kind === "swipe-next" || kind === "swipe-prev") {
      if (zoomRef.current > 1) return;
      if (kind === "swipe-next") handleNext();
      else handlePrev();
      return;
    }
    if (kind !== "tap") return;

    const tap: TapRecord = { x: e.clientX, y: e.clientY, time: Date.now() };
    if (start.onImage && isDoubleTap(g.lastTap, tap)) {
      g.lastTap = null;
      if (zoomRef.current > 1) {
        setZoom(1);
        setPosition({ x: 0, y: 0 });
      } else {
        setZoom(DOUBLE_TAP_ZOOM);
      }
      return;
    }
    g.lastTap = tap;
    // Close from the click that follows, not here: closing now would let that click land on the page underneath.
    backdropTapRef.current = start.onBackdrop && zoomRef.current <= 1;
  };

  const thumbnailUrl = getPhotoUrl(photo);
  // Immich videos: the parent hands us the JPEG thumbnail, which a <video> can't
  // play, so stream the authenticated original instead.
  const needsImmichVideo = isVideo && photo.source === 'immich' && !!photo.immichAssetId;
  const { url: immichVideoUrl, status: immichVideoStatus } = useImmichVideoUrl(
    needsImmichVideo ? photo.immichAssetId : null
  );
  const photoUrl = needsImmichVideo ? immichVideoUrl : thumbnailUrl;
  const isLoadingVideo = needsImmichVideo && immichVideoStatus === 'loading';

  const lightbox = createPortal(
    <div
      ref={setOverlayRoot}
      className="fixed inset-0 z-[100] bg-black"
      role="dialog"
      aria-modal="true"
      aria-label="Photo lightbox"
      style={{ overscrollBehavior: 'contain' }}
    >
      {/* Main image container */}
      <div
        ref={containerRef}
        role="presentation"
        className="absolute inset-0 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onClick={(e) => {
          if (backdropTapRef.current && e.target === e.currentTarget) onClose();
          backdropTapRef.current = false;
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        {photoUrl ? (
          isVideo ? (
            <video
              ref={videoRef}
              src={photoUrl}
              className="max-w-full max-h-full object-contain select-none"
              width={1200}
              height={800}
              controls
              autoPlay
              muted
              playsInline
              preload="metadata"
              onClick={(e) => e.stopPropagation()}
            >
              Your browser does not support this video format. Supported formats: MP4, WebM, OGG.
            </video>
          ) : (
            <img
              ref={imageRef}
              src={photoUrl}
              alt={photo.caption || "Photo"}
              className={`max-w-full max-h-full object-contain select-none ${
                isTouching ? "" : "transition-transform duration-150"
              }`}
              width={1200}
              height={800}
              style={{
                transform: `scale(${zoom}) translate(${position.x / zoom}px, ${
                  position.y / zoom
                }px)`,
              }}
              draggable={false}
            />
          )
        ) : isLoadingVideo ? (
          <div
            className="flex items-center justify-center"
            role="status"
            aria-live="polite"
          >
            <div className="w-12 h-12 border-4 border-white border-t-transparent rounded-full animate-spin" />
            <span className="sr-only">Loading video</span>
          </div>
        ) : (
          <div className="text-center text-gray-400">
            <Icon name="photo" size={96} className="mx-auto mb-4" />
            <p>{isVideo ? 'Video' : 'Photo'} not available</p>
          </div>
        )}
      </div>

      {/* Top controls */}
      <PhotoLightboxHeader
        photo={photo}
        currentIndex={currentIndex}
        totalPhotos={photos.length}
        showControls={showControls}
        expandedCaptionId={expandedCaptionId}
        onToggleCaption={(photoId) =>
          setExpandedCaptionId((id) => (id === photoId ? null : photoId))
        }
        onClose={onClose}
      />

      {/* Navigation arrows */}
      {hasPrev && (
        <button
          type="button"
          onClick={handlePrev}
          className={`absolute left-4 top-1/2 -translate-y-1/2 text-white bg-black/50 hover:bg-black/75 rounded-full w-12 h-12 flex items-center justify-center transition-opacity ${
            showControls ? "opacity-100" : "opacity-0"
          }`}
          aria-label="Previous photo"
        >
          <Icon name="chevronLeft" size={24} />
        </button>
      )}

      {hasNext && (
        <button
          type="button"
          onClick={handleNext}
          className={`absolute right-4 top-1/2 -translate-y-1/2 text-white bg-black/50 hover:bg-black/75 rounded-full w-12 h-12 flex items-center justify-center transition-opacity ${
            showControls ? "opacity-100" : "opacity-0"
          }`}
          aria-label="Next photo"
        >
          <Icon name="chevronRight" size={24} />
        </button>
      )}

      {/* Bottom controls */}
      <div
        className={`absolute bottom-0 left-0 right-0 p-4 pointer-events-none bg-gradient-to-t from-black/70 to-transparent transition-opacity duration-300 ${
          showControls ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="max-w-[1600px] mx-auto">
          {editMode ? (
            /* Edit mode panel */
            <PhotoLightboxEditForm
              editCaption={editCaption}
              onEditCaptionChange={onEditCaptionChange}
              editTakenAt={editTakenAt}
              onEditTakenAtChange={onEditTakenAtChange}
              tripId={tripId}
              editLocationId={editLocationId}
              onEditLocationChange={onEditLocationChange}
              onSaveEdit={onSaveEdit}
              onCancelEdit={onCancelEdit}
            />
          ) : (
            /* Normal controls */
            <PhotoLightboxControls
              photo={photo}
              isVideo={isVideo}
              zoom={zoom}
              tripId={tripId}
              linkSummary={getLinkSummary('PHOTO', photo.id)}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onResetZoom={resetZoom}
              onShowDetails={() => setShowDetails(true)}
              onToggleFavorite={onToggleFavorite}
              onEdit={onEdit}
              onLinksUpdated={() => {
                invalidateLinkSummary();
                onPhotoLinksUpdated?.();
              }}
              showCoverButton={showCoverButton}
              onSetCover={onSetCover}
              onDelete={onDelete}
            />
          )}
        </div>
      </div>

      {/* Keyboard shortcuts help (visible on hover of controls) */}
      <div
        className={`absolute bottom-20 left-1/2 -translate-x-1/2 w-max max-w-[calc(100%-2rem)] pointer-events-none text-white/60 text-xs text-center transition-opacity duration-300 [@media(max-height:500px)]:hidden ${
          showControls && !editMode ? "opacity-100" : "opacity-0"
        }`}
      >
        <p className="[@media(pointer:coarse)]:hidden">
          ← → Navigate • {!isVideo && "+ - Zoom • 0 Reset • "}i Info • ESC Close
        </p>
        <p className="hidden [@media(pointer:coarse)]:block">
          Swipe to navigate{!isVideo && " · Double-tap to zoom"}
        </p>
      </div>

      {/* Photo Details Panel */}
      <PhotoDetailsPanel
        photo={photo}
        isOpen={showDetails}
        onClose={() => setShowDetails(false)}
      />
    </div>,
    document.body
  );

  return (
    <OverlayRootContext.Provider value={overlayRoot}>
      <CloseOverlayContext.Provider value={onClose}>{lightbox}</CloseOverlayContext.Provider>
    </OverlayRootContext.Provider>
  );
}
