/**
 * Clears out form drafts that older versions left in this browser.
 *
 * Form drafts were kept in IndexedDB (localStorage as a fallback) for 24 hours. Drafts are no
 * longer written, so this only removes the expired ones that are still stored.
 */

import { cleanupExpiredDraftsFromDb, isIndexedDBAvailable } from '../lib/localStorageMigration';
import { debugLogger } from './debugLogger';

const DRAFT_PREFIX = 'travel-life-draft-';
const DRAFT_EXPIRY_HOURS = 24;
const DRAFT_EXPIRY_MS = DRAFT_EXPIRY_HOURS * 60 * 60 * 1000;

// Cache whether IndexedDB is available
let indexedDBAvailable: boolean | null = null;

function checkIndexedDBAvailable(): boolean {
  if (indexedDBAvailable === null) {
    indexedDBAvailable = isIndexedDBAvailable();
  }
  return indexedDBAvailable;
}

/**
 * Clean up all expired drafts from storage
 * Call this on app load to prevent stale data accumulation
 */
export function cleanupExpiredDrafts(): void {
  // Clean up localStorage
  try {
    const now = Date.now();
    const keysToRemove: string[] = [];

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(DRAFT_PREFIX)) {
        const stored = localStorage.getItem(key);
        if (stored) {
          try {
            const draftData = JSON.parse(stored);
            if (now - draftData.savedAt > DRAFT_EXPIRY_MS) {
              keysToRemove.push(key);
            }
          } catch {
            // Invalid JSON, remove the key
            keysToRemove.push(key);
          }
        }
      }
    }

    keysToRemove.forEach(key => localStorage.removeItem(key));

    if (keysToRemove.length > 0) {
      debugLogger.log(`Cleaned up ${keysToRemove.length} expired draft(s) from localStorage`, {
        component: 'draftStorage',
      });
    }
  } catch (error) {
    console.warn('Could not cleanup expired drafts from localStorage:', error);
  }

  // Clean up IndexedDB
  if (checkIndexedDBAvailable()) {
    cleanupExpiredDraftsFromDb()
      .then(count => {
        if (count > 0) {
          debugLogger.log(`Cleaned up ${count} expired draft(s) from IndexedDB`, {
            component: 'draftStorage',
          });
        }
      })
      .catch(error => {
        console.warn('Could not cleanup expired drafts from IndexedDB:', error);
      });
  }
}
