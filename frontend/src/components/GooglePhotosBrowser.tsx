import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import googlePhotosService from '../services/googlePhotos.service';
import type { GooglePickedMediaItem, GooglePickerSession } from '../types/googlePhotos';
import Modal from './Modal';
import LoadingSpinner from './LoadingSpinner';
import Notice from './ui/Notice';

interface GooglePhotosBrowserProps {
  tripId: number;
  locationId?: number | null;
  caption?: string;
  existingGooglePhotosIds?: Set<string>;
  onImported: () => void;
  onClose: () => void;
}

const MAX_POLL_DURATION_MS = 15 * 60 * 1000; // 15 minutes safety cap
// Each request downloads its photos one by one on the server, so keep requests small
// enough to finish well inside the 120 s axios and proxy timeouts.
const IMPORT_BATCH_SIZE = 10;

function parsePollIntervalMs(pollInterval?: string): number {
  if (!pollInterval) return 4000;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(pollInterval.trim());
  if (!match) return 4000;
  const ms = Math.round(Number(match[1]) * 1000);
  return Math.min(Math.max(ms, 2000), 15000);
}

export default function GooglePhotosBrowser({
  tripId,
  locationId = null,
  caption = '',
  existingGooglePhotosIds,
  onImported,
  onClose,
}: GooglePhotosBrowserProps) {
  const [step, setStep] = useState<'idle' | 'starting' | 'waiting' | 'preview' | 'importing'>('idle');
  const [session, setSession] = useState<GooglePickerSession | null>(null);
  const [items, setItems] = useState<GooglePickedMediaItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  // Items imported by this dialog, so they show as "Already in trip" before the parent refreshes
  const [importedIds, setImportedIds] = useState<Set<string>>(new Set());

  const pollTimerRef = useRef<number | null>(null);
  const pollGenRef = useRef(0);
  const mountedRef = useRef(true);
  const isImportingRef = useRef(false);
  const activeSessionIdRef = useRef<string | null>(null);

  const stopPolling = useCallback(() => {
    pollGenRef.current += 1;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const cleanupActiveSession = useCallback(() => {
    const id = activeSessionIdRef.current;
    if (id && !isImportingRef.current) {
      activeSessionIdRef.current = null;
      void googlePhotosService.deletePickerSession(id).catch(() => {});
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPolling();
      cleanupActiveSession();
    };
  }, [stopPolling, cleanupActiveSession]);

  const loadPickedItems = useCallback(
    async (sessionId: string, gen: number) => {
      try {
        const allItems: GooglePickedMediaItem[] = [];
        let pageToken: string | undefined;
        do {
          const res = await googlePhotosService.listPickedItems(sessionId, pageToken);
          if (!mountedRef.current || pollGenRef.current !== gen) return;
          allItems.push(...res.mediaItems);
          pageToken = res.nextPageToken;
        } while (pageToken);

        setItems(allItems);
        const nonDuplicates = new Set(
          allItems
            .filter((item) => !existingGooglePhotosIds?.has(item.id))
            .map((item) => item.id)
        );
        setSelectedIds(nonDuplicates);
        setStep('preview');
      } catch (err: unknown) {
        if (!mountedRef.current || pollGenRef.current !== gen) return;
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          "Couldn't load the selected photos. Try again.";
        setError(msg);
        setStep('idle');
      }
    },
    [existingGooglePhotosIds]
  );

  const pollSession = useCallback(
    (sessionId: string, intervalMs: number, gen: number, deadlineMs: number) => {
      if (!mountedRef.current || pollGenRef.current !== gen) return;

      if (Date.now() >= deadlineMs) {
        stopPolling();
        cleanupActiveSession();
        setError('That Google Photos selection timed out. Open the picker to start again.');
        setStep('idle');
        return;
      }

      pollTimerRef.current = window.setTimeout(async () => {
        if (!mountedRef.current || pollGenRef.current !== gen) return;
        try {
          const updated = await googlePhotosService.getPickerSession(sessionId);
          if (!mountedRef.current || pollGenRef.current !== gen) return;
          setSession(updated);
          if (updated.mediaItemsSet) {
            await loadPickedItems(sessionId, gen);
            return;
          }
          const nextInterval = parsePollIntervalMs(updated.pollingConfig?.pollInterval) || intervalMs;
          pollSession(sessionId, nextInterval, gen, deadlineMs);
        } catch (err: unknown) {
          if (!mountedRef.current || pollGenRef.current !== gen) return;
          stopPolling();
          cleanupActiveSession();
          const msg =
            (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
            'The Google Photos session ended. Start a new selection.';
          setError(msg);
          setStep('idle');
        }
      }, intervalMs);
    },
    [loadPickedItems, stopPolling, cleanupActiveSession]
  );

  const handleStartPicker = async () => {
    stopPolling();
    cleanupActiveSession();
    const gen = pollGenRef.current;

    setError(null);
    setStep('starting');
    try {
      const created = await googlePhotosService.createPickerSession();
      if (!mountedRef.current || pollGenRef.current !== gen) {
        void googlePhotosService.deletePickerSession(created.id).catch(() => {});
        return;
      }
      setSession(created);
      activeSessionIdRef.current = created.id;
      setStep('waiting');

      const pickerUrl = `${created.pickerUri.replace(/\/+$/, '')}/autoclose`;
      window.open(pickerUrl, '_blank', 'noopener,noreferrer');

      const intervalMs = parsePollIntervalMs(created.pollingConfig?.pollInterval);
      const expireMs = created.expireTime ? Date.parse(created.expireTime) : Number.NaN;
      const deadlineMs = Number.isFinite(expireMs)
        ? Math.min(expireMs, Date.now() + MAX_POLL_DURATION_MS)
        : Date.now() + MAX_POLL_DURATION_MS;

      pollSession(created.id, intervalMs, gen, deadlineMs);
    } catch (err: unknown) {
      if (!mountedRef.current || pollGenRef.current !== gen) return;
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Couldn't open Google Photos Picker. Check your connection in Settings.";
      setError(msg);
      setStep('idle');
    }
  };

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleImport = async () => {
    if (!session || selectedIds.size === 0 || isImportingRef.current) return;
    isImportingRef.current = true;
    const sessionId = session.id;
    const ids = Array.from(selectedIds);
    setStep('importing');
    setError(null);
    setProgress({ done: 0, total: ids.length });

    let importedCount = 0;
    let skippedCount = 0;
    const importedNow = new Set<string>();
    const failedReasons = new Map<string, string>();
    let stoppedEarly: string | null = null;
    let processed = 0;

    // Sequential batches: one request per batch keeps each under the request timeout
    for (let i = 0; i < ids.length; i += IMPORT_BATCH_SIZE) {
      const batchIds = ids.slice(i, i + IMPORT_BATCH_SIZE);
      try {
        const result = await googlePhotosService.importPhotos({
          tripId,
          sessionId,
          mediaItemIds: batchIds,
          locationId,
          caption: caption.trim() || null,
        });
        importedCount += result.imported.length;
        skippedCount += result.skippedDuplicates;
        const failedInBatch = new Set(result.failed.map((f) => f.id));
        result.failed.forEach((f) => failedReasons.set(f.id, f.reason));
        batchIds.forEach((id) => {
          if (!failedInBatch.has(id)) importedNow.add(id);
        });
        processed += batchIds.length;
        if (mountedRef.current) setProgress({ done: processed, total: ids.length });
      } catch (err: unknown) {
        stoppedEarly =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          "Couldn't reach Google Photos to import the rest. Try again.";
        break;
      }
    }

    isImportingRef.current = false;

    // Photos that did arrive must show up even when a later batch failed
    if (importedCount > 0) onImported();

    // Whatever was not imported or already in the trip stays selected for a retry
    const remaining = ids.filter((id) => !importedNow.has(id));

    if (remaining.length === 0) {
      activeSessionIdRef.current = null;
      void googlePhotosService.deletePickerSession(sessionId).catch(() => {});
      if (importedCount > 0) {
        const parts = [`Imported ${importedCount} ${importedCount === 1 ? 'photo' : 'photos'}`];
        if (skippedCount > 0) parts.push(`${skippedCount} already in this trip`);
        toast.success(parts.join(' · '));
      } else {
        toast('All selected photos are already in this trip');
      }
      onClose();
      return;
    }

    if (!mountedRef.current) return;

    if (importedCount > 0) {
      toast.success(`Imported ${importedCount} ${importedCount === 1 ? 'photo' : 'photos'}`);
    }
    setImportedIds((prev) => new Set([...prev, ...importedNow]));
    setSelectedIds(new Set(remaining));
    const firstReason = stoppedEarly ?? failedReasons.values().next().value ?? null;
    setError(
      `${remaining.length} ${remaining.length === 1 ? 'photo' : 'photos'} couldn't be imported. ` +
        `${firstReason ? `${firstReason} ` : ''}Import again to retry just those.`
    );
    setStep('preview');
  };

  const isImporting = step === 'importing';
  const pickerUrl = session ? `${session.pickerUri.replace(/\/+$/, '')}/autoclose` : null;

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title="Import from Google Photos"
      maxWidth="2xl"
      closeOnBackdropClick={!isImporting}
      closeOnEscape={!isImporting}
      showCloseButton={!isImporting}
    >
      <div className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}

        {step === 'idle' && (
          <div className="space-y-4 py-2">
            <p className="text-sm text-slate dark:text-dusk-300">
              Open Google Photos in a new tab to pick the photos you want to add to this trip.
              Travel Life saves a local copy of each photo so it stays available offline.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="btn btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleStartPicker()}
                className="btn btn-primary"
              >
                Open Google Photos Picker
              </button>
            </div>
          </div>
        )}

        {step === 'starting' && (
          <div className="py-8 text-center">
            <LoadingSpinner label="Starting Google Photos Picker…" />
          </div>
        )}

        {step === 'waiting' && (
          <div className="space-y-4 py-4 text-center">
            <LoadingSpinner label="Waiting for your selection in Google Photos…" />
            <p className="text-sm text-slate dark:text-dusk-300">
              Pick your photos in the Google Photos tab and click Done. This window updates
              automatically.
            </p>
            {pickerUrl && (
              <p className="text-xs text-slate dark:text-dusk-400">
                Didn&apos;t see a new tab?{' '}
                <a
                  href={pickerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="focus-ring rounded font-semibold text-primary-600 underline dark:text-teal-300"
                >
                  Open Google Photos Picker
                </a>
              </p>
            )}
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => {
                  stopPolling();
                  cleanupActiveSession();
                  setStep('idle');
                }}
                className="btn btn-secondary"
              >
                Cancel selection
              </button>
            </div>
          </div>
        )}

        {step === 'preview' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-charcoal dark:text-warm-gray">
                Selected {items.length} {items.length === 1 ? 'photo' : 'photos'} (
                {selectedIds.size} to import)
              </span>
              <button
                type="button"
                onClick={() => void handleStartPicker()}
                className="focus-ring rounded text-xs font-semibold text-primary-600 hover:underline dark:text-teal-300"
              >
                Pick different photos
              </button>
            </div>

            {items.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate dark:text-dusk-400">
                No photos were selected. Open the picker again to choose photos.
              </p>
            ) : (
              <div className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                {items.map((item) => {
                  const isDup = (existingGooglePhotosIds?.has(item.id) ?? false) || importedIds.has(item.id);
                  const isChecked = selectedIds.has(item.id);
                  const filename = item.mediaFile.filename || 'Google Photo';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={isDup}
                      aria-pressed={!isDup ? isChecked : undefined}
                      aria-label={
                        isDup
                          ? `${filename} (already in trip)`
                          : `${isChecked ? 'Deselect' : 'Select'} ${filename}`
                      }
                      onClick={() => toggleItem(item.id)}
                      className={`focus-ring group relative aspect-square overflow-hidden rounded-lg border-2 text-left transition ${
                        isDup
                          ? 'cursor-not-allowed border-gray-200 opacity-50 dark:border-dusk-700'
                          : isChecked
                            ? 'border-primary-500 ring-2 ring-primary-500/30'
                            : 'border-transparent hover:border-gray-300 dark:hover:border-dusk-600'
                      }`}
                    >
                      <img
                        src={googlePhotosService.getPreviewThumbnailUrl(item.mediaFile.baseUrl)}
                        alt={filename}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                      {isDup && (
                        <span className="absolute inset-x-1 bottom-1 rounded bg-black/75 px-1.5 py-0.5 text-center text-[10px] font-medium text-white">
                          Already in trip
                        </span>
                      )}
                      {!isDup && isChecked && (
                        <span
                          aria-hidden="true"
                          className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary-600 text-xs font-bold text-white"
                        >
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="btn btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => void handleImport()}
                className="btn btn-primary"
              >
                Import {selectedIds.size} {selectedIds.size === 1 ? 'photo' : 'photos'}
              </button>
            </div>
          </div>
        )}

        {step === 'importing' && (
          <div className="py-8 text-center">
            <LoadingSpinner
              label={`Importing ${progress.done} of ${progress.total} ${progress.total === 1 ? 'photo' : 'photos'}…`}
            />
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
              aria-label="Importing photos"
              className="mx-auto mt-4 h-2 w-full max-w-xs overflow-hidden rounded bg-gray-200 dark:bg-dusk-700"
            >
              <div
                className="h-full bg-primary-600 transition-all"
                style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
