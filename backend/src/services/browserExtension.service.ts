import crypto from 'crypto';
import prisma from '../config/database';
import logger from '../config/logger';
import { AppError } from '../errors/errors';
import { hashToken } from '../security/tokenHash';
import {
  BrowserExtensionConnectionSummary,
  BrowserExtensionPrincipal,
  CreateConnectionInput,
  DEFAULT_CONNECTION_NAME,
  ExtensionTrip,
  MAX_CONNECTIONS_PER_USER,
} from '../types/browserExtension.types';
import { TripStatus } from '../types/trip.types';
import { PERMISSION_HIERARCHY, toSafePermissionLevel } from './_shared/tripPermissions';
import { getUserTimezone, resolveTimezone } from './_shared/timezoneResolution';
import {
  isCurrentTrip,
  OrderableTrip,
  todayKeyInTimezone,
  tripGroupRank,
} from './_shared/tripListOrder';

const TOKEN_PREFIX = 'tlx_';
const TOKEN_PATTERN = /^tlx_[a-f0-9]{64}$/;

/** `lastUsedAt` is only rewritten once it is at least this old. */
const LAST_USED_INTERVAL_MS = 60_000;

const summarySelect = { id: true, name: true, createdAt: true, lastUsedAt: true } as const;

const invalidToken = (): AppError =>
  new AppError(
    "This browser isn't connected. Connect it again from Settings in Travel Life.",
    401
  );

/** `@db.Date` values are UTC-midnight calendar dates, so the ISO prefix is the day. */
const dateOnly = (date: Date | null): string | null =>
  date ? date.toISOString().slice(0, 10) : null;

interface PickerTrip extends OrderableTrip {
  title: string;
}

/** Which block of the picker a trip belongs to; lower comes first. */
const PICKER_GROUP = { current: 0, upcoming: 1, undated: 2, past: 3, cancelled: 4 } as const;

function pickerGroup(trip: PickerTrip, todayKey: string): number {
  // The trip list's own idea of "the trip you are on" and of what is closed.
  const rank = tripGroupRank(trip.status, isCurrentTrip(trip, todayKey));
  if (rank === tripGroupRank(TripStatus.IN_PROGRESS)) return PICKER_GROUP.current;
  if (rank === tripGroupRank(TripStatus.CANCELLED)) return PICKER_GROUP.cancelled;

  const lastDay = dateOnly(trip.endDate ?? trip.startDate);
  if (lastDay === null) return PICKER_GROUP.undated;
  return lastDay >= todayKey ? PICKER_GROUP.upcoming : PICKER_GROUP.past;
}

/**
 * Orders the extension's trip picker: the trip you are on, then upcoming trips
 * (soonest start first), undated trips, past trips (latest first) and cancelled
 * ones last. Within any block an undated trip goes after the dated ones.
 */
function sortForPicker<T extends PickerTrip>(trips: T[], todayKey: string): T[] {
  const start = (trip: PickerTrip): string | null => dateOnly(trip.startDate ?? trip.endDate);

  return [...trips].sort((a, b) => {
    const group = pickerGroup(a, todayKey);
    const byGroup = group - pickerGroup(b, todayKey);
    if (byGroup !== 0) return byGroup;

    const startA = start(a);
    const startB = start(b);
    if (startA !== startB) {
      if (startA === null) return 1;
      if (startB === null) return -1;
      const newestFirst = group === PICKER_GROUP.past || group === PICKER_GROUP.cancelled;
      return newestFirst ? startB.localeCompare(startA) : startA.localeCompare(startB);
    }
    return b.id - a.id;
  });
}

/**
 * Connections for the save-a-link browser extension.
 *
 * The extension has to stay connected for months, which an app session cannot:
 * refresh tokens rotate and a replayed one signs the user out everywhere. So it
 * gets its own long-lived token that is revocable and good for nothing beyond
 * listing trips and saving links.
 */
class BrowserExtensionService {
  async getConnections(userId: number): Promise<BrowserExtensionConnectionSummary[]> {
    return prisma.browserExtensionConnection.findMany({
      where: { userId },
      select: summarySelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  /**
   * Connects a browser. The raw token is returned here and nowhere else: only
   * its SHA-256 is stored.
   *
   * The user row is locked for the whole check-and-insert. That keeps parallel
   * requests within the limit, and serialises with a password change, so a
   * request that passed `authenticate` just before one cannot leave behind a
   * connection the change should have removed.
   *
   * @param sessionPasswordVersion - `passwordVersion` of the caller's access token
   * @throws {AppError} 401 when the password has changed since that token was issued
   * @throws {AppError} 400 when the user already has the maximum number
   */
  async createConnection(
    userId: number,
    data: CreateConnectionInput,
    sessionPasswordVersion: number
  ) {
    const token = `${TOKEN_PREFIX}${crypto.randomBytes(32).toString('hex')}`;

    const connection = await prisma.$transaction(async (tx) => {
      // FOR UPDATE: waits for any other holder, then reads the committed version.
      const [user] = await tx.$queryRaw<Array<{ password_version: number }>>`
        SELECT password_version FROM users WHERE id = ${userId} FOR UPDATE
      `;
      if (!user || user.password_version !== sessionPasswordVersion) {
        throw new AppError('You were signed out. Sign in again to continue.', 401);
      }

      const count = await tx.browserExtensionConnection.count({ where: { userId } });
      if (count >= MAX_CONNECTIONS_PER_USER) {
        throw new AppError(
          `You already have ${MAX_CONNECTIONS_PER_USER} browsers connected. Disconnect one first.`,
          400
        );
      }

      return tx.browserExtensionConnection.create({
        data: {
          userId,
          name: data.name || DEFAULT_CONNECTION_NAME,
          tokenHash: hashToken(token),
        },
        select: summarySelect,
      });
    });

    return { ...connection, token };
  }

  /** Disconnects one of the user's browsers. Also how an extension revokes itself. */
  async deleteConnection(userId: number, connectionId: number) {
    const { count } = await prisma.browserExtensionConnection.deleteMany({
      where: { id: connectionId, userId },
    });
    if (count === 0) {
      throw new AppError("We couldn't find that connection.", 404);
    }
    return { success: true };
  }

  /**
   * Resolves an extension token to the user it saves links for, and records
   * that the connection was used.
   *
   * @throws {AppError} 401 for a malformed, unknown or revoked token
   */
  async authenticateToken(token: string): Promise<BrowserExtensionPrincipal> {
    if (!TOKEN_PATTERN.test(token)) throw invalidToken();

    const connection = await prisma.browserExtensionConnection.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, userId: true, lastUsedAt: true },
    });
    if (!connection) throw invalidToken();

    await this.touch(connection.id, connection.lastUsedAt);
    return { connectionId: connection.id, userId: connection.userId };
  }

  private async touch(connectionId: number, lastUsedAt: Date | null): Promise<void> {
    const now = Date.now();
    if (lastUsedAt && now - lastUsedAt.getTime() < LAST_USED_INTERVAL_MS) return;

    try {
      // updateMany: a connection revoked a moment ago is not an error here.
      await prisma.browserExtensionConnection.updateMany({
        where: { id: connectionId },
        data: { lastUsedAt: new Date(now) },
      });
    } catch (err) {
      // "Last used" is a nicety; the request must not fail over it.
      logger.warn('[BrowserExtension] Could not record last use', {
        connectionId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * What the extension shows: who it saves for, and the trips it can save to.
   * `userId` identifies the account, since a username can change.
   */
  async getContext(
    userId: number
  ): Promise<{ userId: number; username: string; trips: ExtensionTrip[] }> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    if (!user) throw invalidToken();

    const trips = await prisma.trip.findMany({
      where: {
        archived: false,
        OR: [{ userId }, { collaborators: { some: { userId } } }],
      },
      select: {
        id: true,
        userId: true,
        title: true,
        startDate: true,
        endDate: true,
        status: true,
        createdAt: true,
        collaborators: { where: { userId }, select: { permissionLevel: true } },
      },
    });

    // Saving a link needs 'edit', the same rule verifyTripAccessWithPermission applies.
    const editable = trips.filter(
      (trip) =>
        trip.userId === userId ||
        trip.collaborators.some(
          (c) =>
            PERMISSION_HIERARCHY[toSafePermissionLevel(c.permissionLevel, 'view')] >=
            PERMISSION_HIERARCHY.edit
        )
    );

    const todayKey = todayKeyInTimezone(resolveTimezone(await getUserTimezone(userId)));

    return {
      userId,
      username: user.username,
      trips: sortForPicker(editable, todayKey).map((trip) => ({
        id: trip.id,
        title: trip.title,
        startDate: dateOnly(trip.startDate),
        endDate: dateOnly(trip.endDate),
        status: trip.status,
      })),
    };
  }
}

export default new BrowserExtensionService();
