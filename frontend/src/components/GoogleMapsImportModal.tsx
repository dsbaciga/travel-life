import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import googleMapsService from '../services/googleMaps.service';
import locationService from '../services/location.service';
import type { NormalizedGeocodeResult, TakeoutParsedPlace } from '../types/googleMaps';
import Modal from './Modal';
import Notice from './ui/Notice';

interface GoogleMapsImportModalProps {
  tripId: number;
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
}

export default function GoogleMapsImportModal({
  tripId,
  isOpen,
  onClose,
  onImported,
}: GoogleMapsImportModalProps) {
  const [activeTab, setActiveTab] = useState<'takeout' | 'url'>('takeout');

  // Takeout state
  const [isParsing, setIsParsing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [places, setPlaces] = useState<TakeoutParsedPlace[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [resolveMissing, setResolveMissing] = useState(true);
  const [takeoutError, setTakeoutError] = useState<string | null>(null);

  // URL state
  const [mapsUrl, setMapsUrl] = useState('');
  const [isResolvingUrl, setIsResolvingUrl] = useState(false);
  const [resolvedPlace, setResolvedPlace] = useState<NormalizedGeocodeResult | null>(null);
  const [isSavingUrlPlace, setIsSavingUrlPlace] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  // Reset modal state whenever it closes or the target trip changes
  useEffect(() => {
    if (!isOpen) {
      setActiveTab('takeout');
      setPlaces([]);
      setSelectedIndices(new Set());
      setTakeoutError(null);
      setMapsUrl('');
      setResolvedPlace(null);
      setUrlError(null);
    }
  }, [isOpen, tripId]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTakeoutError(null);
    setIsParsing(true);
    try {
      const preview = await googleMapsService.previewTakeout(tripId, file);
      setPlaces(preview.places);
      setSelectedIndices(
        new Set(preview.places.filter((p) => !p.isDuplicate).map((p) => p.index))
      );
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Couldn't read that file. Upload a Google Takeout JSON or CSV file.";
      setTakeoutError(msg);
      setPlaces([]);
      setSelectedIndices(new Set());
    } finally {
      setIsParsing(false);
      e.target.value = '';
    }
  };

  const toggleIndex = (idx: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleCommitTakeout = async () => {
    const chosen = places.filter((p) => selectedIndices.has(p.index));
    if (chosen.length === 0) return;

    setIsCommitting(true);
    setTakeoutError(null);
    try {
      const result = await googleMapsService.commitTakeout({
        tripId,
        resolveMissingCoordinates: resolveMissing,
        places: chosen.map((p) => ({
          name: p.name,
          address: p.address,
          countryCode: p.countryCode,
          latitude: p.latitude,
          longitude: p.longitude,
          notes: p.notes,
          googleMapsUrl: p.googleMapsUrl,
          googlePlaceId: p.googlePlaceId,
        })),
      });

      const noun = result.importedCount === 1 ? 'place' : 'places';
      const msg =
        result.skippedDuplicates > 0
          ? `Imported ${result.importedCount} ${noun} (${result.skippedDuplicates} already in this trip)`
          : `Imported ${result.importedCount} ${noun}`;
      toast.success(msg);
      setPlaces([]);
      setSelectedIndices(new Set());
      onImported();
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Couldn't import places. Try again.";
      setTakeoutError(msg);
    } finally {
      setIsCommitting(false);
    }
  };

  const handleResolveUrl = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!mapsUrl.trim()) return;
    setIsResolvingUrl(true);
    setUrlError(null);
    setResolvedPlace(null);
    try {
      const place = await googleMapsService.resolveGoogleMapsUrl(mapsUrl.trim());
      setResolvedPlace(place);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Couldn't read that Google Maps link. Check the URL and try again.";
      setUrlError(msg);
    } finally {
      setIsResolvingUrl(false);
    }
  };

  const handleSaveResolvedPlace = async () => {
    if (!resolvedPlace) return;
    setIsSavingUrlPlace(true);
    setUrlError(null);
    try {
      await locationService.createLocation({
        tripId,
        name: resolvedPlace.name,
        address: resolvedPlace.displayName,
        latitude: resolvedPlace.latitude,
        longitude: resolvedPlace.longitude,
        city: resolvedPlace.address?.city,
        countryCode: resolvedPlace.address?.countryCode,
      });
      toast.success(`Added ${resolvedPlace.name}`);
      setMapsUrl('');
      setResolvedPlace(null);
      onImported();
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Couldn't save that place. Try again.";
      setUrlError(msg);
    } finally {
      setIsSavingUrlPlace(false);
    }
  };

  const isBusy = isCommitting || isSavingUrlPlace;
  const missingCoordsCount = places.filter(
    (p) => selectedIndices.has(p.index) && p.needsGeocoding
  ).length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Import from Google Maps"
      maxWidth="xl"
      closeOnBackdropClick={!isBusy}
      closeOnEscape={!isBusy}
      showCloseButton={!isBusy}
    >
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Google Maps import method"
          className="flex gap-2 border-b border-gray-200 pb-2 dark:border-dusk-700"
        >
          <button
            type="button"
            role="tab"
            id="google-import-tab-takeout"
            aria-selected={activeTab === 'takeout'}
            aria-controls="google-import-panel-takeout"
            onClick={() => setActiveTab('takeout')}
            className={`focus-ring rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === 'takeout'
                ? 'bg-primary-100 text-primary-800 dark:bg-teal-900/40 dark:text-teal-200'
                : 'text-slate hover:bg-gray-100 dark:text-dusk-300 dark:hover:bg-navy-800'
            }`}
          >
            Google Takeout file
          </button>
          <button
            type="button"
            role="tab"
            id="google-import-tab-url"
            aria-selected={activeTab === 'url'}
            aria-controls="google-import-panel-url"
            onClick={() => setActiveTab('url')}
            className={`focus-ring rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === 'url'
                ? 'bg-primary-100 text-primary-800 dark:bg-teal-900/40 dark:text-teal-200'
                : 'text-slate hover:bg-gray-100 dark:text-dusk-300 dark:hover:bg-navy-800'
            }`}
          >
            Paste Google Maps link
          </button>
        </div>

        {activeTab === 'takeout' && (
          <div
            role="tabpanel"
            id="google-import-panel-takeout"
            aria-labelledby="google-import-tab-takeout"
            className="space-y-4"
          >
            <p className="text-sm text-slate dark:text-dusk-300">
              Upload <code className="text-xs">Saved Places.json</code> from Google Takeout or any
              saved list <code className="text-xs">.csv</code> such as Favorites or Want to go.
            </p>

            <div>
              <label className="label" htmlFor="google-takeout-file">
                Takeout file (.json or .csv)
              </label>
              <input
                id="google-takeout-file"
                type="file"
                accept=".json,.geojson,.csv"
                onChange={(e) => void handleFileChange(e)}
                disabled={isParsing || isCommitting}
                className="block w-full text-sm text-charcoal file:mr-3 file:rounded-md file:border-0 file:bg-primary-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-700 hover:file:bg-primary-100 dark:text-warm-gray dark:file:bg-navy-800 dark:file:text-teal-300 dark:hover:file:bg-navy-700"
              />
            </div>

            {takeoutError && <Notice tone="error">{takeoutError}</Notice>}

            {isParsing && (
              <p className="text-sm text-slate dark:text-dusk-400">Reading Takeout file…</p>
            )}

            {places.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate dark:text-dusk-400">
                  <span>
                    Found {places.length} {places.length === 1 ? 'place' : 'places'} ·{' '}
                    {selectedIndices.size} selected
                  </span>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedIndices(
                          new Set(places.filter((p) => !p.isDuplicate).map((p) => p.index))
                        )
                      }
                      className="focus-ring rounded font-medium text-primary-600 hover:underline dark:text-teal-300"
                    >
                      Select new
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIndices(new Set())}
                      className="focus-ring rounded font-medium text-slate hover:underline dark:text-dusk-400"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="max-h-64 divide-y divide-gray-200 overflow-y-auto rounded-lg border border-gray-200 dark:divide-dusk-700 dark:border-dusk-700">
                  {places.map((p) => (
                    <label
                      key={p.index}
                      className={`flex items-start gap-3 px-3 py-2 text-sm ${
                        p.isDuplicate
                          ? 'opacity-60'
                          : 'cursor-pointer hover:bg-gray-50 dark:hover:bg-navy-800/50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIndices.has(p.index)}
                        disabled={p.isDuplicate}
                        onChange={() => toggleIndex(p.index)}
                        className="mt-1"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium text-charcoal dark:text-warm-gray">
                            {p.name}
                          </span>
                          {p.isDuplicate && (
                            <span className="rounded bg-gray-200 px-1.5 py-0.5 text-[10px] font-medium text-gray-700 dark:bg-navy-700 dark:text-dusk-300">
                              Already in trip
                            </span>
                          )}
                          {p.needsGeocoding && !p.isDuplicate && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                              No coordinates
                            </span>
                          )}
                        </div>
                        {p.address && (
                          <p className="truncate text-xs text-slate dark:text-dusk-400">
                            {p.address}
                          </p>
                        )}
                      </div>
                    </label>
                  ))}
                </div>

                {missingCoordsCount > 0 && (
                  <label className="flex items-center gap-2 text-xs text-slate dark:text-dusk-300">
                    <input
                      type="checkbox"
                      checked={resolveMissing}
                      onChange={(e) => setResolveMissing(e.target.checked)}
                    />
                    Look up missing coordinates for {missingCoordsCount}{' '}
                    {missingCoordsCount === 1 ? 'place' : 'places'} while importing
                  </label>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={isCommitting}
                    onClick={onClose}
                    className="btn btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isCommitting || selectedIndices.size === 0}
                    onClick={() => void handleCommitTakeout()}
                    className="btn btn-primary"
                  >
                    {isCommitting
                      ? 'Importing…'
                      : `Import ${selectedIndices.size} ${selectedIndices.size === 1 ? 'place' : 'places'}`}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'url' && (
          <div
            role="tabpanel"
            id="google-import-panel-url"
            aria-labelledby="google-import-tab-url"
            className="space-y-4"
          >
            <p className="text-sm text-slate dark:text-dusk-300">
              Paste a Google Maps place link or short share link (
              <code className="text-xs">maps.app.goo.gl</code>).
            </p>
            <form onSubmit={(e) => void handleResolveUrl(e)} className="space-y-1">
              <label className="label" htmlFor="google-maps-link-input">
                Google Maps link
              </label>
              <div className="flex gap-2">
                <input
                  id="google-maps-link-input"
                  type="url"
                  value={mapsUrl}
                  onChange={(e) => setMapsUrl(e.target.value)}
                  placeholder="https://maps.app.goo.gl/… or https://www.google.com/maps/place/…"
                  className="input flex-1"
                />
                <button
                  type="submit"
                  disabled={isResolvingUrl || !mapsUrl.trim()}
                  className="btn btn-secondary shrink-0"
                >
                  {isResolvingUrl ? 'Looking up…' : 'Look up'}
                </button>
              </div>
            </form>

            {urlError && <Notice tone="error">{urlError}</Notice>}

            {resolvedPlace && (
              <div className="rounded-lg border border-gray-200 bg-parchment/50 p-3 dark:border-dusk-700 dark:bg-navy-900/50">
                <p className="font-medium text-charcoal dark:text-warm-gray">
                  {resolvedPlace.name}
                </p>
                <p className="text-xs text-slate dark:text-dusk-400">{resolvedPlace.displayName}</p>
                <p className="mt-1 font-mono text-xs text-slate dark:text-dusk-400">
                  {resolvedPlace.latitude.toFixed(5)}, {resolvedPlace.longitude.toFixed(5)}
                </p>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSavingUrlPlace}
                    onClick={onClose}
                    className="btn btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingUrlPlace}
                    onClick={() => void handleSaveResolvedPlace()}
                    className="btn btn-primary"
                  >
                    {isSavingUrlPlace ? 'Adding…' : 'Add to trip'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
