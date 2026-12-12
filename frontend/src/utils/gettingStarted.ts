import { tripLinks } from './tripLinks';
import { TripStatus, type Trip } from '../types/trip';

/** What the Get started checklist reads. Every field comes from the user's real data. */
export interface GettingStartedFacts {
  trips: Trip[];
  /** Bookings imported from a PDF, screenshot or pasted email (any status). */
  importCount: number;
  /** Saved links, filed or not. */
  linkCount: number;
  /** False when the user has not chosen a home timezone yet. */
  hasHomeTimezone: boolean;
  /** Address links can be forwarded to; null when the server has no ingest mailbox. */
  ingestMailbox: string | null;
}

export type GettingStartedStepKey = 'trip' | 'booking' | 'import' | 'link' | 'home';

export interface GettingStartedStep {
  key: GettingStartedStepKey;
  label: string;
  detail: string;
  done: boolean;
  to: string;
}

/** A user with this many trips (or any finished trip) is past onboarding. */
const ESTABLISHED_TRIP_COUNT = 3;

const countItems = (trip: Trip): number =>
  (trip._count?.activities ?? 0) + (trip._count?.transportation ?? 0) + (trip._count?.lodging ?? 0);

const liveTrips = (trips: Trip[]): Trip[] => trips.filter((trip) => !trip.archived);

/**
 * True for someone who has clearly used the app: several trips, or a trip that is already
 * finished. They never see the checklist, whatever is left unticked.
 */
export function isEstablishedUser(trips: Trip[]): boolean {
  const live = liveTrips(trips);
  return live.length >= ESTABLISHED_TRIP_COUNT || live.some((trip) => trip.status === TripStatus.COMPLETED);
}

export function buildGettingStartedSteps(facts: GettingStartedFacts): GettingStartedStep[] {
  const trips = liveTrips(facts.trips);
  const firstTrip = trips[0];
  const hasItems = trips.some((trip) => countItems(trip) > 0);

  const steps: GettingStartedStep[] = [
    {
      key: 'trip',
      label: 'Create a trip',
      detail: 'Give it a name and dates. A rough idea is enough.',
      done: trips.length > 0,
      to: '/trips/new',
    },
    {
      key: 'booking',
      label: 'Add a booking or activity',
      detail: 'A flight, a stay or something you want to do.',
      done: hasItems,
      to: firstTrip ? tripLinks.dayUrl(firstTrip.id, null) : '/trips/new',
    },
    {
      key: 'import',
      label: 'Import a booking',
      detail: 'Upload a PDF or screenshot, or paste an email, in the Inbox.',
      done: facts.importCount > 0,
      to: '/saved-links',
    },
    {
      key: 'link',
      label: 'Save a link',
      detail: facts.ingestMailbox
        ? `Paste one in the Inbox, or forward it to ${facts.ingestMailbox}.`
        : 'Paste an article or a map in the Inbox to file it later.',
      done: facts.linkCount > 0,
      to: '/saved-links',
    },
  ];

  if (!facts.hasHomeTimezone) {
    steps.push({
      key: 'home',
      label: 'Set your home timezone',
      detail: 'Times are shown in the right zone once Travel Life knows where home is.',
      done: false,
      to: '/settings',
    });
  }

  return steps;
}

export const gettingStartedDismissKey = (userId: number | string): string =>
  `travel-life:getting-started-dismissed:${userId}`;
