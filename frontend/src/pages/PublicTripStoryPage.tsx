import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import shareService, { type PublicTrip } from '../services/share.service';
import StoryView from '../components/story/StoryView';
import { useStoryPhotoSrc } from '../components/story/useStoryPhotoSrc';
import LoadingSpinner from '../components/LoadingSpinner';
import Icon from '../components/ui/Icon';
import { useTimezoneResolver } from '../hooks/useTimezoneResolver';
import { buildPublicTripStory, publicPhotos } from '../utils/publicTripStory';

/** The public trip story (`/share/:token/story`), built from the share payload and nothing more. */
export default function PublicTripStoryPage() {
  const { token } = useParams();
  const resolveTz = useTimezoneResolver();
  const [trip, setTrip] = useState<PublicTrip | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!token) {
      setFailed(true);
      return;
    }
    let cancelled = false;
    shareService
      .getPublicTrip(token)
      .then((result) => {
        if (!cancelled) setTrip(result);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (trip) document.title = `${trip.title}: the story — Travel Life`;
  }, [trip]);

  const model = useMemo(() => (trip ? buildPublicTripStory(trip, resolveTz) : null), [trip, resolveTz]);
  const photos = useMemo(() => (trip ? publicPhotos(trip) : []), [trip]);
  const starred = photos.find((p) => p.starred) ?? null;
  const getSrc = useStoryPhotoSrc(starred ? [starred] : []);

  if (failed) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center text-slate dark:text-dusk-400">
        This link isn&apos;t working. It may have been turned off or replaced by the owner.
      </div>
    );
  }
  if (!trip || !model) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner label="Loading the trip story…" />
      </div>
    );
  }

  return (
    <StoryView
      model={model}
      photos={photos}
      coverSrc={starred ? getSrc(starred, 'large') : null}
      topBar={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to={`/share/${token}`} className="btn-link-sm">
            <Icon name="back" size={16} />
            See the full itinerary
          </Link>
          <button type="button" onClick={() => window.print()} className="btn-ghost-sm">
            <Icon name="print" size={16} />
            Print
          </button>
        </div>
      }
    />
  );
}
