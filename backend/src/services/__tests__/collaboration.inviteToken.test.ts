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
jest.mock('../email.service', () => ({
  emailService: { sendTripInvitation: (...args: unknown[]) => mockSendTripInvitation(...args) },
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
      hasAccount: false,
    });
    expect(JSON.stringify(preview)).not.toContain('owner@example.com');
    const select = mockPrisma.tripInvitation.findUnique.mock.calls[0][0].select;
    expect(select.token).toBeUndefined();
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
