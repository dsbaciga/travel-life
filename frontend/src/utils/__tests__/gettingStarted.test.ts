import { describe, it, expect } from 'vitest';
import { buildGettingStartedSteps, isEstablishedUser } from '../gettingStarted';
import { TripStatus, type Trip } from '../../types/trip';

const trip = (over: Partial<Trip> & { items?: number }): Trip =>
  ({
    id: 1,
    title: 'T',
    status: TripStatus.PLANNING,
    archived: false,
    _count: { locations: 0, photos: 0, transportation: over.items ?? 0, activities: 0, lodging: 0, journalEntries: 0 },
    ...over,
  }) as Trip;

const facts = (over = {}) => ({
  trips: [] as Trip[],
  importCount: 0,
  linkCount: 0,
  hasHomeTimezone: true,
  ingestMailbox: null as string | null,
  ...over,
});

const done = (steps: ReturnType<typeof buildGettingStartedSteps>) =>
  Object.fromEntries(steps.map((s) => [s.key, s.done]));

describe('buildGettingStartedSteps', () => {
  it('starts with nothing ticked for a brand-new user', () => {
    expect(done(buildGettingStartedSteps(facts()))).toEqual({
      trip: false,
      booking: false,
      import: false,
      link: false,
    });
  });

  it('ticks from real data', () => {
    const steps = buildGettingStartedSteps(
      facts({ trips: [trip({ items: 2 })], importCount: 1, linkCount: 3 })
    );
    expect(done(steps)).toEqual({ trip: true, booking: true, import: true, link: true });
  });

  it('does not count an archived trip, and an empty trip does not tick the booking step', () => {
    expect(done(buildGettingStartedSteps(facts({ trips: [trip({ archived: true })] }))).trip).toBe(false);
    expect(done(buildGettingStartedSteps(facts({ trips: [trip({})] }))).booking).toBe(false);
  });

  it('mentions the forwarding address only when the server has one', () => {
    const link = (mailbox: string | null) =>
      buildGettingStartedSteps(facts({ ingestMailbox: mailbox })).find((s) => s.key === 'link')!.detail;
    expect(link('inbox@example.com')).toContain('inbox@example.com');
    expect(link(null)).not.toMatch(/forward/i);
  });

  it('adds the home step only while no home timezone is set', () => {
    expect(buildGettingStartedSteps(facts({ hasHomeTimezone: false })).map((s) => s.key)).toContain('home');
    expect(buildGettingStartedSteps(facts()).map((s) => s.key)).not.toContain('home');
  });

  it('points the booking step at the first trip, or at trip creation when there is none', () => {
    const to = (trips: Trip[]) => buildGettingStartedSteps(facts({ trips })).find((s) => s.key === 'booking')!.to;
    expect(to([])).toBe('/trips/new');
    expect(to([trip({ id: 7 })])).toBe('/trips/7');
  });
});

describe('isEstablishedUser', () => {
  it('is false for one or two fresh trips', () => {
    expect(isEstablishedUser([])).toBe(false);
    expect(isEstablishedUser([trip({ id: 1 }), trip({ id: 2 })])).toBe(false);
  });

  it('is true with three trips or any completed trip', () => {
    expect(isEstablishedUser([trip({ id: 1 }), trip({ id: 2 }), trip({ id: 3 })])).toBe(true);
    expect(isEstablishedUser([trip({ status: TripStatus.COMPLETED })])).toBe(true);
  });
});
