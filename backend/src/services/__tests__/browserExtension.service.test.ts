/**
 * Browser Extension Service Tests
 *
 * Test cases:
 * - BEXT-001: A new connection returns a tlx_ token once and stores only its SHA-256
 * - BEXT-002: The name defaults to "Chrome"
 * - BEXT-003: An eleventh connection is refused
 * - BEXT-004: Listing never selects the token hash, newest first
 * - BEXT-005: Deleting is owner-scoped and 404s for someone else's connection
 * - BEXT-006: A valid token resolves to its connection and records the use
 * - BEXT-007: lastUsedAt is not rewritten within a minute
 * - BEXT-008: A failed lastUsedAt write does not fail authentication
 * - BEXT-009: Malformed and unknown tokens are refused with 401
 * - BEXT-010: Context lists only trips the user owns or can edit
 * - BEXT-011: Trips are ordered current, upcoming, undated, past, then cancelled
 * - BEXT-012: "Today" is the calendar day in the user's timezone
 * - BEXT-013: The user row is locked, inside one transaction, before counting and creating
 * - BEXT-014: A session from before a password change, or a deleted user, gets 401
 * - BEXT-015: In Progress trips come first whatever their dates
 * - BEXT-016: A planned trip covering today comes before trips still ahead
 * - BEXT-017: Cancelled trips come last
 * - BEXT-018: Context identifies the account by userId
 */
import crypto from 'crypto';

const mockPrisma = {
  browserExtensionConnection: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
    deleteMany: jest.fn(),
  },
  user: { findUnique: jest.fn() },
  trip: { findMany: jest.fn() },
  $queryRaw: jest.fn(),
  $transaction: jest.fn(),
};

// Separate from mockPrisma, so a query made outside the transaction is caught.
const mockTx = {
  browserExtensionConnection: { count: jest.fn(), create: jest.fn() },
  $queryRaw: jest.fn(),
};

jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrisma }));
jest.mock('../../config/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

import browserExtensionService from '../browserExtension.service';
import logger from '../../config/logger';

const table = mockPrisma.browserExtensionConnection;
const txTable = mockTx.browserExtensionConnection;
const TOKEN = `tlx_${'ab'.repeat(32)}`;
const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

function trip(
  id: number,
  startDate: string | null,
  endDate: string | null,
  extra: {
    userId?: number;
    status?: string;
    collaborators?: Array<{ permissionLevel: string }>;
  } = {}
) {
  return {
    id,
    userId: 1,
    title: `Trip ${id}`,
    status: 'Planning',
    createdAt: day('2026-01-01'),
    startDate: startDate ? day(startDate) : null,
    endDate: endDate ? day(endDate) : null,
    collaborators: [],
    ...extra,
  };
}

/** The user lookup serves both the username and the timezone reads. */
function givenUser(timezone: string | null = 'UTC') {
  mockPrisma.user.findUnique.mockResolvedValue({ username: 'sam', timezone });
}

describe('BrowserExtensionService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (callback: (tx: typeof mockTx) => unknown) => callback(mockTx)
    );
    mockTx.$queryRaw.mockResolvedValue([{ password_version: 0 }]);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('BEXT-001: returns a tlx_ token once and stores only its SHA-256', async () => {
    txTable.count.mockResolvedValue(0);
    txTable.create.mockImplementation(async () => ({
      id: 5,
      name: 'Edge on Windows',
      createdAt: day('2026-01-01'),
      lastUsedAt: null,
    }));

    const result = await browserExtensionService.createConnection(
      1,
      { name: 'Edge on Windows' },
      0
    );

    expect(result.token).toMatch(/^tlx_[a-f0-9]{64}$/);
    const { data, select } = txTable.create.mock.calls[0][0];
    expect(data).toEqual({ userId: 1, name: 'Edge on Windows', tokenHash: sha256(result.token) });
    expect(JSON.stringify(txTable.create.mock.calls)).not.toContain(result.token);
    expect(select).not.toHaveProperty('tokenHash');
    expect(JSON.stringify((logger.warn as jest.Mock).mock.calls)).not.toContain(result.token);
  });

  it('BEXT-002: names the connection "Chrome" when none is given', async () => {
    txTable.count.mockResolvedValue(0);
    txTable.create.mockResolvedValue({ id: 1 });

    await browserExtensionService.createConnection(1, { name: '' }, 0);

    expect(txTable.create.mock.calls[0][0].data.name).toBe('Chrome');
  });

  it('BEXT-003: refuses an eleventh connection', async () => {
    txTable.count.mockResolvedValue(10);

    await expect(browserExtensionService.createConnection(1, {}, 0)).rejects.toMatchObject({
      statusCode: 400,
      message: 'You already have 10 browsers connected. Disconnect one first.',
    });
    expect(txTable.count).toHaveBeenCalledWith({ where: { userId: 1 } });
    expect(txTable.create).not.toHaveBeenCalled();
  });

  it('BEXT-013: locks the user row before counting and creating', async () => {
    txTable.count.mockResolvedValue(0);
    txTable.create.mockResolvedValue({ id: 1 });
    mockTx.$queryRaw.mockResolvedValue([{ password_version: 3 }]);

    await browserExtensionService.createConnection(7, {}, 3);

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    const [sql, ...values] = mockTx.$queryRaw.mock.calls[0];
    expect(sql.join('?').trim()).toBe(
      'SELECT password_version FROM users WHERE id = ? FOR UPDATE'
    );
    expect(values).toEqual([7]);
    const order = (fn: jest.Mock) => fn.mock.invocationCallOrder[0];
    expect(order(mockTx.$queryRaw)).toBeLessThan(order(txTable.count));
    expect(order(txTable.count)).toBeLessThan(order(txTable.create));
    // Nothing may run outside the transaction that holds the lock.
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
    expect(table.count).not.toHaveBeenCalled();
    expect(table.create).not.toHaveBeenCalled();
  });

  it.each([
    ['the password changed', [{ password_version: 1 }]],
    ['the user is gone', []],
  ])('BEXT-014: refuses to connect when %s', async (_reason, rows) => {
    mockTx.$queryRaw.mockResolvedValue(rows);

    await expect(browserExtensionService.createConnection(1, {}, 0)).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(txTable.create).not.toHaveBeenCalled();
  });

  it('BEXT-004: lists newest first without the token hash', async () => {
    table.findMany.mockResolvedValue([]);

    await browserExtensionService.getConnections(1);

    const args = table.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ userId: 1 });
    expect(args.orderBy[0]).toEqual({ createdAt: 'desc' });
    expect(args.select).not.toHaveProperty('tokenHash');
  });

  it('BEXT-005: deletes only the owner connection', async () => {
    table.deleteMany.mockResolvedValueOnce({ count: 1 });
    await expect(browserExtensionService.deleteConnection(1, 5)).resolves.toEqual({
      success: true,
    });
    expect(table.deleteMany).toHaveBeenCalledWith({ where: { id: 5, userId: 1 } });

    table.deleteMany.mockResolvedValueOnce({ count: 0 });
    await expect(browserExtensionService.deleteConnection(2, 5)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('BEXT-006: resolves a token by its hash and records the use', async () => {
    table.findUnique.mockResolvedValue({ id: 5, userId: 1, lastUsedAt: null });
    table.updateMany.mockResolvedValue({ count: 1 });

    await expect(browserExtensionService.authenticateToken(TOKEN)).resolves.toEqual({
      connectionId: 5,
      userId: 1,
    });
    expect(table.findUnique.mock.calls[0][0].where).toEqual({ tokenHash: sha256(TOKEN) });
    expect(table.updateMany).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { lastUsedAt: expect.any(Date) },
    });
  });

  it('BEXT-007: leaves a recent lastUsedAt alone', async () => {
    table.findUnique.mockResolvedValue({
      id: 5,
      userId: 1,
      lastUsedAt: new Date(Date.now() - 30_000),
    });

    await browserExtensionService.authenticateToken(TOKEN);
    expect(table.updateMany).not.toHaveBeenCalled();

    table.findUnique.mockResolvedValue({
      id: 5,
      userId: 1,
      lastUsedAt: new Date(Date.now() - 61_000),
    });
    table.updateMany.mockResolvedValue({ count: 1 });
    await browserExtensionService.authenticateToken(TOKEN);
    expect(table.updateMany).toHaveBeenCalledTimes(1);
  });

  it('BEXT-008: succeeds when lastUsedAt cannot be written', async () => {
    table.findUnique.mockResolvedValue({ id: 5, userId: 1, lastUsedAt: null });
    table.updateMany.mockRejectedValue(new Error('read-only transaction'));

    await expect(browserExtensionService.authenticateToken(TOKEN)).resolves.toEqual({
      connectionId: 5,
      userId: 1,
    });
    expect(logger.warn).toHaveBeenCalled();
    expect(JSON.stringify((logger.warn as jest.Mock).mock.calls)).not.toContain(TOKEN);
  });

  it('BEXT-009: refuses malformed and unknown tokens', async () => {
    for (const bad of ['', 'tlx_', 'eyJhbGciOiJIUzI1NiJ9.e30.sig', `tlx_${'g'.repeat(64)}`]) {
      await expect(browserExtensionService.authenticateToken(bad)).rejects.toMatchObject({
        statusCode: 401,
      });
    }
    expect(table.findUnique).not.toHaveBeenCalled();

    table.findUnique.mockResolvedValue(null);
    await expect(browserExtensionService.authenticateToken(TOKEN)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('BEXT-010: lists only trips the user owns or can edit', async () => {
    givenUser();
    mockPrisma.trip.findMany.mockResolvedValue([
      trip(1, null, null),
      trip(2, null, null, { userId: 9, collaborators: [{ permissionLevel: 'edit' }] }),
      trip(3, null, null, { userId: 9, collaborators: [{ permissionLevel: 'admin' }] }),
      trip(4, null, null, { userId: 9, collaborators: [{ permissionLevel: 'view' }] }),
      trip(5, null, null, { userId: 9, collaborators: [{ permissionLevel: 'nonsense' }] }),
    ]);

    const result = await browserExtensionService.getContext(1);

    expect(result.username).toBe('sam');
    expect(result.trips.map((t) => t.id).sort()).toEqual([1, 2, 3]);
    const { where } = mockPrisma.trip.findMany.mock.calls[0][0];
    expect(where).toEqual({
      archived: false,
      OR: [{ userId: 1 }, { collaborators: { some: { userId: 1 } } }],
    });
  });

  it('BEXT-011: orders current, upcoming, undated, then past', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
    givenUser();
    mockPrisma.trip.findMany.mockResolvedValue([
      trip(1, '2025-01-01', '2025-01-05'), // past, older
      trip(2, null, null),
      trip(3, '2026-09-01', '2026-09-10'), // later
      trip(4, '2026-06-10', '2026-06-20'), // happening now
      trip(5, '2026-03-01', '2026-03-05'), // past, newer
      trip(6, '2026-07-01', null), // upcoming, no end
    ]);

    const result = await browserExtensionService.getContext(1);

    expect(result.trips.map((t) => t.id)).toEqual([4, 6, 3, 2, 5, 1]);
    expect(result.trips[0]).toEqual({
      id: 4,
      title: 'Trip 4',
      startDate: '2026-06-10',
      endDate: '2026-06-20',
      status: 'Planning',
    });
    expect(result.trips[3]).toMatchObject({ startDate: null, endDate: null });
  });

  it('BEXT-012: uses the user timezone to decide what is past', async () => {
    // 03:00 UTC on the 16th is still the 15th in New York.
    jest.useFakeTimers().setSystemTime(new Date('2026-06-16T03:00:00.000Z'));
    const trips = [trip(1, '2026-06-10', '2026-06-15'), trip(2, null, null)];
    mockPrisma.trip.findMany.mockResolvedValue(trips);

    givenUser('America/New_York');
    const local = await browserExtensionService.getContext(1);
    expect(local.trips.map((t) => t.id)).toEqual([1, 2]);

    givenUser('UTC');
    const utc = await browserExtensionService.getContext(1);
    expect(utc.trips.map((t) => t.id)).toEqual([2, 1]);
  });
  const orderOf = async (trips: Array<ReturnType<typeof trip>>) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
    givenUser();
    mockPrisma.trip.findMany.mockResolvedValue(trips);
    return (await browserExtensionService.getContext(1)).trips.map((t) => t.id);
  };

  it.each([
    ['undated', null, null],
    ['open-ended and started long ago', '2025-01-01', null],
    ['past its end date', '2026-05-01', '2026-05-10'],
  ])('BEXT-015: an In Progress trip that is %s comes first', async (_case, start, end) => {
    const ids = await orderOf([
      trip(1, '2026-06-20', '2026-06-25'),
      trip(2, start, end, { status: 'In Progress' }),
    ]);
    expect(ids).toEqual([2, 1]);
  });

  it.each(['Planning', 'Planned'])(
    'BEXT-016: a %s trip covering today comes before one still ahead',
    async (status) => {
      const ids = await orderOf([
        trip(1, '2026-06-16', '2026-06-18'),
        trip(2, '2026-06-14', '2026-06-20', { status }),
      ]);
      expect(ids).toEqual([2, 1]);
    }
  );

  it('BEXT-017: puts cancelled trips last, even ones covering today', async () => {
    const ids = await orderOf([
      trip(1, '2026-06-14', '2026-06-20', { status: 'Cancelled' }),
      trip(2, '2027-01-01', '2027-01-05', { status: 'Cancelled' }),
      trip(3, null, null, { status: 'Cancelled' }),
      trip(4, '2020-01-01', '2020-01-05', { status: 'Completed' }),
      trip(5, null, null),
      trip(6, '2026-07-01', '2026-07-05'),
    ]);
    expect(ids).toEqual([6, 5, 4, 2, 1, 3]);
  });

  it('BEXT-018: identifies the account and reads only its own collaborator rows', async () => {
    givenUser();
    mockPrisma.trip.findMany.mockResolvedValue([]);

    await expect(browserExtensionService.getContext(7)).resolves.toEqual({
      userId: 7,
      username: 'sam',
      trips: [],
    });
    expect(mockPrisma.trip.findMany.mock.calls[0][0].select.collaborators).toEqual({
      where: { userId: 7 },
      select: { permissionLevel: true },
    });
  });
});
