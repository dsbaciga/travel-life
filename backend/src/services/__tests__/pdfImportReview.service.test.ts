import { jest, describe, it, expect, beforeEach } from '@jest/globals';

jest.mock('@prisma/client', () => ({
  Prisma: jest.requireActual<typeof import('@prisma/client')>('@prisma/client').Prisma,
  PendingEntityType: { TRANSPORTATION: 'TRANSPORTATION', LODGING: 'LODGING', ACTIVITY: 'ACTIVITY', LOCATION: 'LOCATION' },
  PendingEntityStatus: { PENDING: 'PENDING', ACCEPTED: 'ACCEPTED', REJECTED: 'REJECTED' },
  PdfImportStatus: {},
}));
jest.mock('../../config/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

type Row = {
  id: number;
  userId: number;
  pdfImportId: number;
  entityType: string;
  parsedData: Record<string, unknown>;
  status: string;
  createdEntityId: number | null;
  createdEntityType: string | null;
};
let rows: Row[] = [];

const mockImportFindFirst = jest.fn<(a: { where: { id: number; userId: number } }) => Promise<unknown>>();
const mockTripFindFirst = jest.fn<(...a: unknown[]) => Promise<unknown>>();

jest.mock('../../config/database', () => ({
  __esModule: true,
  default: {
    pdfImport: { findFirst: (a: { where: { id: number; userId: number } }) => mockImportFindFirst(a) },
    trip: { findFirst: (...a: unknown[]) => mockTripFindFirst(...a) },
    pendingEntity: {
      findMany: async (a: { where: { pdfImportId: number; userId: number; status?: string; id?: { in: number[] } } }) =>
        rows.filter(
          (r) =>
            r.pdfImportId === a.where.pdfImportId &&
            r.userId === a.where.userId &&
            (a.where.status === undefined || r.status === a.where.status) &&
            (a.where.id === undefined || a.where.id.in.includes(r.id))
        ),
      findFirst: async (a: { where: { id: number } }) => rows.find((r) => r.id === a.where.id) ?? null,
    },
  },
}));

const mockAccept = jest.fn<(...a: unknown[]) => Promise<unknown>>();
jest.mock('../pdfImport.service', () => ({
  ...jest.requireActual<typeof import('../pdfImport.service')>('../pdfImport.service'),
  pdfImportService: { acceptPendingEntity: (...a: unknown[]) => mockAccept(...a) },
}));

const mockCreateTrip = jest.fn<(...a: unknown[]) => Promise<{ id: number }>>();
const mockDeleteTrip = jest.fn<(...a: unknown[]) => Promise<unknown>>();
jest.mock('../trip.service', () => ({
  __esModule: true,
  default: {
    createTrip: (...a: unknown[]) => mockCreateTrip(...a),
    deleteTrip: (...a: unknown[]) => mockDeleteTrip(...a),
  },
}));
jest.mock('../_shared/timezoneResolution', () => ({
  getUserTimezone: async () => 'America/New_York',
  resolveTimezone: (...zones: Array<string | null | undefined>) => zones.find((z) => z) ?? 'UTC',
}));

import { pdfImportReviewService, suggestTripFromEntities, resetAcceptLocks, samePlace, placeKey } from '../pdfImportReview.service';

const row = (id: number, over: Partial<Row> = {}): Row => ({
  id,
  userId: 1,
  pdfImportId: 10,
  entityType: 'LODGING',
  parsedData: { name: `Stay ${id}`, checkInDate: '2027-03-12', checkOutDate: '2027-03-14' },
  status: 'PENDING',
  createdEntityId: null,
  createdEntityType: null,
  ...over,
});

/** Accept that claims atomically like the real transaction: the first caller wins. */
function realisticAccept() {
  mockAccept.mockImplementation(async (_u, id) => {
    const r = rows.find((x) => x.id === id)!;
    await Promise.resolve();
    if (r.status !== 'PENDING') throw Object.assign(new Error('That item was already reviewed.'), { statusCode: 400 });
    r.status = 'ACCEPTED';
    r.createdEntityId = 1000 + id;
    r.createdEntityType = r.entityType;
    return { createdEntityId: r.createdEntityId, createdEntityType: r.entityType };
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetAcceptLocks();
  rows = [row(1), row(2), row(3)];
  mockImportFindFirst.mockImplementation(async ({ where }) => (where.id === 10 && where.userId === 1 ? { id: 10 } : null));
  mockTripFindFirst.mockResolvedValue({ id: 5 });
  mockCreateTrip.mockResolvedValue({ id: 77 });
  mockDeleteTrip.mockResolvedValue({});
  realisticAccept();
});

describe('acceptAll into an existing trip', () => {
  it('accepts every pending item and reports each', async () => {
    const result = await pdfImportReviewService.acceptAll(1, 10, { tripId: 5 });
    expect(result).toMatchObject({ tripId: 5, tripCreated: false, accepted: 3, failed: 0 });
    expect(result.results.map((r) => r.status)).toEqual(['accepted', 'accepted', 'accepted']);
    expect(mockCreateTrip).not.toHaveBeenCalled();
  });

  it('passes per-item edits through as overrides and honours the item list', async () => {
    await pdfImportReviewService.acceptAll(1, 10, { tripId: 5 }, [{ id: 2, overrides: { name: 'Edited' } }]);
    expect(mockAccept).toHaveBeenCalledTimes(1);
    expect(mockAccept).toHaveBeenCalledWith(1, 2, 5, { name: 'Edited' });
    expect(rows.map((r) => r.status)).toEqual(['PENDING', 'ACCEPTED', 'PENDING']);
  });

  it("refuses another user's import with 404 and touches nothing", async () => {
    await expect(pdfImportReviewService.acceptAll(2, 10, { tripId: 5 })).rejects.toMatchObject({ statusCode: 404 });
    expect(mockAccept).not.toHaveBeenCalled();
  });

  it("refuses a trip that is not the user's", async () => {
    mockTripFindFirst.mockResolvedValue(null);
    await expect(pdfImportReviewService.acceptAll(1, 10, { tripId: 999 })).rejects.toMatchObject({ statusCode: 404 });
    expect(mockAccept).not.toHaveBeenCalled();
  });

  it('reports an item from another import as failed instead of accepting it', async () => {
    rows.push(row(9, { pdfImportId: 11 }));
    const result = await pdfImportReviewService.acceptAll(1, 10, { tripId: 5 }, [{ id: 9 }, { id: 1 }]);
    expect(result.results.find((r) => r.id === 9)).toMatchObject({ status: 'failed' });
    expect(result.accepted).toBe(1);
    expect(rows.find((r) => r.id === 9)!.status).toBe('PENDING');
  });

  it('reports partial failure per item and keeps the ones that worked', async () => {
    mockAccept.mockImplementation(async (_u, id) => {
      if (id === 2) throw Object.assign(new Error('Add check-in and check-out dates for this stay.'), { statusCode: 400 });
      return { createdEntityId: 1000 + (id as number), createdEntityType: 'LODGING' };
    });
    const result = await pdfImportReviewService.acceptAll(1, 10, { tripId: 5 });
    expect(result.accepted).toBe(2);
    expect(result.failed).toBe(1);
    expect(result.results.find((r) => r.id === 2)).toMatchObject({ status: 'failed' });
    expect(result.results.find((r) => r.id === 1)).toMatchObject({ status: 'accepted', createdEntityId: 1001 });
  });

  it('is safe to retry: a second run reports already_accepted and creates nothing', async () => {
    await pdfImportReviewService.acceptAll(1, 10, { tripId: 5 });
    mockAccept.mockClear();
    const again = await pdfImportReviewService.acceptAll(1, 10, { tripId: 5 });
    expect(mockAccept).not.toHaveBeenCalled();
    expect(again.accepted).toBe(0);
    expect(again.results.map((r) => r.status)).toEqual(['already_accepted', 'already_accepted', 'already_accepted']);
    expect(again.results[0].createdEntityId).toBe(1001);
  });

  it('skips rejected items', async () => {
    rows[1].status = 'REJECTED';
    const result = await pdfImportReviewService.acceptAll(1, 10, { tripId: 5 });
    expect(result.results.find((r) => r.id === 2)!.status).toBe('skipped');
    expect(result.accepted).toBe(2);
  });
});

describe('concurrent accepts', () => {
  it('a double click: the second accept-all is refused while the first runs, and only one set is created', async () => {
    const [a, b] = await Promise.allSettled([
      pdfImportReviewService.acceptAll(1, 10, { tripId: 5 }),
      pdfImportReviewService.acceptAll(1, 10, { tripId: 5 }),
    ]);
    const statuses = [a, b].map((r) => r.status);
    expect(statuses.sort()).toEqual(['fulfilled', 'rejected']);
    const rejected = [a, b].find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ statusCode: 409 });
    const created = rows.filter((r) => r.createdEntityId !== null);
    expect(created).toHaveLength(3);
    expect(mockAccept).toHaveBeenCalledTimes(3);
  });

  it('a double click with a new trip makes one trip', async () => {
    const newTrip = { title: 'Lisbon', startDate: '2027-03-12', endDate: '2027-03-14' };
    await Promise.allSettled([
      pdfImportReviewService.acceptAll(1, 10, { newTrip }),
      pdfImportReviewService.acceptAll(1, 10, { newTrip }),
    ]);
    expect(mockCreateTrip).toHaveBeenCalledTimes(1);
  });

  it('an item accepted by a parallel single accept between read and write counts as already_accepted', async () => {
    mockAccept.mockImplementation(async (_u, id) => {
      rows.find((r) => r.id === id)!.status = 'ACCEPTED';
      rows.find((r) => r.id === id)!.createdEntityId = 555;
      throw Object.assign(new Error('That item was already reviewed.'), { statusCode: 400 });
    });
    const result = await pdfImportReviewService.acceptAll(1, 10, { tripId: 5 }, [{ id: 1 }]);
    expect(result.results[0]).toMatchObject({ status: 'already_accepted', createdEntityId: 555 });
    expect(result.failed).toBe(0);
  });

  it('releases the lock after a failure so the user can retry', async () => {
    mockTripFindFirst.mockResolvedValueOnce(null);
    await expect(pdfImportReviewService.acceptAll(1, 10, { tripId: 5 })).rejects.toMatchObject({ statusCode: 404 });
    await expect(pdfImportReviewService.acceptAll(1, 10, { tripId: 5 })).resolves.toMatchObject({ accepted: 3 });
  });
});

describe('acceptAll into a new trip', () => {
  const newTrip = { title: 'Lisbon', startDate: '2027-03-12', endDate: '2027-03-14' };

  it('creates the trip through the trip service with the confirmed title and dates, then accepts into it', async () => {
    const result = await pdfImportReviewService.acceptAll(1, 10, { newTrip });
    expect(mockCreateTrip).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ title: 'Lisbon', startDate: '2027-03-12', endDate: '2027-03-14' })
    );
    expect(mockAccept).toHaveBeenCalledWith(1, 1, 77, undefined);
    expect(result).toMatchObject({ tripId: 77, tripCreated: true, accepted: 3 });
  });

  it('removes the trip again when not one item could be added, and says why per item', async () => {
    mockAccept.mockRejectedValue(Object.assign(new Error('Add check-in and check-out dates for this stay.'), { statusCode: 400 }));
    const result = await pdfImportReviewService.acceptAll(1, 10, { newTrip });
    expect(mockDeleteTrip).toHaveBeenCalledWith(1, 77);
    expect(result).toMatchObject({ tripId: null, tripCreated: false, accepted: 0, failed: 3 });
    expect(result.results.every((r) => r.status === 'failed' && r.error)).toBe(true);
  });

  it('keeps the trip when only some items failed', async () => {
    mockAccept.mockImplementation(async (_u, id) => {
      if (id !== 1) throw new Error('boom');
      return { createdEntityId: 1, createdEntityType: 'LODGING' };
    });
    const result = await pdfImportReviewService.acceptAll(1, 10, { newTrip });
    expect(mockDeleteTrip).not.toHaveBeenCalled();
    expect(result).toMatchObject({ tripId: 77, tripCreated: true, accepted: 1, failed: 2 });
  });

  it('still names the trip if removing it fails', async () => {
    mockAccept.mockRejectedValue(new Error('boom'));
    mockDeleteTrip.mockRejectedValue(new Error('db down'));
    const result = await pdfImportReviewService.acceptAll(1, 10, { newTrip });
    expect(result.tripId).toBe(77);
  });

  it('creates nothing when the trip itself cannot be created', async () => {
    mockCreateTrip.mockRejectedValue(new Error('db down'));
    await expect(pdfImportReviewService.acceptAll(1, 10, { newTrip })).rejects.toThrow('db down');
    expect(mockAccept).not.toHaveBeenCalled();
  });

  it('refuses to make a trip when nothing is left to add', async () => {
    rows.forEach((r) => (r.status = 'ACCEPTED'));
    await expect(pdfImportReviewService.acceptAll(1, 10, { newTrip })).rejects.toMatchObject({ statusCode: 409 });
    expect(mockCreateTrip).not.toHaveBeenCalled();
  });
});

describe('suggestTripFromEntities', () => {
  it('uses local calendar days, not UTC days, for an evening departure west of UTC', () => {
    const suggestion = suggestTripFromEntities(
      [
        {
          entityType: 'TRANSPORTATION',
          parsedData: {
            departureTime: '2027-03-12T21:30:00',
            arrivalTime: '2027-03-13T09:10:00',
            startTimezone: 'America/New_York',
            endTimezone: 'Europe/Lisbon',
            toLocationName: 'Lisbon (LIS)',
          },
        },
      ],
      'America/New_York'
    );
    // 21:30 New York on the 12th is the 13th in UTC; the trip must start on the 12th.
    expect(suggestion).toEqual({ title: 'Lisbon', startDate: '2027-03-12', endDate: '2027-03-13' });
  });

  it('takes date-only stays as printed and the earliest and latest across items', () => {
    const suggestion = suggestTripFromEntities(
      [
        { entityType: 'LODGING', parsedData: { name: 'H', address: '1 Rua Augusta, Lisbon, Portugal', checkInDate: '2027-03-14', checkOutDate: '2027-03-18' } },
        { entityType: 'ACTIVITY', parsedData: { name: 'Tour', startTime: '2027-03-10T09:00:00' } },
      ],
      'Europe/Lisbon'
    );
    expect(suggestion.startDate).toBe('2027-03-10');
    expect(suggestion.endDate).toBe('2027-03-18');
  });

  it('falls back to a generic title and null dates when nothing is readable', () => {
    expect(suggestTripFromEntities([{ entityType: 'ACTIVITY', parsedData: { name: 'x', startTime: 'soon' } }], null)).toEqual({
      title: 'New trip',
      startDate: null,
      endDate: null,
    });
  });
});

describe('suggestTrip', () => {
  it("is not available for another user's import", async () => {
    await expect(pdfImportReviewService.suggestTrip(2, 10)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('suggested trip destination from transport legs', () => {
  const leg = (from: string, to: string, dep: string, arr: string, tz = 'UTC') => ({
    entityType: 'TRANSPORTATION',
    parsedData: { fromLocationName: from, toLocationName: to, departureTime: dep, arrivalTime: arr, startTimezone: tz, endTimezone: tz },
  });
  const title = (legs: ReturnType<typeof leg>[]) => suggestTripFromEntities(legs, 'UTC').title;

  it('names the far end of a flight-only round trip, not the home airport', () => {
    expect(
      title([
        leg('New York (JFK)', 'Lisbon (LIS)', '2027-03-12T21:00:00', '2027-03-13T09:00:00'),
        leg('Lisbon (LIS)', 'New York (JFK)', '2027-03-20T10:00:00', '2027-03-20T13:00:00'),
      ])
    ).toBe('Lisbon');
  });

  it('handles rows created out of order', () => {
    expect(
      title([
        leg('Lisbon (LIS)', 'New York (JFK)', '2027-03-20T10:00:00', '2027-03-20T13:00:00'),
        leg('New York (JFK)', 'Lisbon (LIS)', '2027-03-12T21:00:00', '2027-03-13T09:00:00'),
      ])
    ).toBe('Lisbon');
  });

  it('picks the longest stay in a round trip with connections both ways', () => {
    expect(
      title([
        leg('New York (JFK)', 'London (LHR)', '2027-03-12T20:00:00', '2027-03-13T08:00:00'),
        leg('London (LHR)', 'Lisbon (LIS)', '2027-03-13T10:00:00', '2027-03-13T12:30:00'),
        leg('Lisbon (LIS)', 'Madrid (MAD)', '2027-03-20T08:00:00', '2027-03-20T09:00:00'),
        leg('Madrid (MAD)', 'New York (JFK)', '2027-03-20T11:00:00', '2027-03-20T14:00:00'),
      ])
    ).toBe('Lisbon');
  });

  it('uses the final destination of a one-way journey with a short layover', () => {
    expect(
      title([
        leg('New York (JFK)', 'London (LHR)', '2027-03-12T20:00:00', '2027-03-13T08:00:00'),
        leg('London (LHR)', 'Lisbon (LIS)', '2027-03-13T10:00:00', '2027-03-13T12:30:00'),
      ])
    ).toBe('Lisbon');
    expect(title([leg('New York (JFK)', 'Lisbon (LIS)', '2027-03-12T20:00:00', '2027-03-13T08:00:00')])).toBe('Lisbon');
  });

  it('handles an open jaw (home to Lisbon, Rome back home)', () => {
    expect(
      title([
        leg('New York (JFK)', 'Lisbon (LIS)', '2027-03-12T20:00:00', '2027-03-13T08:00:00'),
        leg('Rome (FCO)', 'New York (EWR)', '2027-03-20T10:00:00', '2027-03-20T14:00:00'),
      ])
    ).toBe('Lisbon');
  });

  it('treats JFK out and EWR back as the same origin when the city text matches', () => {
    // no stay is visible (times missing on the return), so the origin must not win
    expect(
      title([
        leg('New York (JFK)', 'Lisbon (LIS)', '2027-03-12T20:00:00', ''),
        leg('Lisbon (LIS)', 'New York Newark (EWR)', '', ''),
      ])
    ).toBe('Lisbon');
  });

  it('falls back to the first destination that is not the origin when times are missing', () => {
    expect(
      title([
        { entityType: 'TRANSPORTATION', parsedData: { fromLocationName: 'Boston', toLocationName: 'Lisbon International Airport' } },
        { entityType: 'TRANSPORTATION', parsedData: { fromLocationName: 'Lisbon', toLocationName: 'Boston' } },
      ])
    ).toBe('Lisbon');
  });

  it('matches place spellings tolerantly, and does not guess when unsure', () => {
    expect(samePlace('New York (JFK)', 'New York John F. Kennedy International Airport')).toBe(true);
    expect(samePlace('JFK', 'JFK')).toBe(true);
    expect(samePlace('New York (JFK)', 'Newark (EWR)')).toBe(false);
    expect(samePlace(null, 'Lisbon')).toBe(false);
    expect(placeKey('Lisbon Humberto Delgado Airport (LIS)')).toBe('lisbon humberto delgado');
  });
});

describe('suggestTripFromEntities with a car rental', () => {
  const half = (rental: string, startTime: string) => ({
    entityType: 'ACTIVITY',
    parsedData: { rental, name: 'x', locationName: 'Lisbon Airport', address: '', startTime, timezone: 'Europe/Lisbon' },
  });
  const rental = [half('pickup', '2027-05-15T12:30:00'), half('dropoff', '2027-05-18T10:00:00')];

  it('covers pick-up to drop-off and names the trip after the pick-up place', () => {
    expect(suggestTripFromEntities(rental, 'America/New_York')).toEqual({
      title: 'Lisbon', startDate: '2027-05-15', endDate: '2027-05-18',
    });
  });

  it('manages without a place or a drop-off time', () => {
    const bare = { entityType: 'ACTIVITY', parsedData: { rental: 'dropoff', name: 'x', locationName: '', address: '', startTime: '' } };
    expect(suggestTripFromEntities([bare], null)).toEqual({ title: 'New trip', startDate: null, endDate: null });
  });
});
