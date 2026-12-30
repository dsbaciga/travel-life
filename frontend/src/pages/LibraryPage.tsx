import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import PageHeader from '../components/PageHeader';
import Icon, { type IconName } from '../components/ui/Icon';
import { useImmichThumbnail } from '../hooks/useImmichThumbnail';
import libraryService, { type LibrarySummary } from '../services/library.service';
import type { MemoryPhoto } from '../services/memories.service';
import { formatDateOnly } from '../utils/timezone';
import { buildTripItemUrl, buildTripPlaceUrl } from '../utils/tripLinks';
import { queryKeys } from '../lib/queryKeys';

interface LibraryEntry {
  path: string;
  label: string;
  description: string;
  icon: IconName;
  /** The number shown on the card, and the noun it counts (`[singular, plural]`). */
  count?: (summary: LibrarySummary) => number;
  noun?: [string, string];
  /** Replaces the description when the summary has something more useful to say. */
  detail?: (summary: LibrarySummary) => string | null;
}

/**
 * Everything that is a collection or a look back rather than a trip. The
 * desktop top bar lists the same destinations in its Library dropdown, in
 * this same order (see `navLinks` in Navbar.tsx; keep the two in step). On
 * mobile this page is the Library tab.
 */
const SECTIONS: Array<{ title: string; subtitle: string; entries: LibraryEntry[] }> = [
  {
    title: 'Atlas',
    subtitle: 'Memories, places, food, and travel stats across every trip',
    entries: [
      {
        path: '/places-visited',
        label: 'Places',
        description: 'Map of everywhere you have been',
        icon: 'place',
        count: (s) => s.counts.placesVisited,
        noun: ['place', 'places'],
      },
      {
        path: '/albums',
        label: 'Albums',
        description: 'Photo albums across all trips',
        icon: 'album',
        count: (s) => s.counts.albums,
        noun: ['album', 'albums'],
      },
      {
        path: '/food-log',
        label: 'Food log',
        description: 'Meals and restaurants worth remembering',
        icon: 'foodLog',
        count: (s) => s.counts.meals,
        noun: ['meal', 'meals'],
      },
      {
        path: '/travel-stats',
        label: 'Travel stats',
        description: 'Totals across all of your trips',
        icon: 'dashboard',
        detail: ({ counts: { completedTrips: n } }) =>
          n > 0 ? `${n.toLocaleString()} completed ${n === 1 ? 'trip' : 'trips'}` : null,
      },
      {
        path: '/year-in-review',
        label: 'Year in review',
        description: 'A summary of each year of travel',
        icon: 'star',
      },
    ],
  },
  {
    title: 'Toolkit',
    subtitle: 'Planning utilities, checklists, companions, and calendars',
    entries: [
      {
        path: '/checklists',
        label: 'Checklists',
        description: 'Countries, parks and custom lists',
        icon: 'checklist',
        count: (s) => s.counts.checklists,
        noun: ['checklist', 'checklists'],
        detail: ({ counts }) =>
          counts.checklistItems > 0 ? `${counts.checklistItemsDone} of ${counts.checklistItems} items done` : null,
      },
      {
        path: '/companions',
        label: 'Companions',
        description: 'The people you travel with',
        icon: 'users',
        count: (s) => s.counts.companions,
        noun: ['companion', 'companions'],
      },
      {
        path: '/trip-calendar',
        label: 'Trip calendar',
        description: 'When you have travelled and when you will',
        icon: 'calendar',
        detail: ({ nextTrip }) =>
          nextTrip ? `Next: ${nextTrip.title}, ${formatDateOnly(nextTrip.startDate)}` : null,
      },
      {
        path: '/trip-series',
        label: 'Trip series',
        description: 'Trips grouped into a longer journey',
        icon: 'series',
        count: (s) => s.counts.tripSeries,
        noun: ['series', 'series'],
      },
    ],
  },
];

function PhotoTile({ photo, className = '' }: { photo: MemoryPhoto; className?: string }) {
  const url = useImmichThumbnail(photo.thumbnailPath || photo.localPath, photo.source);
  return (
    <li className={className}>
      <Link
        to={buildTripItemUrl(photo.tripId, { type: 'photo', id: photo.id })}
        className="focus-ring block aspect-square overflow-hidden rounded-lg bg-primary-50 dark:bg-navy-900"
        aria-label={photo.caption ? `${photo.caption}, ${photo.tripTitle}` : `Photo from ${photo.tripTitle}`}
        title={photo.tripTitle}
      >
        {url && (
          <img
            src={url}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 hover:scale-105 motion-reduce:transform-none"
          />
        )}
      </Link>
    </li>
  );
}

/** How many of the newest photos fit one row on a phone, a tablet and beside the places on a desktop. */
const tileVisibility = (index: number) =>
  index < 4 ? '' : index < 6 ? 'hidden sm:block' : 'hidden lg:block';

const PHOTO_GRID = 'grid grid-cols-4 gap-2 sm:grid-cols-6';

function LibraryCard({ entry, summary }: { entry: LibraryEntry; summary: LibrarySummary | undefined }) {
  const count = summary && entry.count ? entry.count(summary) : 0;
  const detail = summary && entry.detail ? entry.detail(summary) : null;
  return (
    <Link
      to={entry.path}
      className="panel-tight focus-ring flex h-full items-center gap-3 min-h-[64px] transition-colors hover:border-primary-300 dark:hover:border-dusk-500"
    >
      <span className="flex-none w-9 h-9 rounded-full flex items-center justify-center bg-primary-50 text-primary-700 dark:bg-gold/15 dark:text-gold">
        <Icon name={entry.icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-base font-semibold text-charcoal dark:text-white">
          {entry.label}
        </span>
        <span className="block text-sm text-slate dark:text-dusk-400 truncate">
          {detail ?? entry.description}
        </span>
      </span>
      {count > 0 && entry.noun && (
        <span className="flex-none font-display text-xl font-bold tabular-nums text-charcoal dark:text-white">
          {count.toLocaleString()}{' '}
          <span className="sr-only">{entry.noun[count === 1 ? 0 : 1]}</span>
        </span>
      )}
    </Link>
  );
}

export default function LibraryPage() {
  // Only decorates the page: while it loads, or when it fails (offline, an older server), the
  // cards still work as plain links.
  const { data: summary, isLoading } = useQuery({
    queryKey: queryKeys.library.summary(),
    queryFn: () => libraryService.getSummary(),
    staleTime: 60 * 1000,
  });
  const photos = summary?.recentPhotos ?? [];
  const places = summary?.recentPlaces ?? [];

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6 sm:space-y-8">
        <PageHeader
          title="Library"
          subtitle="Your collections and planning tools, across every trip"
          size="compact"
          className="!mb-0"
        />

        {(isLoading || photos.length > 0 || places.length > 0) && (
          <div className="grid gap-4 lg:grid-cols-3">
            {(isLoading || photos.length > 0) && (
              <section
                aria-labelledby="library-photos-heading"
                className={`panel ${isLoading || places.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3'}`}
              >
                <h2 id="library-photos-heading" className="eyebrow mb-3 text-slate dark:text-dusk-400">
                  Recent photos
                </h2>
                {/* The placeholder holds the row's height, so the links below do not move as you reach for them. */}
                <ul className={PHOTO_GRID} aria-busy={isLoading}>
                  {isLoading
                    ? Array.from({ length: 12 }, (_, i) => (
                        <li
                          key={i}
                          aria-hidden="true"
                          className={`aspect-square animate-pulse rounded-lg bg-primary-50 motion-reduce:animate-none dark:bg-navy-900 ${tileVisibility(i)}`}
                        />
                      ))
                    : photos.map((photo, i) => (
                        <PhotoTile key={photo.id} photo={photo} className={tileVisibility(i)} />
                      ))}
                </ul>
              </section>
            )}
            {/* Phones go straight to the links: the Places card is one tap away. */}
            {places.length > 0 && (
              <section aria-labelledby="library-places-heading" className="panel hidden sm:block">
                <h2 id="library-places-heading" className="eyebrow mb-1 text-slate dark:text-dusk-400">
                  Latest places
                </h2>
                <ul className="divide-y divide-gray-100 dark:divide-dusk-700 sm:max-lg:columns-2 sm:max-lg:gap-6 sm:max-lg:divide-y-0">
                  {places.map((place) => (
                    <li key={place.id} className="break-inside-avoid">
                      <Link
                        to={buildTripPlaceUrl(place.tripId, place.id)}
                        className="focus-ring group flex items-baseline justify-between gap-3 rounded-lg py-2"
                      >
                        <span className="min-w-0 truncate text-sm font-medium text-charcoal group-hover:text-primary-700 dark:text-white dark:group-hover:text-gold">
                          {place.name}
                        </span>
                        <span className="max-w-[50%] flex-none truncate text-xs text-slate dark:text-dusk-400">
                          {place.city ?? place.tripTitle}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {SECTIONS.map((section) => (
          <section key={section.title} className="space-y-3">
            <div>
              <h2 className="eyebrow text-slate dark:text-dusk-400">{section.title}</h2>
              <p className="text-sm text-slate dark:text-dusk-400">{section.subtitle}</p>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {section.entries.map((entry) => (
                <li key={entry.path}>
                  <LibraryCard entry={entry} summary={summary} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
