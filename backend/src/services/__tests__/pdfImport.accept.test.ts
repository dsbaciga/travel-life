/**
 * PDF import accept path: parsed booking dates are anchored in the entity's
 * timezone (entity -> trip -> user), never read as UTC.
 *
 * Regression: a Madrid hotel parsed as checkInDate "2027-03-12" displayed as
 * "Mar 11, 7:00 PM EST" because `new Date('2027-03-12')` is UTC midnight.
 */

jest.mock('@prisma/client', () => ({
  Prisma: jest.requireActual<typeof import('@prisma/client')>('@prisma/client').Prisma,
  PdfImportStatus: { PENDING: 'PENDING', PROCESSING: 'PROCESSING', COMPLETED: 'COMPLETED', FAILED: 'FAILED', NO_ENTITIES: 'NO_ENTITIES' },
  PendingEntityType: { TRANSPORTATION: 'TRANSPORTATION', LODGING: 'LODGING', ACTIVITY: 'ACTIVITY', LOCATION: 'LOCATION' },
  PendingEntityStatus: { PENDING: 'PENDING', ACCEPTED: 'ACCEPTED', REJECTED: 'REJECTED' },
}));

jest.mock('../pdfParser.service', () => ({ pdfParserService: {} }));

const mockTx = {
  pendingEntity: { updateMany: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
  transportation: { create: jest.fn() },
  lodging: { create: jest.fn() },
  activity: { create: jest.fn() },
  location: { create: jest.fn(), findMany: jest.fn(), update: jest.fn() },
  entityLink: { create: jest.fn() },
};

const mockPrisma = {
  trip: { findFirst: jest.fn() },
  user: { findUnique: jest.fn() },
  $transaction: jest.fn((cb: (tx: typeof mockTx) => unknown) => cb(mockTx)),
};

jest.mock('../../config/database', () => ({
  __esModule: true,
  default: mockPrisma,
}));

import { pdfImportService, parseBookingDateTime } from '../pdfImport.service';
import { AppError } from '../../errors/errors';

const USER_ID = 1;
const TRIP_ID = 10;

function setup(opts: {
  entityType: string;
  parsedData: Record<string, unknown>;
  tripTimezone?: string | null;
  userTimezone?: string | null;
}) {
  mockPrisma.trip.findFirst.mockResolvedValue({ id: TRIP_ID, userId: USER_ID, timezone: opts.tripTimezone ?? null });
  mockPrisma.user.findUnique.mockResolvedValue({ timezone: opts.userTimezone ?? null });
  mockTx.pendingEntity.updateMany.mockResolvedValue({ count: 1 });
  mockTx.pendingEntity.findFirst.mockResolvedValue({
    id: 5,
    userId: USER_ID,
    pdfImportId: 3,
    entityType: opts.entityType,
    parsedData: opts.parsedData,
  });
  for (const model of [mockTx.transportation, mockTx.lodging, mockTx.activity, mockTx.location]) {
    model.create.mockResolvedValue({ id: 99 });
  }
}

function createdData(model: { create: jest.Mock }) {
  return model.create.mock.calls[0][0].data;
}

describe('pdfImportService.acceptPendingEntity date anchoring', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('anchors date-only lodging dates on the local day in a west-of-UTC trip', async () => {
    setup({
      entityType: 'LODGING',
      parsedData: { name: 'Hotel Madrid', checkInDate: '2027-03-12', checkOutDate: '2027-03-14' },
      tripTimezone: 'America/New_York',
    });

    await pdfImportService.acceptPendingEntity(USER_ID, 5, TRIP_ID);

    const data = createdData(mockTx.lodging);
    // 15:00 / 11:00 EDT (DST starts 2027-03-14 at 02:00, so check-out is EDT)
    expect(data.checkInDate.toISOString()).toBe('2027-03-12T20:00:00.000Z');
    expect(data.checkOutDate.toISOString()).toBe('2027-03-14T15:00:00.000Z');
    expect(data.timezone).toBeNull();
  });

  it('falls back to the user timezone when the trip has none', async () => {
    setup({
      entityType: 'LODGING',
      parsedData: { name: 'Motel', checkInDate: '2027-01-05', checkOutDate: '2027-01-06' },
      tripTimezone: null,
      userTimezone: 'America/Los_Angeles',
    });

    await pdfImportService.acceptPendingEntity(USER_ID, 5, TRIP_ID);

    const data = createdData(mockTx.lodging);
    expect(data.checkInDate.toISOString()).toBe('2027-01-05T23:00:00.000Z');
    expect(data.checkOutDate.toISOString()).toBe('2027-01-06T19:00:00.000Z');
  });

  it('prefers the lodging own timezone over the trip and stores it', async () => {
    setup({
      entityType: 'LODGING',
      parsedData: { name: 'Hotel', checkInDate: '2027-03-12', checkOutDate: '2027-03-14', timezone: 'Europe/Madrid' },
      tripTimezone: 'America/New_York',
    });

    await pdfImportService.acceptPendingEntity(USER_ID, 5, TRIP_ID);

    const data = createdData(mockTx.lodging);
    expect(data.checkInDate.toISOString()).toBe('2027-03-12T14:00:00.000Z');
    expect(data.timezone).toBe('Europe/Madrid');
  });

  it('reads wall-clock transport times in the trip timezone, not UTC', async () => {
    setup({
      entityType: 'TRANSPORTATION',
      parsedData: { type: 'flight', departureTime: '2027-03-12T08:30:00', arrivalTime: '2027-03-12T11:45' },
      tripTimezone: 'America/Chicago',
    });

    await pdfImportService.acceptPendingEntity(USER_ID, 5, TRIP_ID);

    const data = createdData(mockTx.transportation);
    expect(data.scheduledStart.toISOString()).toBe('2027-03-12T14:30:00.000Z');
    expect(data.scheduledEnd.toISOString()).toBe('2027-03-12T17:45:00.000Z');
  });

  it('keeps explicit offsets as given', async () => {
    setup({
      entityType: 'TRANSPORTATION',
      parsedData: { type: 'train', departureTime: '2027-03-12T08:30:00+01:00', arrivalTime: '2027-03-12T10:00:00Z' },
      tripTimezone: 'America/Chicago',
    });

    await pdfImportService.acceptPendingEntity(USER_ID, 5, TRIP_ID);

    const data = createdData(mockTx.transportation);
    expect(data.scheduledStart.toISOString()).toBe('2027-03-12T07:30:00.000Z');
    expect(data.scheduledEnd.toISOString()).toBe('2027-03-12T10:00:00.000Z');
  });

  it('stores a date-only activity as all-day at local midnight', async () => {
    setup({
      entityType: 'ACTIVITY',
      parsedData: { name: 'Museum', startTime: '2027-03-13' },
      tripTimezone: 'America/New_York',
    });

    await pdfImportService.acceptPendingEntity(USER_ID, 5, TRIP_ID);

    const data = createdData(mockTx.activity);
    expect(data.allDay).toBe(true);
    expect(data.startTime.toISOString()).toBe('2027-03-13T05:00:00.000Z');
    expect(data.endTime).toBeNull();
  });

  it('keeps a timed activity as not all-day', async () => {
    setup({
      entityType: 'ACTIVITY',
      parsedData: { name: 'Tour', startTime: '2027-03-13T09:00:00', endTime: '2027-03-13T12:00:00' },
      tripTimezone: 'America/New_York',
    });

    await pdfImportService.acceptPendingEntity(USER_ID, 5, TRIP_ID);

    const data = createdData(mockTx.activity);
    expect(data.allDay).toBe(false);
    expect(data.startTime.toISOString()).toBe('2027-03-13T14:00:00.000Z');
  });

  it('rejects an unparseable date with a 400', async () => {
    setup({
      entityType: 'LODGING',
      parsedData: { name: 'Hotel', checkInDate: 'next Tuesday', checkOutDate: '2027-03-14' },
      tripTimezone: 'America/New_York',
    });

    await expect(pdfImportService.acceptPendingEntity(USER_ID, 5, TRIP_ID)).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(mockTx.lodging.create).not.toHaveBeenCalled();
  });
});

describe('parseBookingDateTime', () => {
  it('returns null for empty values', () => {
    expect(parseBookingDateTime(undefined, 'UTC', '00:00', 'x')).toBeNull();
    expect(parseBookingDateTime('  ', 'UTC', '00:00', 'x')).toBeNull();
  });

  it('throws AppError for garbage', () => {
    expect(() => parseBookingDateTime('soon', 'UTC', '00:00', 'x')).toThrow(AppError);
  });
});

describe('pdfImportService.acceptPendingEntity car rentals', () => {
  const pickup = {
    rental: 'pickup',
    name: 'Pick up rental car: Hertz',
    locationName: 'Hertz LAX',
    address: '9000 Airport Blvd, Los Angeles, CA',
    startTime: '2027-05-15T20:30:00',
    timezone: 'America/Los_Angeles',
    bookingReference: 'CAR321',
    cost: '245.10',
    currency: 'USD',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockTx.location.findMany.mockResolvedValue([]);
  });

  const place = (id: number, address: string | null) => ({ id, address, countryCode: null, city: null });

  const accept = async (parsedData: Record<string, unknown>) => {
    setup({ entityType: 'ACTIVITY', parsedData, tripTimezone: 'America/New_York' });
    mockTx.location.create.mockResolvedValue({ id: 42 });
    const result = await pdfImportService.acceptPendingEntity(USER_ID, 5, TRIP_ID);
    return { result, data: createdData(mockTx.activity) };
  };

  it('creates an activity at its place, on its own clock, with the cost under transportation', async () => {
    const { result, data } = await accept(pickup);
    expect(result).toEqual({ createdEntityId: 99, createdEntityType: 'ACTIVITY' });
    expect(mockTx.transportation.create).not.toHaveBeenCalled();
    expect(data).toMatchObject({ name: pickup.name, locationId: 42, timezone: 'America/Los_Angeles', bookingReference: 'CAR321' });
    expect(data.startTime.toISOString()).toBe('2027-05-16T03:30:00.000Z');
    expect(createdData(mockTx.location)).toMatchObject({ name: 'Hertz LAX', address: pickup.address });
    // The expense falls on the local day of the pick-up, not the UTC one.
    expect(data.costExpense.create).toMatchObject({
      amount: 245.1, currency: 'USD', category: 'transportation', date: new Date('2027-05-15T00:00:00.000Z'),
    });
  });

  it('reuses the place the trip already has when the car goes back to it, and adds no second cost', async () => {
    mockTx.location.findMany.mockResolvedValue([place(6, null), place(7, pickup.address.toUpperCase())]);
    const { data } = await accept({ ...pickup, rental: 'dropoff', cost: undefined, currency: undefined });
    expect(mockTx.location.findMany.mock.calls[0][0].where).toEqual({
      tripId: TRIP_ID, name: { equals: 'Hertz LAX', mode: 'insensitive' },
    });
    expect(data.locationId).toBe(7);
    expect(mockTx.location.update).not.toHaveBeenCalled();
    expect(mockTx.location.create).not.toHaveBeenCalled();
    expect(data).not.toHaveProperty('costExpense');
  });

  it('fills in the address of a place that has none, keeping what it already knows', async () => {
    mockTx.location.findMany.mockResolvedValue([{ ...place(6, null), city: 'LA' }]);
    const { data } = await accept(pickup);
    expect(data.locationId).toBe(6);
    expect(mockTx.location.update).toHaveBeenCalledWith({
      where: { id: 6 }, data: expect.objectContaining({ address: pickup.address, city: 'LA' }),
    });
  });

  it('makes a new place for another branch with the same name', async () => {
    mockTx.location.findMany.mockResolvedValue([place(6, 'Denver, CO')]);
    const { data } = await accept(pickup);
    expect(data.locationId).toBe(42);
    expect(mockTx.location.update).not.toHaveBeenCalled();
  });

  it('accepts a drop-off with no place or time', async () => {
    const { data } = await accept({
      rental: 'dropoff', name: 'Drop off rental car', locationName: '', address: '', startTime: '', timezone: '', bookingReference: '',
    });
    expect(data).toMatchObject({ startTime: null, allDay: false, locationId: null, timezone: null, bookingReference: null });
    expect(mockTx.location.create).not.toHaveBeenCalled();
  });

  it('asks for a usable cost instead of dropping it', async () => {
    await expect(accept({ ...pickup, cost: 'free' })).rejects.toMatchObject({ statusCode: 400 });
    expect(mockTx.activity.create).not.toHaveBeenCalled();
  });

  it('does not add a place or a cost to an ordinary activity', async () => {
    const { data } = await accept({ ...pickup, rental: undefined });
    expect(data).not.toHaveProperty('locationId');
    expect(data).not.toHaveProperty('costExpense');
  });
});
