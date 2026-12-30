import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { isAxiosError } from 'axios';
import shareService from '../services/share.service';
import type { PublicTrip } from '../services/share.service';
import MarkdownRenderer from '../components/MarkdownRenderer';
import { formatDateOnly } from '../utils/timezone';
import Icon from '../components/ui/Icon';
import { UNTITLED_JOURNAL_ENTRY } from '../utils/dayChronicle';
import {
  buildItinerary,
  groupPlacesByCity,
} from '../components/public-trip/publicTripItinerary';
import { PublicTripHero } from '../components/public-trip/PublicTripHero';
import { PublicTripMap } from '../components/public-trip/PublicTripMap';
import {
  PublicTripDaySection,
  PublicTripPlacesSection,
  PublicTripSectionHeading,
} from '../components/public-trip/PublicTripDaySection';
import { PublicTripPhotoGrid } from '../components/public-trip/PublicTripLightbox';

export default function PublicTripPage() {
  const { token } = useParams<{ token: string }>();
  const [trip, setTrip] = useState<PublicTrip | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!token) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        setLoadFailed(false);
        setNotFound(false);
        const data = await shareService.getPublicTrip(token);
        if (!cancelled) setTrip(data);
      } catch (error) {
        // A 404 is a dead link; anything else (offline, server trouble) is worth another try.
        if (!cancelled) {
          if (isAxiosError(error) && error.response?.status === 404) {
            setNotFound(true);
          } else {
            setLoadFailed(true);
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  useEffect(() => {
    if (trip) document.title = `${trip.title} — Travel Life`;
    return () => {
      document.title = 'Travel Life';
    };
  }, [trip]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-cream to-parchment dark:from-navy-900 dark:to-navy-800">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 dark:border-gold mx-auto"></div>
          <p className="mt-4 text-slate dark:text-dusk-300">Loading trip…</p>
        </div>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-cream to-parchment dark:from-navy-900 dark:to-navy-800 px-4">
        <div className="text-center max-w-md">
          <h1 className="text-2xl font-display font-bold text-charcoal dark:text-white mb-2">
            Couldn't load this trip
          </h1>
          <p className="text-slate dark:text-dusk-400 mb-4">
            Check your connection and try again.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (notFound || !trip) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-cream to-parchment dark:from-navy-900 dark:to-navy-800 px-4">
        <div className="text-center max-w-md">
          <div className="mb-4 flex justify-center" aria-hidden="true">
            <Icon name="unlink" size={48} />
          </div>
          <h1 className="text-2xl font-display font-bold text-charcoal dark:text-white mb-2">
            Trip not available
          </h1>
          <p className="text-slate dark:text-dusk-400">
            This link doesn't work. The owner may have turned sharing off or replaced the link.
          </p>
          <p className="mt-3 text-slate dark:text-dusk-400">
            Ask whoever sent it for a new link. If you have a Travel Life account, you can sign in to see trips shared with you.
          </p>
          <Link to="/login" className="btn btn-primary mt-5 inline-flex">
            Go to Travel Life
          </Link>
        </div>
      </div>
    );
  }

  const highlights = trip.photos.filter((p) => p.isFavorite);
  const otherPhotos = trip.photos.filter((p) => !p.isFavorite);
  // One order for the lightbox: highlights first, then everything else.
  const photoSequence = [...highlights, ...otherPhotos];
  const hasStory = trip.journalEntries.length > 0 || highlights.length > 0;
  const itinerary = buildItinerary(trip);
  const cityGroups = groupPlacesByCity(trip.locations);

  return (
    <div className="min-h-screen bg-gradient-to-br from-cream to-parchment dark:from-navy-900 dark:to-navy-800">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Header */}
        <PublicTripHero trip={trip} token={token} hasStory={hasStory} />

        {/* Map */}
        <PublicTripMap trip={trip} />

        {/* Places */}
        <PublicTripPlacesSection locations={trip.locations} cityGroups={cityGroups} />

        {/* Day-by-day itinerary */}
        <PublicTripDaySection itinerary={itinerary} />

        {/* Journal */}
        {trip.journalEntries.length > 0 && (
          <section aria-label="Journal">
            <PublicTripSectionHeading>Journal</PublicTripSectionHeading>
            <div className="space-y-4">
              {trip.journalEntries.map((entry) => (
                <article
                  key={entry.id}
                  className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-dusk-800 border border-primary-100 dark:border-dusk-700 shadow-sm"
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-2">
                    <h3 className="font-display text-lg font-bold text-charcoal dark:text-white break-words">
                      {entry.title || UNTITLED_JOURNAL_ENTRY}
                    </h3>
                    {entry.date && (
                      <span className="text-sm text-slate dark:text-dusk-400">
                        {formatDateOnly(entry.date)}
                      </span>
                    )}
                    {entry.mood && (
                      <span className="text-sm text-slate dark:text-dusk-400">{entry.mood}</span>
                    )}
                  </div>
                  <MarkdownRenderer content={entry.content} compact />
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Highlights: only photos the owner starred, never auto-picked */}
        {highlights.length > 0 && (
          <section aria-label="Highlights">
            <PublicTripSectionHeading>Highlights</PublicTripSectionHeading>
            <PublicTripPhotoGrid photos={highlights} sequence={photoSequence} />
          </section>
        )}

        {/* The rest: a highlight is not shown a second time here */}
        {otherPhotos.length > 0 && (
          <section aria-label={highlights.length > 0 ? 'More photos' : 'Photos'}>
            <PublicTripSectionHeading>
              {highlights.length > 0 ? 'More photos' : 'Photos'}
            </PublicTripSectionHeading>
            <PublicTripPhotoGrid photos={otherPhotos} sequence={photoSequence} />
          </section>
        )}

        <footer className="pt-6 border-t border-primary-100 dark:border-dusk-700 text-center text-sm text-slate dark:text-dusk-400">
          Shared with Travel Life
        </footer>
      </div>
    </div>
  );
}
