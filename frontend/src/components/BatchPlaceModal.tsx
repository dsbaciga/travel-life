import { useState } from 'react';
import toast from 'react-hot-toast';
import photoService from '../services/photo.service';
import { useInvalidatePlaces } from '../hooks/usePlaces';
import { useSubmitLock } from '../hooks/useSubmitLock';
import Modal from './Modal';
import PlacePicker from './PlacePicker';

interface BatchPlaceModalProps {
  tripId: number;
  photoIds: number[];
  onClose: () => void;
  /** Called after the photos were updated (at least one). */
  onSuccess: () => void;
}

/** Sets the place of many photos at once, or clears it. */
export default function BatchPlaceModal({ tripId, photoIds, onClose, onSuccess }: BatchPlaceModalProps) {
  const [placeId, setPlaceId] = useState<number | null>(null);
  const [clearing, setClearing] = useState(false);
  const invalidatePlaces = useInvalidatePlaces(tripId);
  const { isSubmitting, run } = useSubmitLock();
  const count = photoIds.length;
  const noun = count === 1 ? 'photo' : 'photos';

  const apply = (locationId: number | null) =>
    run(async () => {
      const results = await Promise.allSettled(
        photoIds.map((id) => photoService.updatePhoto(id, { locationId }))
      );
      const failed = results.filter((r) => r.status === 'rejected').length;
      const done = count - failed;
      invalidatePlaces();
      if (failed === 0) {
        toast.success(locationId == null ? `Cleared the place of ${count} ${noun}` : `Set the place of ${count} ${noun}`);
      } else if (done > 0) {
        toast.error(`Updated ${done} of ${count} photos. ${failed} couldn't be saved.`);
      } else {
        toast.error("Couldn't update the photos. Try again.");
        return;
      }
      onSuccess();
      onClose();
    });

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Set place for ${count} ${noun}`}
      icon="place"
      maxWidth="md"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className="text-sm font-semibold text-red-700 hover:underline dark:text-red-300"
            disabled={isSubmitting}
            onClick={() => {
              setClearing(true);
              void apply(null);
            }}
          >
            {isSubmitting && clearing ? 'Clearing…' : 'Clear place'}
          </button>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={isSubmitting || placeId == null}
              onClick={() => {
                setClearing(false);
                void apply(placeId);
              }}
            >
              {isSubmitting && !clearing ? 'Saving…' : 'Set place'}
            </button>
          </div>
        </div>
      }
    >
      <label htmlFor="batch-photo-place" className="mb-1 block text-sm font-medium text-charcoal dark:text-warm-gray">
        Place
      </label>
      <PlacePicker id="batch-photo-place" tripId={tripId} value={placeId} onChange={(id) => setPlaceId(id)} />
      <p className="mt-2 text-xs text-gray-500 dark:text-dusk-400">
        Each photo can have one place. This replaces the place the selected photos have now.
      </p>
    </Modal>
  );
}
