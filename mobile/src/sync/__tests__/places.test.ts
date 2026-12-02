/**
 * "Places by city" on the phone: one place per item, kept in `locationId`, created offline and
 * remapped on sync; the local schema step that refills the mirror; and the server's synthetic place
 * links staying out of it.
 *
 * - PLC-001: A place made offline reaches the server with its city, and items that point at it are remapped
 * - PLC-002: A pull mirrors city, locationId on photos and journal entries, and a meal's day
 * - PLC-003: Synthetic place links (negative ids) are not mirrored, and the migration drops stored ones
 * - PLC-004: Deleting a place clears it from the items that pointed at it, in the view and the baseline
 * - PLC-005: Request builders carry city, locationId and the meal day
 * - PLC-006: A photo given a place after the fact is a plain update
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LocationDto } from '@travel-life/shared';
import { migrate } from '../../db/schema';
import { getEntity, getLastSyncedAt, listEntities, listLinks, upsertTrip } from '../../db/repository';
import { attachPlace, createEntity, deleteEntity, setIdFactory } from '../../domain/mutations';
import { buildNewPlace } from '../../domain/places';
import { FakeServer } from '../../test/fakeServer';
import { createTestDb } from '../../test/nodeSqliteDriver';
import { flushOutbox, pullTrip } from '../engine';
import { listOutbox } from '../outbox';
import { buildCreateRequest, buildUpdateRequest } from '../payloads';

type Db = Awaited<ReturnType<typeof createTestDb>>;
const TRIP = 10;

const place = (name: string, extra: Partial<LocationDto> = {}) => {
  const built = buildNewPlace({ name, ...extra });
  if (!built.ok) throw new Error('bad place');
  return { ...built.input, ...extra };
};

describe('places by city on the phone', () => {
  let db: Db;
  let server: FakeServer;
  let counter: number;

  beforeEach(async () => {
    db = await createTestDb();
    server = new FakeServer();
    counter = 0;
    setIdFactory(() => `p${++counter}`);
  });

  afterEach(() => {
    db.close();
  });

  it('PLC-001: a place made offline reaches the server with its city, and items that point at it are remapped', async () => {
    await pullTrip(db, server, TRIP);
    const louvre = await createEntity(
      db,
      'LOCATION',
      TRIP,
      place('Louvre', { address: '99 Rue de Rivoli, 75001 Paris, France' })
    );
    expect(louvre.city).toBe('Paris');
    expect(louvre.countryCode).toBe('FR');

    const activity = await createEntity(db, 'ACTIVITY', TRIP, {
      parentId: null, name: 'Museum', description: null, category: null, allDay: false,
      startTime: '2026-06-02T09:00:00.000Z', endTime: null, timezone: null, cost: null, currency: null,
      bookingUrl: null, bookingReference: null, notes: null, manualOrder: null, locationId: louvre.id,
    });
    const meal = await createEntity(db, 'FOOD_LOG', TRIP, {
      activityId: null, locationId: louvre.id, restaurantName: 'Cafe Marly', dish: 'Croque', rating: 4,
      notes: null, orderAgain: false, date: '2026-06-02T00:00:00.000Z',
    });
    const entry = await createEntity(db, 'JOURNAL_ENTRY', TRIP, {
      date: '2026-06-02T00:00:00.000Z', title: 'Day 2', content: 'Art.', entryType: 'daily', mood: null,
      weatherNotes: null, locationId: louvre.id,
    });
    const photo = await createEntity(db, 'PHOTO', TRIP, {
      source: 'local', mediaType: 'image', localPath: null, thumbnailPath: null, caption: null,
      latitude: null, longitude: null, takenAt: '2026-06-02T10:00:00.000Z', pendingUri: 'file:///a.jpg',
      locationId: louvre.id,
    });
    expect([activity, meal, entry, photo].every((row) => row.locationId === louvre.id)).toBe(true);

    const result = await flushOutbox(db, server);
    expect(result).toMatchObject({ failed: 0, interrupted: false });

    const serverPlace = server.all('LOCATION')[0];
    expect(serverPlace).toMatchObject({ name: 'Louvre', city: 'Paris', countryCode: 'FR' });
    for (const kind of ['ACTIVITY', 'FOOD_LOG', 'JOURNAL_ENTRY', 'PHOTO'] as const) {
      expect(server.all(kind)[0].locationId).toBe(serverPlace.id);
    }
    expect(server.all('FOOD_LOG')[0].date).toBe('2026-06-02');
    // Nothing in the mirror still names the local id.
    expect((await listEntities(db, TRIP, 'PHOTO'))[0].locationId).toBe(serverPlace.id);
    expect((await listEntities(db, TRIP, 'JOURNAL_ENTRY'))[0].locationId).toBe(serverPlace.id);
  });

  it('PLC-002: a pull mirrors city, locationId on photos and journal entries, and a meal day', async () => {
    const loc = server.seed('LOCATION', { ...place('Rialto'), city: 'Venice', countryCode: 'IT' });
    server.seed('PHOTO', { source: 'local', mediaType: 'image', takenAt: '2026-06-02T10:00:00.000Z', locationId: loc.id });
    server.seed('JOURNAL_ENTRY', { title: 'Day', content: 'x', entryType: 'daily', date: '2026-06-02T00:00:00.000Z', locationId: loc.id });
    server.seed('FOOD_LOG', { restaurantName: 'R', dish: 'D', rating: 4, locationId: loc.id, date: '2026-06-02T00:00:00.000Z' });
    await pullTrip(db, server, TRIP);

    expect((await listEntities(db, TRIP, 'LOCATION'))[0]).toMatchObject({ city: 'Venice', countryCode: 'IT' });
    expect((await listEntities(db, TRIP, 'PHOTO'))[0].locationId).toBe(loc.id);
    expect((await listEntities(db, TRIP, 'JOURNAL_ENTRY'))[0].locationId).toBe(loc.id);
    expect((await listEntities(db, TRIP, 'FOOD_LOG'))[0].date).toBe('2026-06-02T00:00:00.000Z');
  });

  it('PLC-003: synthetic place links are not mirrored, and the migration drops stored ones', async () => {
    const loc = server.seed('LOCATION', place('Rialto'));
    const photo = server.seed('PHOTO', { source: 'local', mediaType: 'image', locationId: loc.id });
    // As the server lists them for older app versions: negative ids.
    server.links.set(-1000000000001, {
      id: -1000000000001, tripId: TRIP, sourceType: 'PHOTO', sourceId: photo.id as number,
      targetType: 'LOCATION', targetId: loc.id as number, relationship: 'TAKEN_AT', sortOrder: null, notes: null,
    });
    const real = server.seedLink({
      sourceType: 'PHOTO', sourceId: photo.id as number, targetType: 'LOCATION', targetId: loc.id as number,
      relationship: 'RELATED',
    });
    await pullTrip(db, server, TRIP);
    expect((await listLinks(db, TRIP)).map((l) => l.id)).toEqual([real.id]);

    // A phone that mirrored one before this version: the schema step removes it and forces a full pull.
    const old = await createTestDb();
    await migrate(old);
    await old.exec('PRAGMA user_version = 3');
    await upsertTrip(old, server.trip, '2026-06-01T00:00:00.000Z');
    await old.run(
      `INSERT INTO entity_links (id, trip_id, source_type, source_id, target_type, target_id, relationship)
       VALUES ('-5', 10, 'PHOTO', '1', 'LOCATION', '2', 'TAKEN_AT'), ('7', 10, 'PHOTO', '1', 'LOCATION', '3', 'RELATED'),
              ('local_x', 10, 'PHOTO', '1', 'LOCATION', '4', 'RELATED')`
    );
    expect(await migrate(old)).toBe(4);
    expect((await listLinks(old, TRIP)).map((l) => String(l.id)).sort()).toEqual(['7', 'local_x']);
    expect(await getLastSyncedAt(old, TRIP)).toBeNull();
    old.close();
  });

  it('PLC-004: deleting a place clears it from the items that pointed at it, in the view and the baseline', async () => {
    const loc = server.seed('LOCATION', place('Rialto'));
    const other = server.seed('LOCATION', place('Other'));
    server.seed('ACTIVITY', { name: 'A', allDay: false, startTime: '2026-06-02T09:00:00.000Z', locationId: loc.id });
    server.seed('ACTIVITY', { name: 'B', allDay: false, startTime: '2026-06-02T10:00:00.000Z', locationId: other.id });
    server.seed('TRANSPORTATION', { type: 'train', startLocationId: loc.id, endLocationId: other.id, status: 'on_time' });
    await pullTrip(db, server, TRIP);

    await deleteEntity(db, 'LOCATION', loc.id as number);

    const activities = await listEntities(db, TRIP, 'ACTIVITY');
    expect(activities.find((a) => a.name === 'A')?.locationId).toBeNull();
    expect(activities.find((a) => a.name === 'B')?.locationId).toBe(other.id);
    const leg = (await listEntities(db, TRIP, 'TRANSPORTATION'))[0];
    expect([leg.startLocationId, leg.endLocationId]).toEqual([null, other.id]);
    const row = await db.all<{ server_data: string }>("SELECT server_data FROM entities WHERE kind = 'ACTIVITY' AND id = ?", [
      String(activities.find((a) => a.name === 'A')?.id),
    ]);
    expect(JSON.parse(row[0].server_data).locationId).toBeNull();
    expect((await listOutbox(db)).map((e) => `${e.kind}:${e.op}`)).toEqual(['LOCATION:delete']);
  });

  it('PLC-005: request builders carry city, locationId and the meal day', () => {
    expect(
      buildCreateRequest('LOCATION', TRIP, { name: 'Louvre', city: 'Paris', countryCode: 'FR', address: null }).body
    ).toEqual({ tripId: TRIP, name: 'Louvre', city: 'Paris', countryCode: 'FR' });
    expect(
      buildCreateRequest('JOURNAL_ENTRY', TRIP, { title: 'T', content: 'C', date: '2026-06-02T00:00:00.000Z', locationId: 5 }).body
    ).toMatchObject({ date: '2026-06-02', locationId: 5 });
    expect(
      buildCreateRequest('FOOD_LOG', TRIP, { restaurantName: 'R', dish: 'D', rating: 4, locationId: 5, date: '2026-06-02T00:00:00.000Z' }).body
    ).toMatchObject({ locationId: 5, date: '2026-06-02' });
    expect(
      buildCreateRequest('PHOTO', TRIP, { pendingUri: 'file:///a.jpg', takenAt: 'x', locationId: 5 }).body
    ).toMatchObject({ tripId: TRIP, locationId: 5 });
    // Clearing a place or a day sends null.
    expect(buildUpdateRequest('FOOD_LOG', TRIP, 3, { locationId: null, date: null })?.body).toEqual({
      locationId: null,
      date: null,
    });
    expect(buildUpdateRequest('LOCATION', TRIP, 3, { city: 'Lyon' })?.body).toEqual({ city: 'Lyon' });
  });

  it('PLC-006: a photo given a place after the fact is a plain update that carries the server id', async () => {
    const loc = server.seed('LOCATION', place('Rialto'));
    server.seed('PHOTO', { source: 'local', mediaType: 'image', locationId: null });
    await pullTrip(db, server, TRIP);
    const photo = (await listEntities(db, TRIP, 'PHOTO'))[0];

    await attachPlace(db, TRIP, { type: 'PHOTO', id: photo.id }, loc.id as number);
    expect((await getEntity(db, 'PHOTO', photo.id))?.locationId).toBe(loc.id);
    await flushOutbox(db, server);
    expect(server.all('PHOTO')[0].locationId).toBe(loc.id);

    // And taking the place away again sends null.
    await attachPlace(db, TRIP, { type: 'PHOTO', id: photo.id }, null);
    await flushOutbox(db, server);
    expect(server.all('PHOTO')[0].locationId).toBeNull();
  });
});
