import type { ReactNode } from 'react';
import type { PublicLocation } from '../../services/share.service';
import Icon from '../ui/Icon';
import { stayRowTitle, transportRowTitle } from '../../utils/dayChronicle';
import { titleCase } from '../../utils/agendaPoints';
import { OTHER_CITY_LABEL } from '../../utils/tripCities';
import { countryNameFromCode } from '../../utils/countryDisplay';
import {
  EVENT_ICONS,
  formatTime,
  mealTitle,
  type CityGroup,
  type ItineraryDay,
  type ItineraryEvent,
} from './publicTripItinerary';

export function PublicTripSectionHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-2xl font-display font-bold text-charcoal dark:text-white mb-4">{children}</h2>
  );
}

function PlaceCard({ location }: { location: PublicLocation }) {
  return (
    <li className="p-3 rounded-xl bg-white dark:bg-dusk-800 border border-primary-100 dark:border-dusk-700 shadow-sm">
      <div className="font-medium text-charcoal dark:text-white break-words">{location.name}</div>
      {location.category && (
        <div className="text-sm text-slate dark:text-dusk-400">{location.category}</div>
      )}
      {location.notes && (
        <p className="text-sm text-slate dark:text-dusk-400 mt-1 whitespace-pre-wrap break-words">
          {location.notes}
        </p>
      )}
    </li>
  );
}

function EventCard({ event }: { event: ItineraryEvent }) {
  const time = formatTime(event.time, event.timezone);

  let title = '';
  let subtitle: string | null = null;
  let notes: string | null = null;
  let arrow: { from: string; to: string } | null = null;

  switch (event.kind) {
    case 'activity':
      title = event.activity.name;
      subtitle = [event.activity.category, event.activity.locationName]
        .filter(Boolean)
        .join(' · ') || null;
      notes = event.activity.notes;
      break;
    case 'transportation': {
      const { from, to, type } = event.transport;
      title = transportRowTitle(from, to, type);
      // The kind of transport, unless the title is already just that.
      // then the carrier and number ("TAP Air Portugal TP 123"), never a booking number.
      const carrierLine = [event.transport.carrier, event.transport.vehicleNumber]
        .filter(Boolean)
        .join(' ');
      subtitle =
        [from && to ? titleCase(type) : null, carrierLine || null].filter(Boolean).join(' · ') ||
        null;
      if (from && to) arrow = { from, to };
      break;
    }
    case 'lodging-checkin':
      title = stayRowTitle('check-in', event.lodging.name);
      subtitle = titleCase(event.lodging.type);
      break;
    case 'lodging-checkout':
      title = stayRowTitle('check-out', event.lodging.name);
      subtitle = titleCase(event.lodging.type);
      break;
    case 'lodging-staying':
      title = stayRowTitle('staying', event.lodging.name);
      subtitle = titleCase(event.lodging.type);
      break;
    case 'custom':
      title = event.item.name;
      subtitle = [event.item.type, event.item.locationName].filter(Boolean).join(' · ') || null;
      break;
    case 'meal':
      title = mealTitle(event.meal);
      subtitle = event.meal.locationName;
      break;
  }

  const isAllDay =
    (event.kind === 'activity' && event.activity.allDay) ||
    (event.kind === 'custom' && event.item.allDay);

  return (
    <div className="flex gap-3 p-3 rounded-xl bg-white dark:bg-dusk-800 border border-primary-100 dark:border-dusk-700 shadow-sm">
      <div className="leading-none pt-0.5" aria-hidden="true">
        <Icon name={EVENT_ICONS[event.kind]} size={24} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          {time && !isAllDay && (
            <span className="text-sm font-semibold text-primary-700 dark:text-gold tabular-nums">
              {time}
            </span>
          )}
          {isAllDay && (
            <span className="eyebrow text-primary-700 dark:text-gold">
              All day
            </span>
          )}
          <span className="font-medium text-charcoal dark:text-white break-words">
            {arrow ? (
              <>
                {arrow.from}
                <Icon name="chevronRight" size={16} className="inline-block align-text-bottom mx-0.5" />
                <span className="sr-only"> to </span>
                {arrow.to}
              </>
            ) : (
              title
            )}
          </span>
        </div>
        {subtitle && (
          <p className="text-sm text-slate dark:text-dusk-400 mt-0.5 break-words">{subtitle}</p>
        )}
        {notes && (
          <p className="text-sm text-slate dark:text-dusk-400 mt-1 whitespace-pre-wrap break-words">
            {notes}
          </p>
        )}
      </div>
    </div>
  );
}

export function PublicTripPlacesSection({
  locations,
  cityGroups,
}: {
  locations: PublicLocation[];
  cityGroups: CityGroup[] | null;
}) {
  if (locations.length === 0) return null;

  return (
    <section aria-label="Places">
      <PublicTripSectionHeading>Places</PublicTripSectionHeading>
      {cityGroups ? (
        <div className="space-y-6">
          {cityGroups.map((group) => {
            const country = group.countryCode ? countryNameFromCode(group.countryCode) : '';
            const count = `${group.places.length} ${group.places.length === 1 ? 'place' : 'places'}`;
            return (
              <div key={group.key}>
                <h3 className="font-display text-xl font-bold text-charcoal dark:text-white break-words">
                  {group.city ?? OTHER_CITY_LABEL}
                </h3>
                <p className="eyebrow text-primary-600 dark:text-gold mb-2">
                  {[country, count].filter(Boolean).join(' · ')}
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {group.places.map((location) => (
                    <PlaceCard key={location.id} location={location} />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {locations.map((location) => (
            <PlaceCard key={location.id} location={location} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function PublicTripDaySection({ itinerary }: { itinerary: ItineraryDay[] }) {
  if (itinerary.length === 0) return null;

  return (
    <section aria-label="Itinerary">
      <PublicTripSectionHeading>Itinerary</PublicTripSectionHeading>
      <div className="space-y-6">
        {itinerary.map((day) => (
          <div key={day.key}>
            <h3 className="eyebrow text-primary-600 dark:text-gold mb-2">
              {day.label}
            </h3>
            <div className="space-y-2">
              {day.events.map((event, index) => (
                <EventCard key={`${day.key}-${index}`} event={event} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
