/**
 * Trip invitation by token: the emailed link, the public preview and token acceptance.
 *
 * - The preview exposes only what the invitation page needs (no token, no inviter email).
 * - Accepting by token works only for the account that owns the invited email.
 * - Opening the link a second time still resolves to the trip.
 * - Sending (and resending) emails a link to /trip-invite and survives a mail failure.
 */

jest.mock('@prisma/client', () => ({
  Prisma: { Decimal: class {} },
  EntityType: {},
}));

const mockPrisma = {
  trip: { findFirst: jest.fn(), findUnique: jest.fn() },
  user: { findUnique: jest.fn() },
  tripCollaborator: { findUnique: jest.fn(), create: jest.fn() },
  tripInvitation: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  $transaction: jest.fn((cb: unknown) =>
    typeof cb === 'function' ? (cb as (tx: unknown) => unknown)(mockPrisma) : Promise.resolve(cb)
  ),
};
jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrisma }));

const mockSendTripInvitation = jest.fn();
const mockIsConfigured = jest.fn();
jest.mock('../email.service', () => ({
  emailService: {
    sendTripInvitation: (...args: unknown[]) => mockSendTripInvitation(...args),
    isConfigured: () => mockIsConfigured(),
  },
}));
jest.mock('../user.service', () => ({
  __esModule: true,
  default: { getEffectiveSmtpConfig: jest.fn().mockResolvedValue(null) },
}));

import { collaborationService } from '../collaboration.service';
import { config } from '../../config';

const future = new Date(Date.now() + 86_400_000);

const invitationRow = {
  id: 9,
  tripId: 100,
  email: 'invitee@example.com',
  status: 'pending',
  permissionLevel: 'edit',
  token: 'tok',
  message: null,
  expiresAt: future,
  trip: { id: 100, title: 'Lisbon' },
  invitedBy: { id: 1, username: 'owner', email: 'owner@example.com' },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockSendTripInvitation.mockResolvedValue(true);
  mockIsConfigured.mockReturnValue(true);
});

describe('getInvitationByToken (public preview)', () => {
  it('returns only the fields the invitation page needs', async () => {
    mockPrisma.tripInvitation.findUnique.mockResolvedValue({
      ...invitationRow,
      token: undefined,
    });
    mockPrisma.user.findUnique.mockResolvedValue(null);

    const preview = await collaborationService.getInvitationByToken('tok');

    expect(preview).toEqual({
      email: 'invitee@example.com',
      status: 'pending',
      permissionLevel: 'edit',
      expiresAt: future,
      trip: { title: 'Lisbon' },
      invitedBy: { username: 'owner' },
      message: null,
      hasAccount: false,
    });
    expect(JSON.stringify(preview)).not.toContain('owner@example.com');
    const select = mockPrisma.tripInvitation.findUnique.mock.calls[0][0].select;
    expect(select.token).toBeUndefined();
  });

  it('includes the personal message, capped, for the invitation page', async () => {
    mockPrisma.tripInvitation.findUnique.mockResolvedValue({ ...invitationRow, message: 'x'.repeat(900) });
    mockPrisma.user.findUnique.mockResolvedValue(null);
    const preview = await collaborationService.getInvitationByToken('tok');
    expect(preview.message).toHaveLength(500);
  });

  it('reports an existing account', async () => {
    mockPrisma.tripInvitation.findUnique.mockResolvedValue(invitationRow);
    mockPrisma.user.findUnique.mockResolvedValue({ id: 5 });
    expect((await collaborationService.getInvitationByToken('tok')).hasAccount).toBe(true);
  });

  it('404s for an unknown token and 400s for an expired one', async () => {
    mockPrisma.tripInvitation.findUnique.mockResolvedValueOnce(null);
    await expect(collaborationService.getInvitationByToken('nope')).rejects.toMatchObject({ statusCode: 404 });

    mockPrisma.tripInvitation.findUnique.mockResolvedValueOnce({
      ...invitationRow,
      expiresAt: new Date(Date.now() - 1000),
    });
    await expect(collaborationService.getInvitationByToken('tok')).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('acceptInvitationByToken', () => {
  it('refuses an account whose email is not the invited one', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 7, email: 'someone-else@example.com' });
    mockPrisma.tripInvitation.findUnique.mockResolvedValue(invitationRow);

    await expect(collaborationService.acceptInvitationByToken(7, 'tok')).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(mockPrisma.tripCollaborator.create).not.toHaveBeenCalled();
  });

  it('404s for an unknown token', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 7, email: 'invitee@example.com' });
    mockPrisma.tripInvitation.findUnique.mockResolvedValue(null);
    await expect(collaborationService.acceptInvitationByToken(7, 'nope')).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('matches the email case-insensitively and joins the trip', async () => {
    const collaborator = { id: 1, tripId: 100, userId: 7, permissionLevel: 'edit' };
    // First lookups serve acceptInvitationByToken, later ones acceptInvitation.
    mockPrisma.user.findUnique.mockResolvedValue({ id: 7, email: 'Invitee@Example.com' });
    mockPrisma.tripInvitation.findUnique.mockResolvedValue(invitationRow);
    mockPrisma.tripCollaborator.findUnique.mockResolvedValue(null);
    mockPrisma.tripInvitation.findFirst.mockResolvedValue({ ...invitationRow, trip: {} });
    mockPrisma.tripCollaborator.create.mockResolvedValue(collaborator);

    const result = await collaborationService.acceptInvitationByToken(7, 'tok');

    expect(result).toEqual(collaborator);
    expect(mockPrisma.tripInvitation.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 9 }, data: expect.objectContaining({ status: 'accepted' }) })
    );
  });

  it('is idempotent for someone who already joined', async () => {
    const collaborator = { id: 1, tripId: 100, userId: 7 };
    mockPrisma.user.findUnique.mockResolvedValue({ id: 7, email: 'invitee@example.com' });
    mockPrisma.tripInvitation.findUnique.mockResolvedValue(invitationRow);
    mockPrisma.tripCollaborator.findUnique.mockResolvedValue(collaborator);

    await expect(collaborationService.acceptInvitationByToken(7, 'tok')).resolves.toEqual(collaborator);
    expect(mockPrisma.tripCollaborator.create).not.toHaveBeenCalled();
  });
});

describe('emailed trip invitation', () => {
  const setupSend = () => {
    mockPrisma.trip.findFirst.mockResolvedValue({ id: 100, userId: 1 });
    mockPrisma.trip.findUnique.mockResolvedValue({
      id: 100,
      userId: 1,
      user: { id: 1, username: 'owner', email: 'owner@example.com' },
    });
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.tripInvitation.findFirst.mockResolvedValue(null);
    mockPrisma.tripInvitation.create.mockResolvedValue(invitationRow);
  };

  it('emails a link to the invitation page on the configured app URL', async () => {
    setupSend();
    const result = await collaborationService.sendInvitation(1, 100, {
      email: 'invitee@example.com',
      permissionLevel: 'edit',
    });

    expect(result.emailSent).toBe(true);
    const payload = mockSendTripInvitation.mock.calls[0][0];
    expect(payload.acceptUrl).toBe(`${config.frontendUrl}/trip-invite?token=tok`);
    expect(payload.tripTitle).toBe('Lisbon');
  });

  it('still creates the invitation when the email fails', async () => {
    setupSend();
    mockSendTripInvitation.mockRejectedValue(new Error('smtp down'));
    const result = await collaborationService.sendInvitation(1, 100, {
      email: 'invitee@example.com',
      permissionLevel: 'edit',
    });
    expect(result.emailSent).toBe(false);
    expect(result.id).toBe(9);
  });
});

describe('trip invitation email abuse limits', () => {
  const lastSentExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const asOwner = () => {
    mockPrisma.trip.findFirst.mockResolvedValue({ id: 100, userId: 1 });
    mockPrisma.trip.findUnique.mockResolvedValue({
      id: 100,
      userId: 1,
      user: { id: 1, username: 'owner', email: 'owner@example.com' },
    });
    mockPrisma.user.findUnique.mockResolvedValue(null);
  };

  it('moves the expiry back when nothing was emailed, so no cooldown starts', async () => {
    asOwner();
    mockPrisma.tripInvitation.findFirst.mockResolvedValue(null);
    mockPrisma.tripInvitation.create.mockResolvedValue(invitationRow);
    mockPrisma.tripInvitation.update.mockResolvedValue({});
    mockIsConfigured.mockReturnValue(false);

    const result = await collaborationService.sendInvitation(1, 100, { email: 'a@example.com', permissionLevel: 'view' });

    expect(result.emailSkippedReason).toBe('not_configured');
    const moved = mockPrisma.tripInvitation.update.mock.calls[0][0].data.expiresAt as Date;
    const cooldownEdge = Date.now() - 10 * 60 * 1000 + 7 * 24 * 60 * 60 * 1000;
    expect(moved.getTime()).toBeLessThan(cooldownEdge);
    expect(result.expiresAt).toBe(moved);
    mockIsConfigured.mockReturnValue(true);
  });

  it('sends no second email to the same address inside the cooldown, but still creates the invitation', async () => {
    asOwner();
    // 1st findFirst: an existing pending invitation for this trip (none). 2nd: emailed recently.
    mockPrisma.tripInvitation.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ expiresAt: lastSentExpiry });
    mockPrisma.tripInvitation.create.mockResolvedValue(invitationRow);

    const result = await collaborationService.sendInvitation(1, 100, {
      email: 'Invitee@Example.com',
      permissionLevel: 'edit',
    });

    expect(mockPrisma.tripInvitation.create).toHaveBeenCalled();
    // The attempt sends nothing, so it keeps the last-emailed time instead of pushing it on.
    expect(mockPrisma.tripInvitation.create.mock.calls[0][0].data.expiresAt).toBe(lastSentExpiry);
    expect(result.emailSent).toBe(false);
    expect(result.emailSkippedReason).toBe('cooldown');
    expect(mockSendTripInvitation).not.toHaveBeenCalled();
  });

  it('measures the cooldown across all the inviter trips and statuses, so another trip or cancel and re-invite cannot dodge it', async () => {
    asOwner();
    mockPrisma.tripInvitation.findFirst.mockResolvedValue(null);
    mockPrisma.tripInvitation.create.mockResolvedValue(invitationRow);
    await collaborationService.sendInvitation(1, 100, { email: 'Invitee@Example.com', permissionLevel: 'edit' });

    const cooldownQuery = mockPrisma.tripInvitation.findFirst.mock.calls[1][0].where;
    expect(cooldownQuery.invitedByUserId).toBe(1);
    expect(cooldownQuery.email).toBe('invitee@example.com');
    expect(cooldownQuery).not.toHaveProperty('tripId');
    expect(cooldownQuery).not.toHaveProperty('status');
    expect(cooldownQuery.expiresAt.gt).toBeInstanceOf(Date);
  });

  it('cancelling keeps the row so a re-invite is still inside the cooldown', async () => {
    mockPrisma.trip.findFirst.mockResolvedValue({ id: 100, userId: 1 });
    mockPrisma.tripInvitation.findFirst.mockResolvedValue({ id: 9 });
    mockPrisma.tripInvitation.update.mockResolvedValue({});
    await collaborationService.cancelInvitation(1, 100, 9);
    expect((mockPrisma.tripInvitation as any).delete).toBeUndefined();
    expect(mockPrisma.tripInvitation.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'expired' }) })
    );
  });

  it('keeps the emailed token and expiry when an invitation is re-sent inside the cooldown', async () => {
    mockPrisma.trip.findFirst.mockResolvedValue({ id: 100, userId: 1 });
    mockPrisma.tripInvitation.findFirst
      .mockResolvedValueOnce({ id: 9, tripId: 100, email: 'invitee@example.com' }) // the invitation
      .mockResolvedValueOnce({ expiresAt: lastSentExpiry }); // emailed recently
    mockPrisma.tripInvitation.update.mockResolvedValue(invitationRow);

    const result = await collaborationService.resendInvitation(1, 100, 9);

    const data = mockPrisma.tripInvitation.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('token');
    expect(data).not.toHaveProperty('expiresAt');
    expect(result.emailSkippedReason).toBe('cooldown');
    expect(mockSendTripInvitation).not.toHaveBeenCalled();
  });

  it('rotates the token and emails when the cooldown has passed', async () => {
    mockPrisma.trip.findFirst.mockResolvedValue({ id: 100, userId: 1 });
    mockPrisma.tripInvitation.findFirst
      .mockResolvedValueOnce({ id: 9, tripId: 100, email: 'invitee@example.com' })
      .mockResolvedValueOnce(null);
    mockPrisma.tripInvitation.update.mockResolvedValue(invitationRow);

    const result = await collaborationService.resendInvitation(1, 100, 9);

    expect(mockPrisma.tripInvitation.update.mock.calls[0][0].data).toHaveProperty('token');
    expect(result.emailSent).toBe(true);
    expect(result.emailSkippedReason).toBeNull();
  });

  it('says when no mail server is set up, and when sending failed', async () => {
    asOwner();
    mockPrisma.tripInvitation.findFirst.mockResolvedValue(null);
    mockPrisma.tripInvitation.create.mockResolvedValue(invitationRow);

    mockIsConfigured.mockReturnValue(false);
    const none = await collaborationService.sendInvitation(1, 100, { email: 'a@example.com', permissionLevel: 'view' });
    expect(none.emailSkippedReason).toBe('not_configured');

    mockIsConfigured.mockReturnValue(true);
    mockSendTripInvitation.mockResolvedValue(false);
    const failed = await collaborationService.sendInvitation(1, 100, { email: 'a@example.com', permissionLevel: 'view' });
    expect(failed.emailSkippedReason).toBe('failed');
  });

  it('lets only an owner or admin reach any sending path', async () => {
    // Not the owner, and no collaborator row: verifyTripOwnerOrAdmin fails.
    mockPrisma.trip.findFirst.mockResolvedValue(null);
    await expect(
      collaborationService.sendInvitation(2, 100, { email: 'a@example.com', permissionLevel: 'view' })
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(collaborationService.resendInvitation(2, 100, 9)).rejects.toMatchObject({ statusCode: 403 });
    expect(mockSendTripInvitation).not.toHaveBeenCalled();
    expect(mockPrisma.tripInvitation.update).not.toHaveBeenCalled();
  });
});
