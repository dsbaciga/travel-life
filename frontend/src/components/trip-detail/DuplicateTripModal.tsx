import Icon from '../ui/Icon';
import { useState, useEffect } from "react";
import toast from "react-hot-toast";
import tripService from "../../services/trip.service";

interface DuplicateOptions {
  locations: boolean;
  photos: boolean;
  activities: boolean;
  transportation: boolean;
  lodging: boolean;
  journalEntries: boolean;
  photoAlbums: boolean;
  tags: boolean;
  companions: boolean;
  checklists: boolean;
}

const DEFAULT_DUPLICATE_OPTIONS: DuplicateOptions = {
  locations: true,
  photos: false,
  activities: true,
  transportation: false,
  lodging: false,
  journalEntries: false,
  photoAlbums: false,
  tags: true,
  companions: true,
  checklists: false,
};

interface DuplicateTripModalProps {
  isOpen: boolean;
  tripId: number;
  tripTitle: string;
  onClose: () => void;
  onDuplicated: (newTripId: number) => void;
}

export default function DuplicateTripModal({
  isOpen,
  tripId,
  tripTitle,
  onClose,
  onDuplicated,
}: DuplicateTripModalProps) {
  const [duplicateTripTitle, setDuplicateTripTitle] = useState(`${tripTitle} (Copy)`);
  const [duplicateOptions, setDuplicateOptions] = useState<DuplicateOptions>(
    DEFAULT_DUPLICATE_OPTIONS
  );

  useEffect(() => {
    if (isOpen) {
      setDuplicateTripTitle(`${tripTitle} (Copy)`);
    }
  }, [isOpen, tripTitle]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleDuplicateTrip = async () => {
    if (!duplicateTripTitle.trim()) {
      toast.error("Enter a title for the duplicated trip");
      return;
    }

    try {
      const duplicatedTrip = await tripService.duplicateTrip(tripId, {
        title: duplicateTripTitle,
        copyEntities: duplicateOptions,
      });
      toast.success("Trip duplicated");
      onClose();
      onDuplicated(duplicatedTrip.id);
    } catch (error) {
      console.error("Failed to duplicate trip:", error);
      toast.error("Couldn't duplicate trip. Try again.");
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[80] p-4">
      <div className="bg-white dark:bg-navy-800 rounded-2xl shadow-xl border border-primary-100 dark:border-gold/20 max-w-2xl w-full max-h-[90vh] max-h-[90dvh] flex flex-col overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="duplicate-trip-heading">
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 pt-4 sm:pt-6 pb-3 flex-shrink-0">
          <h2 id="duplicate-trip-heading" className="text-2xl font-bold text-gray-900 dark:text-white">
            Duplicate trip
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-2 -mt-1 rounded-lg text-gray-500 dark:text-dusk-400 hover:bg-gray-100 dark:hover:bg-dusk-700 transition-colors flex-shrink-0"
            aria-label="Close"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-6 pb-4 flex-1 min-h-0 overflow-y-auto">

          <div className="mb-6">
            <label
              htmlFor="duplicate-trip-title"
              className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-2"
            >
              New trip title
            </label>
            <input
              id="duplicate-trip-title"
              type="text"
              value={duplicateTripTitle}
              onChange={(e) => setDuplicateTripTitle(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-dusk-600 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:bg-dusk-700 dark:text-white"
              placeholder="Enter title for duplicated trip"
            />
          </div>

          <div className="mb-6">
            <h3 className="text-lg font-semibold mb-3 text-gray-900 dark:text-white">
              Select What to Copy
            </h3>
            <div className="space-y-2">
              <label className="flex items-center gap-2 p-2 hover:bg-parchment dark:hover:bg-navy-700 rounded">
                <input
                  type="checkbox"
                  checked={duplicateOptions.locations}
                  onChange={(e) =>
                    setDuplicateOptions({
                      ...duplicateOptions,
                      locations: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-700 dark:text-dusk-300">
                  <strong>Places</strong> - All places and points of interest
                </span>
              </label>

              <label className="flex items-center gap-2 p-2 hover:bg-parchment dark:hover:bg-navy-700 rounded">
                <input
                  type="checkbox"
                  checked={duplicateOptions.photos}
                  onChange={(e) =>
                    setDuplicateOptions({
                      ...duplicateOptions,
                      photos: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-700 dark:text-dusk-300">
                  <strong>Photos</strong> - All trip photos (local uploads and Immich references)
                </span>
              </label>

              <label className="flex items-center gap-2 p-2 hover:bg-parchment dark:hover:bg-navy-700 rounded">
                <input
                  type="checkbox"
                  checked={duplicateOptions.activities}
                  onChange={(e) =>
                    setDuplicateOptions({
                      ...duplicateOptions,
                      activities: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-700 dark:text-dusk-300">
                  <strong>Activities</strong> - Planned and completed activities (dates will be cleared)
                </span>
              </label>

              <label className="flex items-center gap-2 p-2 hover:bg-parchment dark:hover:bg-navy-700 rounded">
                <input
                  type="checkbox"
                  checked={duplicateOptions.transportation}
                  onChange={(e) =>
                    setDuplicateOptions({
                      ...duplicateOptions,
                      transportation: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-700 dark:text-dusk-300">
                  <strong>Transport</strong> - Flights, trains, buses (dates will be cleared)
                </span>
              </label>

              <label className="flex items-center gap-2 p-2 hover:bg-parchment dark:hover:bg-navy-700 rounded">
                <input
                  type="checkbox"
                  checked={duplicateOptions.lodging}
                  onChange={(e) =>
                    setDuplicateOptions({
                      ...duplicateOptions,
                      lodging: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-700 dark:text-dusk-300">
                  <strong>Stays</strong> - Hotels, Airbnb, camping (dates will be cleared)
                </span>
              </label>

              <label className="flex items-center gap-2 p-2 hover:bg-parchment dark:hover:bg-navy-700 rounded">
                <input
                  type="checkbox"
                  checked={duplicateOptions.journalEntries}
                  onChange={(e) =>
                    setDuplicateOptions({
                      ...duplicateOptions,
                      journalEntries: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-700 dark:text-dusk-300">
                  <strong>Journal entries</strong> - All journal entries with their associations
                </span>
              </label>

              <label className="flex items-center gap-2 p-2 hover:bg-parchment dark:hover:bg-navy-700 rounded">
                <input
                  type="checkbox"
                  checked={duplicateOptions.photoAlbums}
                  onChange={(e) =>
                    setDuplicateOptions({
                      ...duplicateOptions,
                      photoAlbums: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-700 dark:text-dusk-300">
                  <strong>Photo albums</strong> - Album organization (requires photos to be copied)
                </span>
              </label>

              <label className="flex items-center gap-2 p-2 hover:bg-parchment dark:hover:bg-navy-700 rounded">
                <input
                  type="checkbox"
                  checked={duplicateOptions.tags}
                  onChange={(e) =>
                    setDuplicateOptions({
                      ...duplicateOptions,
                      tags: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-700 dark:text-dusk-300">
                  <strong>Tags</strong> - Trip tags and categories
                </span>
              </label>

              <label className="flex items-center gap-2 p-2 hover:bg-parchment dark:hover:bg-navy-700 rounded">
                <input
                  type="checkbox"
                  checked={duplicateOptions.companions}
                  onChange={(e) =>
                    setDuplicateOptions({
                      ...duplicateOptions,
                      companions: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-700 dark:text-dusk-300">
                  <strong>Companions</strong> - Travel companions (defaults to "Myself" if unchecked)
                </span>
              </label>

              <label className="flex items-center gap-2 p-2 hover:bg-parchment dark:hover:bg-navy-700 rounded">
                <input
                  type="checkbox"
                  checked={duplicateOptions.checklists}
                  onChange={(e) =>
                    setDuplicateOptions({
                      ...duplicateOptions,
                      checklists: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-700 dark:text-dusk-300">
                  <strong>Checklists</strong> - Packing lists and todo items (checked state will be reset)
                </span>
              </label>
            </div>
          </div>

          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
            <p className="text-sm text-blue-800 dark:text-blue-300">
              <strong>Note:</strong> The duplicated trip will have status "Dream" with all dates cleared.
              You can update dates and details after creation.
            </p>
          </div>

        </div>

        <div className="flex justify-end gap-3 px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-200 dark:border-dusk-700 flex-shrink-0">
            <button
              onClick={onClose}
              className="px-4 py-2 text-gray-700 dark:text-dusk-300 hover:bg-gray-100 dark:hover:bg-dusk-700 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleDuplicateTrip}
              disabled={!duplicateTripTitle.trim()}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Duplicate trip
            </button>
        </div>
      </div>
    </div>
  );
}
