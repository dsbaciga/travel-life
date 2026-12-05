import { useCallback, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { foodLogService } from '../services/foodLog.service';
import photoService from '../services/photo.service';
import { MAX_FOOD_PHOTOS, type FoodLogPhoto } from '../types/foodLog';
import type { ImmichAsset } from '../types/immich';
import { immichAssetPayload } from '../utils/foodLogPhotos';

const NO_PHOTOS: FoodLogPhoto[] = [];

/**
 * The photo edits of one meal, held until the meal is saved so Cancel drops them. The photos a
 * meal already has stay on it unless removed here; new files and Immich picks are added on save.
 * Capped at `MAX_FOOD_PHOTOS` across all three.
 */
export function useMealPhotos(existing: FoodLogPhoto[] = NO_PHOTOS) {
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [removedIds, setRemovedIds] = useState<number[]>([]);
  const [immichAssets, setImmichAssets] = useState<ImmichAsset[]>([]);

  const kept = useMemo(
    () => existing.filter((photo) => !removedIds.includes(photo.id)),
    [existing, removedIds]
  );
  const count = kept.length + newFiles.length + immichAssets.length;
  const slotsLeft = MAX_FOOD_PHOTOS - count;
  const dirty = newFiles.length > 0 || removedIds.length > 0 || immichAssets.length > 0;

  // Immich assets already on the meal or already picked: hidden in the browser so none is chosen twice.
  const takenAssetIds = useMemo(() => {
    const ids = new Set<string>(immichAssets.map((asset) => asset.id));
    kept.forEach((photo) => {
      if (photo.immichAssetId) ids.add(photo.immichAssetId);
    });
    return ids;
  }, [immichAssets, kept]);

  const capMessage = `A meal can have up to ${MAX_FOOD_PHOTOS} photos.`;

  const addFiles = useCallback(
    (files: File[]) => {
      const images = files.filter((file) => file.type.startsWith('image/'));
      if (images.length === 0) return;
      if (images.length > slotsLeft) toast.error(capMessage);
      setNewFiles((prev) => [...prev, ...images.slice(0, Math.max(slotsLeft, 0))]);
    },
    [slotsLeft, capMessage]
  );

  const addImmich = useCallback(
    (assets: ImmichAsset[]) => {
      // The browser already hides videos; filter again so a stray one is never staged.
      const fresh = assets.filter((asset) => asset.type !== 'VIDEO' && !takenAssetIds.has(asset.id));
      if (fresh.length > slotsLeft) toast.error(capMessage);
      setImmichAssets((prev) => [...prev, ...fresh.slice(0, Math.max(slotsLeft, 0))]);
    },
    [slotsLeft, takenAssetIds, capMessage]
  );

  const reset = useCallback(() => {
    setNewFiles([]);
    setRemovedIds([]);
    setImmichAssets([]);
  }, []);

  /** Applies the staged removals and additions to a saved meal. Returns how many of them failed. */
  const sync = async (tripId: number, entryId: number): Promise<number> => {
    let failures = 0;
    for (const photoId of removedIds) {
      try {
        await foodLogService.removePhoto(tripId, entryId, photoId);
      } catch {
        failures++;
      }
    }
    // One at a time keeps memory and server load bounded for phone-sized batches.
    const uploadedIds: number[] = [];
    for (const file of newFiles) {
      try {
        const photo = await photoService.uploadPhoto(file, { tripId });
        uploadedIds.push(photo.id);
      } catch {
        failures++;
      }
    }
    if (uploadedIds.length > 0) {
      try {
        await foodLogService.attachPhotos(tripId, entryId, uploadedIds);
      } catch {
        failures += uploadedIds.length;
      }
    }
    if (immichAssets.length > 0) {
      try {
        await foodLogService.attachImmichAssets(tripId, entryId, immichAssets.map(immichAssetPayload));
      } catch {
        failures += immichAssets.length;
      }
    }
    return failures;
  };

  return {
    kept,
    newFiles,
    immichAssets,
    count,
    slotsLeft,
    dirty,
    takenAssetIds,
    addFiles,
    addImmich,
    removeKept: (id: number) => setRemovedIds((prev) => [...prev, id]),
    removeFile: (file: File) => setNewFiles((prev) => prev.filter((f) => f !== file)),
    removeImmich: (id: string) => setImmichAssets((prev) => prev.filter((asset) => asset.id !== id)),
    reset,
    sync,
  };
}

export type MealPhotosDraft = ReturnType<typeof useMealPhotos>;

/** The toast for a meal whose photo changes did not all go through. */
export function mealPhotoFailureMessage(failures: number): string {
  return `The meal was saved, but ${failures} photo ${failures === 1 ? 'change' : 'changes'} didn't go through. Edit the meal to try again.`;
}
