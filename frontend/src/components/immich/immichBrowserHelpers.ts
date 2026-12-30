import type { ImmichAsset } from "../../types/immich";

export interface ThumbnailCache {
  [assetId: string]: string; // Maps asset ID to blob URL
}

export const ITEMS_PER_PAGE = 50;

// Immich's API documents `duration` as a "HH:MM:SS.sss" string, but some
// server versions/endpoints have been observed returning it as a plain
// number of seconds (or omitting it). Handle both defensively so a shape
// mismatch doesn't crash the whole browser.
export function formatAssetDuration(duration: ImmichAsset["duration"]): string | null {
  if (duration === null || duration === undefined || duration === "") {
    return null;
  }
  if (typeof duration === "string") {
    return duration.split(".")[0];
  }
  const totalSeconds = Number(duration);
  if (!Number.isFinite(totalSeconds)) {
    return null;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

// `assets`/`albums` are typed as required arrays, but responses are proxied
// from Immich's API and not runtime-validated. Fail fast with a clear error
// (caught by the surrounding try/catch, which already surfaces a user-facing
// message) instead of silently treating a malformed response as "empty."
export function requireArrayField<T>(value: T[] | null | undefined, fieldName: string): T[] {
  if (!value) {
    throw new Error(`Immich API response is missing the expected "${fieldName}" field`);
  }
  return value;
}

export const tabClass = (active: boolean) =>
  `px-4 py-2 rounded-lg transition-colors ${
    active
      ? "bg-blue-600 text-white"
      : "bg-gray-200 dark:bg-dusk-700 text-gray-700 dark:text-dusk-300 hover:bg-gray-300 dark:hover:bg-dusk-600"
  }`;

export const secondaryButtonClass =
  "px-4 py-2 bg-gray-200 dark:bg-dusk-700 text-gray-700 dark:text-dusk-300 hover:bg-gray-300 dark:hover:bg-dusk-600 rounded-lg transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed";
