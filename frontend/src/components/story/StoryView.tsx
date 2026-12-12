import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import MarkdownRenderer from '../MarkdownRenderer';
import Icon from '../ui/Icon';
import StoryDayMap from './StoryDayMap';
import { useStoryPhotoSrc, type StoryPhotoSize } from './useStoryPhotoSrc';
import { mappablePlaces, type StoryDay, type StoryMeal, type StoryPhoto, type TripStoryModel } from '../../utils/tripStory';

interface StoryViewProps {
  model: TripStoryModel;
  /** Cover image URL, or null for a plain banner. */
  coverSrc: string | null;
  /** Above the cover: a back link, owner actions. Hidden when printing. */
  topBar?: ReactNode;
  /** Replaces the introduction (the signed-in page puts the editor here). */
  introSlot?: ReactNode;
  /** Gentle owner prompts, between the introduction and the days. */
  promptsSlot?: ReactNode;
  /** Per-day extra, e.g. a "Write this day" link for the owner. */
  renderDayAction?: (day: StoryDay) => ReactNode;
  /** The very end of the page. */
  footer?: ReactNode;
}

const dayHeading = (day: StoryDay): string => (day.number ? `Day ${day.number}` : day.dateLabel);

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5`} className="text-primary-600 dark:text-gold">
      {'★'.repeat(rating)}
      <span className="text-gray-300 dark:text-dusk-600">{'★'.repeat(5 - rating)}</span>
    </span>
  );
}

function Meals({ meals }: { meals: StoryMeal[] }) {
  if (meals.length === 0) return null;
  return (
    <section aria-label="Best meals" className="space-y-1.5">
      <h4 className="eyebrow text-slate dark:text-dusk-400">Best bites</h4>
      <ul className="space-y-1 text-sm text-charcoal dark:text-warm-gray">
        {meals.map((meal) => (
          <li key={meal.id} className="flex flex-wrap items-baseline gap-x-2">
            <Icon name="meal" size={14} className="self-center text-primary-700 dark:text-gold" />
            <span>
              <strong className="font-semibold">{meal.dish}</strong> at {meal.restaurantName}
            </span>
            {meal.rating ? <Stars rating={meal.rating} /> : null}
            {meal.orderAgain && <span className="text-xs text-slate dark:text-dusk-400">Would order again</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Places({ day }: { day: StoryDay }) {
  if (day.places.length === 0) return null;
  const pinned = mappablePlaces(day.places);
  return (
    <section aria-label="Places" className="space-y-2">
      {pinned.length > 0 && <StoryDayMap places={day.places} label={`Map of ${dayHeading(day)}`} />}
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm text-charcoal dark:text-warm-gray">
        {day.places.map((place, index) => (
          <li key={place.key} className="flex items-center gap-1">
            {index > 0 && <Icon name="chevronRight" size={14} className="text-slate dark:text-dusk-400" aria-hidden />}
            <span className="place-name">{place.name}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function PhotoGrid({
  photos,
  getSrc,
}: {
  photos: StoryPhoto[];
  getSrc: (photo: StoryPhoto, size?: StoryPhotoSize) => string | null;
}) {
  if (photos.length === 0) return null;
  const layout =
    photos.length === 1 ? 'grid-cols-1' : photos.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3';
  return (
    <div className={`grid gap-2 ${layout}`} data-testid="story-photos">
      {photos.map((photo, index) => {
        const featured = index === 0 && photos.length > 2;
        const src = getSrc(photo, index === 0 ? 'large' : 'small');
        return (
          <figure
            key={photo.id}
            className={`overflow-hidden rounded-xl border border-gray-200 bg-parchment dark:border-dusk-700 dark:bg-navy-800 print:break-inside-avoid ${
              featured ? 'col-span-2 sm:col-span-3' : ''
            }`}
          >
            {src ? (
              <img
                src={src}
                alt={photo.caption || 'A photo from this day'}
                loading="lazy"
                decoding="async"
                className={`w-full object-cover ${featured ? 'aspect-[16/9]' : photos.length === 1 ? 'max-h-[28rem]' : 'aspect-square'}`}
              />
            ) : (
              <div className="flex aspect-square w-full items-center justify-center text-slate dark:text-dusk-400">
                <Icon name="photo" size={24} />
              </div>
            )}
            {photo.caption && (
              <figcaption className="px-2 py-1 text-xs text-slate dark:text-dusk-400">{photo.caption}</figcaption>
            )}
          </figure>
        );
      })}
    </div>
  );
}

/** True once the element is within a screen or so of the viewport (and always without observers). */
function useNearViewport<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (near || !el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '800px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);
  return [ref, near];
}

function DaySection({
  day,
  action,
}: {
  day: StoryDay;
  action: ReactNode;
}) {
  // Each day fetches only its own featured photos, and only once it is close to the screen.
  const [ref, near] = useNearViewport<HTMLElement>();
  const getSrc = useStoryPhotoSrc(day.photos, near);
  const heading = day.journal.find((j) => j.title?.trim())?.title ?? null;
  return (
    <article
      ref={ref}
      aria-labelledby={`story-day-${day.key}`}
      data-testid="story-day"
      className="space-y-4 border-t border-gray-200 pt-8 motion-safe:animate-fade-in dark:border-dusk-700 print:break-inside-avoid-page"
    >
      <header className="space-y-1">
        <p className="eyebrow text-primary-700 dark:text-gold">
          {day.number ? `Day ${day.number} · ${day.dateLabel}` : day.dateLabel}
        </p>
        <h2 id={`story-day-${day.key}`} className="font-display text-2xl font-bold text-charcoal dark:text-white sm:text-3xl">
          {heading ?? dayHeading(day)}
        </h2>
      </header>
      {day.journal.map((entry) => (
        <div key={entry.id} className="journal-prose text-charcoal dark:text-warm-gray">
          <MarkdownRenderer content={entry.content} />
        </div>
      ))}
      <PhotoGrid photos={day.photos} getSrc={getSrc} />
      <Places day={day} />
      <Meals meals={day.meals} />
      {action}
    </article>
  );
}

/**
 * The story page itself: cover, title, dates, introduction, then each day. Shared by the signed-in
 * page and the public one; it only draws what the model holds.
 */
export default function StoryView({
  model,
  coverSrc,
  topBar,
  introSlot,
  promptsSlot,
  renderDayAction,
  footer,
}: StoryViewProps) {
  const nothing = model.storyDays.length === 0 && model.quietDays.every((d) => d.places.length === 0);

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-6 sm:py-10" data-testid="trip-story">
      {topBar && <div className="print:hidden">{topBar}</div>}

      <header className="space-y-4">
        {coverSrc && (
          <img
            src={coverSrc}
            alt=""
            loading="eager"
            decoding="async"
            className="max-h-80 w-full rounded-2xl object-cover"
          />
        )}
        <div className="space-y-2 text-center">
          <p className="eyebrow text-primary-700 dark:text-gold">
            {[model.dateRangeLabel, model.dayCountLabel].filter(Boolean).join(' · ')}
          </p>
          <h1 className="font-display text-4xl font-bold text-charcoal dark:text-white sm:text-5xl">{model.title}</h1>
          {model.description && (
            <p className="mx-auto max-w-xl text-slate dark:text-dusk-400">{model.description}</p>
          )}
        </div>
      </header>

      {introSlot ??
        (model.intro && (
          <section aria-label="Introduction" className="journal-prose text-charcoal dark:text-warm-gray">
            <MarkdownRenderer content={model.intro.content} />
          </section>
        ))}

      {promptsSlot}

      {nothing && (
        <p className="text-center text-slate dark:text-dusk-400">
          No story to tell yet. Journal entries, photos and places will appear here day by day.
        </p>
      )}

      {model.storyDays.map((day) => (
        <DaySection key={day.key} day={day} action={renderDayAction?.(day)} />
      ))}

      {model.notes.length > 0 && (
        <section aria-label="More notes" className="space-y-4 border-t border-gray-200 pt-8 dark:border-dusk-700">
          <h2 className="font-display text-2xl font-bold text-charcoal dark:text-white">More notes</h2>
          {model.notes.map((note) => (
            <div key={note.id} className="space-y-1">
              {note.title && <h3 className="font-semibold text-charcoal dark:text-white">{note.title}</h3>}
              <div className="journal-prose text-charcoal dark:text-warm-gray">
                <MarkdownRenderer content={note.content} />
              </div>
            </div>
          ))}
        </section>
      )}

      {model.quietDays.length > 0 && !nothing && (
        <details className="rounded-xl border border-gray-200 p-3 dark:border-dusk-700 print:hidden" data-testid="story-quiet-days">
          <summary className="focus-ring cursor-pointer text-sm font-semibold text-charcoal dark:text-warm-gray">
            {model.quietDays.length} quieter {model.quietDays.length === 1 ? 'day' : 'days'}
          </summary>
          <ul className="mt-2 space-y-2 text-sm text-charcoal dark:text-warm-gray">
            {model.quietDays.map((day) => (
              <li key={day.key} className="space-y-0.5">
                <span className="font-semibold">{dayHeading(day)}</span>
                <span className="text-slate dark:text-dusk-400"> · {day.dateLabel}</span>
                <div className="text-slate dark:text-dusk-400">
                  {day.places.length > 0 ? day.places.map((p) => p.name).join(', ') : 'Nothing recorded'}
                </div>
                {renderDayAction?.(day)}
              </li>
            ))}
          </ul>
        </details>
      )}

      {footer && <footer className="print:hidden">{footer}</footer>}
    </main>
  );
}
