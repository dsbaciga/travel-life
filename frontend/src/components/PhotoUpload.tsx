import { useState, useEffect, useRef, useCallback, type ReactElement } from "react";
import { createPortal } from "react-dom";
import type { ImmichAsset, ImmichAlbum } from "../types/immich";
import photoService from "../services/photo.service";
import immichService from "../services/immich.service";
import googleAuthService from "../services/googleAuth.service";
import ImmichBrowser from "./ImmichBrowser";
import GooglePhotosBrowser from "./GooglePhotosBrowser";
import DragDropUpload from "./DragDropUpload";
import { useDragDropOverlay } from "../hooks/useDragDropOverlay";
import { PhotoSourcePicker } from "./CameraCapture";
import { useConfetti } from "../hooks/useConfetti";
import toast from "react-hot-toast";
import { parseDuration } from "../utils/duration";
import Icon from "./ui/Icon";
import Modal from "./Modal";
import PlacePicker from "./PlacePicker";
import { useInvalidatePlaces } from "../hooks/usePlaces";
import { debugLogger } from "../utils/debugLogger";

/**
 * A pending file paired with a stable id. The id is used as the React key so
 * that removing an item from the middle of the list does not make React reuse
 * a previous file's DOM node (and its preview) for a different file.
 */
interface SelectedFile {
  id: string;
  file: File;
}

let nextSelectedFileId = 0;
const createSelectedFile = (file: File): SelectedFile => ({
  id: `file-${nextSelectedFileId++}`,
  file,
});

interface PhotoUploadProps {
  tripId: number;
  onPhotoUploaded: () => void;
  tripStartDate?: string;
  tripEndDate?: string;
  tripTimezone?: string | null;
  existingImmichAssetIds?: Set<string>;
  existingGooglePhotosIds?: Set<string>;
  /**
   * Render only the form (no card, no heading, no page-wide drop overlay), for
   * use inside a dialog whose owner already handles dropped files.
   */
  embedded?: boolean;
  /** Files to stage right away, e.g. ones dropped on the page. */
  initialFiles?: File[] | null;
  /** Called once `initialFiles` have been staged, so the owner can clear them. */
  onInitialFilesConsumed?: () => void;
  /** Called after photos were added, so a dialog around the form can close. */
  onClose?: () => void;
  /** Reports whether an upload is running (a dialog should not close mid-upload). */
  onUploadingChange?: (isUploading: boolean) => void;
}

export default function PhotoUpload({
  tripId,
  onPhotoUploaded,
  tripStartDate,
  tripEndDate,
  tripTimezone,
  existingImmichAssetIds,
  existingGooglePhotosIds,
  embedded = false,
  initialFiles = null,
  onInitialFilesConsumed,
  onClose,
  onUploadingChange,
}: PhotoUploadProps) {
  const [selectedFiles, setSelectedFiles] = useState<SelectedFile[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  // One optional place that applies to every photo in this upload or import.
  const [locationId, setLocationId] = useState<number | null>(null);
  const invalidatePlaces = useInvalidatePlaces(tripId);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [showImmichBrowser, setShowImmichBrowser] = useState(false);
  const [immichConfigured, setImmichConfigured] = useState(false);
  const [showGooglePhotosBrowser, setShowGooglePhotosBrowser] = useState(false);
  const [googlePhotosConnected, setGooglePhotosConnected] = useState(false);
  const { isDraggingFiles, setupListeners } = useDragDropOverlay();
  const { triggerConfetti } = useConfetti();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  // Photos at a place show up under its city, so refresh the Places view too.
  const finishUpload = useCallback(() => {
    invalidatePlaces();
    onPhotoUploaded();
  }, [invalidatePlaces, onPhotoUploaded]);

  // Cleanup: abort pending requests on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    checkImmichSettings();
  }, []);

  // Create and cleanup preview URLs when files change
  useEffect(() => {
    // Create URLs for new files
    const urls = selectedFiles.map(({ file }) => URL.createObjectURL(file));
    setPreviewUrls(urls);

    // Cleanup previous URLs on change or unmount
    return () => {
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [selectedFiles]);

  useEffect(() => {
    // Standalone: own the page-wide drag-and-drop overlay. Embedded: the owner
    // of the dialog has one already, and two would both handle the same drop.
    if (embedded) return;
    const cleanup = setupListeners();
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded]); // setupListeners is stable from custom hook

  useEffect(() => {
    onUploadingChange?.(isUploading);
  }, [isUploading, onUploadingChange]);

  // Stage files handed in by the owner (a drop on the page), then tell it so.
  useEffect(() => {
    if (!initialFiles || initialFiles.length === 0) return;
    setSelectedFiles((prev) => [...prev, ...initialFiles.map(createSelectedFile)]);
    onInitialFilesConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  const checkImmichSettings = async () => {
    const [immichResult, gpResult] = await Promise.allSettled([
      immichService.getSettings(),
      googleAuthService.getSettings(),
    ]);
    if (immichResult.status === "fulfilled") {
      setImmichConfigured(immichResult.value.immichConfigured);
    } else {
      console.error("Failed to check Immich settings:", immichResult.reason);
    }
    if (gpResult.status === "fulfilled") {
      setGooglePhotosConnected(gpResult.value.features.photos.connected);
    }
  };


  const handleFilesDropped = (files: File[]) => {
    setSelectedFiles((prev) => [...prev, ...files.map(createSelectedFile)]);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      handleFilesDropped(files);
      // Reset input so the same file can be selected again
      e.target.value = "";
    }
  };

  const handleSelectPhotosClick = () => {
    if (selectedFiles.length === 0) {
      // No files selected - open file picker
      fileInputRef.current?.click();
    } else {
      // Files selected - upload them
      handleUpload();
    }
  };

  const handleImmichSelect = async (assets: ImmichAsset[]) => {
    setIsUploading(true);
    setUploadProgress(0);

    try {
      // USE_BATCH_API_THRESHOLD: When to switch from individual API calls to batch endpoint
      // MAX_PHOTOS_PER_REQUEST: Maximum photos per HTTP request to avoid timeouts
      const USE_BATCH_API_THRESHOLD = 250;
      const MAX_PHOTOS_PER_REQUEST = 500;

      if (assets.length >= USE_BATCH_API_THRESHOLD) {
        // Use batch endpoint for large selections with chunking
        debugLogger.log(`[PhotoUpload] Using batch endpoint for ${assets.length} assets`, {
          component: "PhotoUpload",
        });

        const batchData = assets.map((asset) => ({
          immichAssetId: asset.id,
          mediaType: asset.type === 'VIDEO' ? 'video' as const : 'image' as const,
          duration: asset.duration ? parseDuration(asset.duration) : undefined,
          caption: assets.length === 1 ? caption || undefined : undefined,
          takenAt: asset.exifInfo?.dateTimeOriginal || asset.fileCreatedAt,
          latitude: asset.exifInfo?.latitude ?? undefined,
          longitude: asset.exifInfo?.longitude ?? undefined,
        }));

        // Split into chunks to avoid request timeout
        const chunks = [];
        for (let i = 0; i < batchData.length; i += MAX_PHOTOS_PER_REQUEST) {
          chunks.push(batchData.slice(i, i + MAX_PHOTOS_PER_REQUEST));
        }

        debugLogger.log(
          `[PhotoUpload] Split ${assets.length} photos into ${chunks.length} chunks of up to ${MAX_PHOTOS_PER_REQUEST}`,
          { component: "PhotoUpload" }
        );

        // Process chunks sequentially with progress tracking
        let totalSuccessful = 0;
        let totalFailed = 0;
        const allErrors: string[] = [];

        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          const chunkNumber = i + 1;

          debugLogger.log(
            `[PhotoUpload] Processing chunk ${chunkNumber}/${chunks.length} (${chunk.length} photos)`,
            { component: "PhotoUpload" }
          );
          toast.loading(
            `Linking photos: chunk ${chunkNumber}/${chunks.length} (${totalSuccessful + totalFailed}/${assets.length})`,
            { id: 'batch-progress' }
          );

          try {
            const result = await photoService.linkImmichPhotosBatch({
              tripId,
              locationId,
              assets: chunk,
            });

            totalSuccessful += result.successful;
            totalFailed += result.failed;
            allErrors.push(...result.errors);

            // Update progress
            const progress = ((i + 1) / chunks.length) * 100;
            setUploadProgress(progress);

            debugLogger.log(
              `[PhotoUpload] Chunk ${chunkNumber} complete: ${result.successful} successful, ${result.failed} failed`,
              { component: "PhotoUpload" }
            );
          } catch (chunkErr) {
            console.error(`[PhotoUpload] Chunk ${chunkNumber} failed:`, chunkErr);
            totalFailed += chunk.length;
            allErrors.push(`Chunk ${chunkNumber} failed completely: ${chunkErr instanceof Error ? chunkErr.message : 'Unknown error'}`);
          }
        }

        toast.dismiss('batch-progress');

        debugLogger.log(
          `[PhotoUpload] Batch linking complete: ${totalSuccessful} successful, ${totalFailed} failed out of ${assets.length}`,
          { component: "PhotoUpload" }
        );

        if (totalFailed > 0) {
          toast.error(
            `Linked ${totalSuccessful} of ${assets.length} photos. ${totalFailed} could not be linked.`,
            { duration: 5000 }
          );
          if (allErrors.length > 0) {
            console.error('[PhotoUpload] Errors:', allErrors);
          }
        } else {
          toast.success(`Linked all ${totalSuccessful} photos`);
        }
      } else {
        // Use individual linking for smaller selections
        debugLogger.log(`[PhotoUpload] Using individual linking for ${assets.length} assets`, {
          component: "PhotoUpload",
        });
        for (let i = 0; i < assets.length; i++) {
          const asset = assets[i];
          const takenAt = asset.exifInfo?.dateTimeOriginal || asset.fileCreatedAt;

          await photoService.linkImmichPhoto({
            tripId,
            locationId,
            immichAssetId: asset.id,
            mediaType: asset.type === 'VIDEO' ? 'video' : 'image',
            duration: parseDuration(asset.duration),
            caption: assets.length === 1 ? caption || undefined : undefined,
            takenAt: takenAt ?? undefined,
            latitude: asset.exifInfo?.latitude ?? undefined,
            longitude: asset.exifInfo?.longitude ?? undefined,
          });
          setUploadProgress(((i + 1) / assets.length) * 100);
        }
      }

      setCaption("");
      setUploadProgress(0);
      setShowImmichBrowser(false);
      finishUpload();
      onClose?.();
    } catch (err) {
      console.error("Failed to link Immich photos:", err);
      toast.dismiss();
      toast.error("Couldn't link Immich photos. Try again.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleImportAlbum = async (
    album: ImmichAlbum,
    assets: ImmichAsset[]
  ) => {
    setIsUploading(true);
    setUploadProgress(0);

    try {
      const MAX_PHOTOS_PER_REQUEST = 500; // Max photos per HTTP request

      toast.loading(
        `Importing album "${album.albumName}" with ${assets.length} photos…`,
        { id: 'album-import' }
      );

      // Step 1: Create the album in the trip
      const newAlbum = await photoService.createAlbum({
        tripId,
        name: album.albumName,
        description: album.description || `Imported from Immich`,
      });

      // Step 2: Link all photos/videos from Immich using batch processing
      const batchData = assets.map((asset) => ({
        immichAssetId: asset.id,
        mediaType: asset.type === 'VIDEO' ? 'video' as const : 'image' as const,
        duration: asset.duration ? parseDuration(asset.duration) : undefined,
        caption: undefined,
        takenAt: asset.exifInfo?.dateTimeOriginal || asset.fileCreatedAt,
        latitude: asset.exifInfo?.latitude ?? undefined,
        longitude: asset.exifInfo?.longitude ?? undefined,
      }));

      // Split into chunks to avoid request timeout
      const chunks = [];
      for (let i = 0; i < batchData.length; i += MAX_PHOTOS_PER_REQUEST) {
        chunks.push(batchData.slice(i, i + MAX_PHOTOS_PER_REQUEST));
      }

      debugLogger.log(
        `[PhotoUpload] Album import: Split ${assets.length} photos into ${chunks.length} chunks`,
        { component: "PhotoUpload" }
      );

      // Process chunks sequentially with progress tracking
      const allPhotoIds: number[] = [];
      let totalSuccessful = 0;
      let totalFailed = 0;
      const allErrors: string[] = [];

      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const chunkNumber = i + 1;

        debugLogger.log(
          `[PhotoUpload] Processing chunk ${chunkNumber}/${chunks.length} (${chunk.length} photos)`,
          { component: "PhotoUpload" }
        );
        toast.loading(
          `Importing "${album.albumName}": chunk ${chunkNumber}/${chunks.length} (${totalSuccessful}/${assets.length})`,
          { id: 'album-import' }
        );

        try {
          const result = await photoService.linkImmichPhotosBatch({
            tripId,
            locationId,
            assets: chunk,
          });

          totalSuccessful += result.successful;
          totalFailed += result.failed;
          allPhotoIds.push(...(result.photoIds || []));
          allErrors.push(...result.errors);

          // Update progress
          const progress = ((i + 1) / chunks.length) * 90; // Reserve 10% for album assignment
          setUploadProgress(progress);

          debugLogger.log(
            `[PhotoUpload] Chunk ${chunkNumber} complete: ${result.successful} successful, ${(result.photoIds || []).length} IDs`,
            { component: "PhotoUpload" }
          );
        } catch (chunkErr) {
          console.error(`[PhotoUpload] Chunk ${chunkNumber} failed:`, chunkErr);
          totalFailed += chunk.length;
          allErrors.push(`Chunk ${chunkNumber} failed: ${chunkErr instanceof Error ? chunkErr.message : 'Unknown error'}`);
        }
      }

      if (allErrors.length > 0) {
        console.error('[PhotoUpload] Album import errors:', allErrors);
      }

      // Step 3: Add all photos to the album (in batches if needed)
      if (allPhotoIds.length > 0) {
        toast.loading(
          `Adding ${allPhotoIds.length} photos to album…`,
          { id: 'album-import' }
        );

        // Add photos to album in chunks of 1000
        const ALBUM_MAX_PHOTOS_PER_REQUEST = 1000;
        for (let i = 0; i < allPhotoIds.length; i += ALBUM_MAX_PHOTOS_PER_REQUEST) {
          const photoIdChunk = allPhotoIds.slice(i, i + ALBUM_MAX_PHOTOS_PER_REQUEST);
          await photoService.addPhotosToAlbum(newAlbum.id, {
            photoIds: photoIdChunk,
          });
        }
      }

      setUploadProgress(100);
      setShowImmichBrowser(false);
      toast.dismiss('album-import');

      if (totalFailed > 0) {
        toast.error(
          `Imported album "${album.albumName}" with ${totalSuccessful} of ${assets.length} photos (${totalFailed} failed)`,
          { duration: 5000 }
        );
      } else {
        toast.success(
          `Imported album "${album.albumName}" with ${totalSuccessful} photos`
        );
      }
      finishUpload();
      onClose?.();
    } catch (err) {
      console.error("Failed to import album:", err);
      toast.dismiss('album-import');
      toast.error("Couldn't import album. Try again.");
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleUpload = useCallback(async () => {
    if (selectedFiles.length === 0) return;

    // Abort any previous upload in progress
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsUploading(true);
    setUploadProgress(0);

    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        // Check if aborted before each upload
        if (controller.signal.aborted) return;

        const { file } = selectedFiles[i];
        await photoService.uploadPhoto(file, {
          tripId,
          caption: selectedFiles.length === 1 ? caption : undefined,
          locationId: locationId ?? undefined,
        }, { signal: controller.signal });

        if (!isMountedRef.current) return;
        setUploadProgress(((i + 1) / selectedFiles.length) * 100);
      }

      if (!isMountedRef.current) return;

      // Reset form
      setSelectedFiles([]);
      setCaption("");
      setUploadProgress(0);

      // Celebrate successful upload
      triggerConfetti('photo');

      finishUpload();
      onClose?.();
    } catch {
      if (!isMountedRef.current || controller.signal.aborted) return;
      toast.error("Couldn't upload photos. Try again.");
    } finally {
      if (isMountedRef.current) {
        setIsUploading(false);
      }
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [selectedFiles, tripId, caption, locationId, triggerConfetti, finishUpload, onClose]);

  // Inside the dialog the browser goes to <body>, so it covers the dialog
  // instead of being positioned (and clipped) by it.
  const inLayer = (node: ReactElement) =>
    embedded ? createPortal(node, document.body) : node;

  const externalSourceButtons = (immichConfigured || googlePhotosConnected) && (
    <div className="flex flex-wrap items-center gap-2">
      {immichConfigured && (
        <button
          type="button"
          onClick={() => setShowImmichBrowser(true)}
          disabled={isUploading}
          className="btn-ghost-sm"
        >
          Browse Immich
        </button>
      )}
      {googlePhotosConnected && (
        <button
          type="button"
          onClick={() => setShowGooglePhotosBrowser(true)}
          disabled={isUploading}
          className="btn-ghost-sm"
        >
          Import from Google Photos
        </button>
      )}
    </div>
  );

  return (
    <>
      <div className={embedded ? "" : "panel"}>
        {embedded ? (
          externalSourceButtons && <div className="mb-3 flex justify-end">{externalSourceButtons}</div>
        ) : (
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-charcoal dark:text-white">
              Add photos &amp; videos
            </h3>
            {externalSourceButtons}
          </div>
        )}

        {/* Hidden file input for manual selection */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*,.dng"
          multiple
          onChange={handleFileInputChange}
          className="hidden"
          aria-label="Select photos and videos to upload"
        />

        <div className="space-y-4">
          {/* Mobile Photo Source Picker - Shows on small screens */}
          <div className="md:hidden">
            <PhotoSourcePicker
              onFilesSelected={handleFilesDropped}
              multiple={true}
              disabled={isUploading}
            />
          </div>

          {/* Desktop Drag and Drop Upload - Shows on medium+ screens */}
          <div className="hidden md:block">
            <DragDropUpload
              onFilesSelected={handleFilesDropped}
              accept="image/*,video/*,.dng"
              multiple
              disabled={isUploading}
              text="Drag and drop photos or videos here"
              subtext="or click to browse from your computer"
            />
          </div>

          {selectedFiles.length > 0 && (
            <div className="text-center">
              <p className="text-sm font-semibold tabular-nums text-charcoal dark:text-warm-gray">
                {selectedFiles.length} {selectedFiles.length === 1 ? "file" : "files"} ready to upload
              </p>
            </div>
          )}

          {/* Preview */}
          {selectedFiles.length > 0 && (
            <div className="grid grid-cols-4 gap-2">
              {selectedFiles.map(({ id, file }, index) => (
                <div key={id} className="relative aspect-square overflow-hidden rounded-xl border border-gray-200 bg-cream dark:border-dusk-700 dark:bg-navy-900">
                  {file.type.startsWith('video/') ? (
                    <div className="w-full h-full bg-navy-900 flex items-center justify-center relative">
                      <video
                        src={previewUrls[index] || ''}
                        className="w-full h-full object-cover"
                        muted
                        aria-label={`Video preview ${index + 1}: ${file.name}`}
                      />
                      {/* Video indicator overlay */}
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="bg-black/50 rounded-full p-2">
                          <Icon name="play" size={24} className="text-white" />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <img
                      src={previewUrls[index] || ''}
                      alt={`Preview ${index + 1}`}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <button
                    onClick={() =>
                      setSelectedFiles((prev) =>
                        prev.filter((entry) => entry.id !== id)
                      )
                    }
                    type="button"
                    aria-label={`Remove ${file.type.startsWith('video/') ? 'video' : 'photo'} ${index + 1}`}
                    className="focus-ring absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-navy-950/70 text-white hover:bg-navy-950"
                    disabled={isUploading}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Place: applies to every photo in this upload or Immich import */}
          <div>
            <label
              htmlFor="photo-upload-place"
              className="label"
            >
              Place (optional)
            </label>
            <PlacePicker
              id="photo-upload-place"
              tripId={tripId}
              value={locationId}
              onChange={(placeId) => setLocationId(placeId)}
              disabled={isUploading}
            />
          </div>

          {/* Caption (only for single upload) */}
          {selectedFiles.length === 1 && (
            <div>
              <label
                htmlFor="photo-upload-caption"
                className="label"
              >
                Caption
              </label>
              <textarea
                id="photo-upload-caption"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                rows={2}
                className="input"
                placeholder="Add a caption…"
                disabled={isUploading}
              />
            </div>
          )}

          {/* Upload Progress */}
          {isUploading && (
            <div>
              <div className="h-2 w-full rounded-full bg-gray-200 dark:bg-dusk-700">
                <div
                  className="h-2 rounded-full bg-primary-600 transition-[width] dark:bg-gold"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <p className="mt-1 text-center text-sm tabular-nums text-slate dark:text-dusk-300">
                Uploading… {Math.round(uploadProgress)}%
              </p>
            </div>
          )}

          {/* Upload Button */}
          <button
            type="button"
            onClick={handleSelectPhotosClick}
            disabled={isUploading}
            className="btn btn-primary btn-sm w-full"
          >
            {isUploading
              ? "Uploading…"
              : selectedFiles.length > 0
              ? `Upload ${selectedFiles.length} photo${
                  selectedFiles.length !== 1 ? "s" : ""
                }`
              : "Select photos to upload"}
          </button>
        </div>
      </div>

      {showImmichBrowser &&
        inLayer(

        <ImmichBrowser
          onSelect={handleImmichSelect}
          onImportAlbum={handleImportAlbum}
          onClose={() => setShowImmichBrowser(false)}
          tripStartDate={tripStartDate}
          tripEndDate={tripEndDate}
          tripTimezone={tripTimezone}
          linkedAssetIds={existingImmichAssetIds}
          tripId={tripId}
          onBulkImported={(summary) => {
            // Refresh the gallery but keep the browser open so the user can see the result.
            if (summary.linked > 0) finishUpload();
          }}
        />
        )}

      {showGooglePhotosBrowser &&
        inLayer(
          <GooglePhotosBrowser
            tripId={tripId}
            locationId={locationId}
            caption={caption}
            existingGooglePhotosIds={existingGooglePhotosIds}
            onImported={finishUpload}
            onClose={() => setShowGooglePhotosBrowser(false)}
          />
        )}

      {/* Global drag-and-drop overlay */}
      {!embedded && isDraggingFiles && (
        <DragDropUpload
          onFilesSelected={handleFilesDropped}
          accept="image/*,video/*,.dng"
          multiple
          overlay
        />
      )}
    </>
  );
}

interface PhotoUploadModalProps extends Omit<PhotoUploadProps, "embedded" | "onClose"> {
  isOpen: boolean;
  onClose: () => void;
}

/** The upload form in a dialog: the trip's Photos view "Add photos" window. */
export function PhotoUploadModal({
  isOpen,
  onClose,
  onUploadingChange,
  ...uploadProps
}: PhotoUploadModalProps) {
  const [busy, setBusy] = useState(false);
  const handleUploadingChange = useCallback(
    (value: boolean) => {
      setBusy(value);
      onUploadingChange?.(value);
    },
    [onUploadingChange]
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add photos"
      icon="cloudUpload"
      maxWidth="2xl"
      animate
      closeOnBackdropClick={!busy}
      closeOnEscape={!busy}
      showCloseButton={!busy}
    >
      <PhotoUpload
        {...uploadProps}
        embedded
        onClose={onClose}
        onUploadingChange={handleUploadingChange}
      />
    </Modal>
  );
}
