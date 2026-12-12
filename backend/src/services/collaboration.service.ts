import prisma from '../config/database';
import { AppError } from '../errors/errors';
import crypto from 'crypto';
import type {
  SendInvitationInput,
  UpdateCollaboratorInput,
  PermissionLevelType,
} from '../types/collaboration.types';

import { PermissionLevel, InvitationStatus } from '../types/collaboration.types';
import { config } from '../config';
import logger from '../config/logger';
import { emailService } from './email.service';
import userService from './user.service';

// Default invitation expiry: 7 days
const INVITATION_EXPIRY_DAYS = 7;
const PREVIEW_MESSAGE_MAX = 500;
const INVITATION_LIFETIME_MS = 24 * 60 * 60 * 1000;

/**
 * Generate a secure random token for invitations
 */
function generateInvitationToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/** Path of the page an emailed trip invitation opens (served by the SPA). */
const TRIP_INVITE_PATH = '/trip-invite';

/**
 * Email the invitee a link to the invitation page. Best effort: a missing or broken SMTP setup
 * must not fail the invitation, which also shows up in the invitee's own pending list.
 */
async function emailTripInvitation(
  inviterUserId: number,
  invitation: {
    email: string;
    token: string;
    permissionLevel: string;
    message: string | null;
    expiresAt: Date;
    trip: { title: string };
    invitedBy: { username: string; email: string };
  },
  skipForCooldown: boolean
): Promise<InvitationEmailResult> {
  if (skipForCooldown) return { emailSent: false, emailSkippedReason: 'cooldown' };
  try {
    const smtpOverride = (await userService.getEffectiveSmtpConfig(inviterUserId)) ?? undefined;
    if (!smtpOverride && !emailService.isConfigured()) {
      return { emailSent: false, emailSkippedReason: 'not_configured' };
    }
    const sent = await emailService.sendTripInvitation(
      {
        recipientEmail: invitation.email,
        inviterName: invitation.invitedBy.username,
        inviterEmail: invitation.invitedBy.email,
        tripTitle: invitation.trip.title,
        permissionLevel: invitation.permissionLevel,
        hasPersonalMessage: Boolean(invitation.message?.trim()),
        acceptUrl: `${config.frontendUrl}${TRIP_INVITE_PATH}?token=${encodeURIComponent(invitation.token)}`,
        expiresAt: invitation.expiresAt,
      },
      smtpOverride
    );
    return { emailSent: sent, emailSkippedReason: sent ? null : 'failed' };
  } catch (error) {
    logger.warn('Trip invitation email failed', {
      inviterUserId,
      error: error instanceof Error ? error.message : String(error),
    });
    return { emailSent: false, emailSkippedReason: 'failed' };
  }
}

/**
 * Get expiry date for invitations
 */
function getExpiryDate(days: number = INVITATION_EXPIRY_DAYS, fromMs: number = Date.now()): Date {
  // Plain milliseconds, not calendar days: the email cooldown reads "when was this sent" back
  // out of expiresAt (expiresAt minus the lifetime), which a daylight-saving shift would skew.
  return new Date(fromMs + days * INVITATION_LIFETIME_MS);
}

/**
 * Minimum time between two emails from the same inviter to the same address, across all of
 * their trips. Override with TRIP_INVITATION_EMAIL_COOLDOWN_MS (default 10 minutes).
 */
const EMAIL_COOLDOWN_MS = Number(process.env.TRIP_INVITATION_EMAIL_COOLDOWN_MS) || 10 * 60 * 1000;

/**
 * The expiry of the newest invitation this inviter emailed to this address within the cooldown,
 * or null when none. There is no "sent at"
 * column, but every send sets expiresAt to sent time plus the lifetime, so an invitation whose
 * expiresAt is later than (now - cooldown + lifetime) was emailed within the cooldown. Looks at
 * every trip and every status, and cancelled invitations are kept (see cancelInvitation), so
 * cancel and re-invite, or inviting the address to another trip, does not reset it.
 */
async function recentEmailExpiry(inviterUserId: number, email: string): Promise<Date | null> {
  const recent = await prisma.tripInvitation.findFirst({
    where: {
      invitedByUserId: inviterUserId,
      email: email.toLowerCase(),
      expiresAt: { gt: new Date(Date.now() - EMAIL_COOLDOWN_MS + INVITATION_EXPIRY_DAYS * INVITATION_LIFETIME_MS) },
    },
    orderBy: { expiresAt: 'desc' },
    select: { expiresAt: true },
  });
  return recent?.expiresAt ?? null;
}

/**
 * An invitation that was NOT emailed (no SMTP, or the send failed) must not start a cooldown, or
 * the next try would be told "we emailed a few minutes ago" about an email that never went out.
 * Moves its expiry back so it reads as sent longer ago than the cooldown (costing the link ten
 * minutes of its week). Returns the expiry to report.
 */
async function settleEmailMarker(
  invitation: { id: number; expiresAt: Date },
  result: InvitationEmailResult
): Promise<Date> {
  if (result.emailSent || result.emailSkippedReason === 'cooldown') return invitation.expiresAt;
  const expiresAt = getExpiryDate(INVITATION_EXPIRY_DAYS, Date.now() - EMAIL_COOLDOWN_MS - 1000);
  await prisma.tripInvitation.update({ where: { id: invitation.id }, data: { expiresAt } });
  return expiresAt;
}

export type InvitationEmailSkipReason = 'cooldown' | 'not_configured' | 'failed';

export interface InvitationEmailResult {
  emailSent: boolean;
  /** Why no email went out (null when it did), so the UI can explain it. */
  emailSkippedReason: InvitationEmailSkipReason | null;
}

export const collaborationService = {
  /**
   * Verify user has owner or admin access to a trip
   */
  async verifyTripOwnerOrAdmin(userId: number, tripId: number): Promise<boolean> {
    const trip = await prisma.trip.findFirst({
      where: {
        id: tripId,
        OR: [
          { userId }, // Owner
          {
            collaborators: {
              some: {
                userId,
                permissionLevel: PermissionLevel.ADMIN,
              },
            },
          },
        ],
      },
    });

    return !!trip;
  },

  /**
   * Get user's permission level for a trip
   */
  async getUserPermissionLevel(
    userId: number,
    tripId: number
  ): Promise<{ isOwner: boolean; permissionLevel: PermissionLevelType | null }> {
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        collaborators: {
          where: { userId },
        },
      },
    });

    if (!trip) {
      return { isOwner: false, permissionLevel: null };
    }

    if (trip.userId === userId) {
      return { isOwner: true, permissionLevel: PermissionLevel.ADMIN };
    }

    if (trip.collaborators.length > 0) {
      const collaborator = trip.collaborators[0];
      return {
        isOwner: false,
        permissionLevel: collaborator.permissionLevel as PermissionLevelType,
      };
    }

    return { isOwner: false, permissionLevel: null };
  },

  /**
   * Send an invitation to collaborate on a trip
   */
  async sendInvitation(userId: number, tripId: number, data: SendInvitationInput) {
    // Verify user can manage collaborators (owner or admin)
    const hasAccess = await this.verifyTripOwnerOrAdmin(userId, tripId);
    if (!hasAccess) {
      throw new AppError("You don't have permission to invite collaborators.", 403);
    }

    // Get trip details for response
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
      include: { user: { select: { id: true, username: true, email: true } } },
    });

    if (!trip) {
      throw new AppError("We couldn't find that trip.", 404);
    }

    // Prevent non-owners from inviting at admin permission level
    if (data.permissionLevel === PermissionLevel.ADMIN && trip.userId !== userId) {
      throw new AppError('Only the trip owner can invite collaborators with admin permissions', 403);
    }

    // Check if invited email is the trip owner
    if (trip.user.email.toLowerCase() === data.email.toLowerCase()) {
      throw new AppError("You can't invite the trip owner.", 400);
    }

    // Check if user is already a collaborator
    const existingUser = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
    });

    if (existingUser) {
      const existingCollaborator = await prisma.tripCollaborator.findUnique({
        where: {
          tripId_userId: {
            tripId,
            userId: existingUser.id,
          },
        },
      });

      if (existingCollaborator) {
        throw new AppError('User is already a collaborator on this trip', 400);
      }
    }

    // Check for existing pending invitation
    const existingInvitation = await prisma.tripInvitation.findFirst({
      where: {
        tripId,
        email: data.email.toLowerCase(),
        status: InvitationStatus.PENDING,
      },
    });

    // Decided before this call changes any expiresAt, which is what records "last emailed".
    const recentExpiry = await recentEmailExpiry(userId, data.email);
    const inCooldown = recentExpiry !== null;

    if (existingInvitation) {
      // Update existing invitation with new token and expiry
      const invitation = await prisma.tripInvitation.update({
        where: { id: existingInvitation.id },
        data: {
          permissionLevel: data.permissionLevel,
          message: data.message || null,
          // In the cooldown no new email goes out, so keep the emailed link (and the expiry,
          // which records when it was sent) as they are.
          ...(inCooldown ? {} : { token: generateInvitationToken(), expiresAt: getExpiryDate() }),
        },
        include: {
          trip: {
            select: {
              id: true,
              title: true,
              description: true,
              startDate: true,
              endDate: true,
            },
          },
          invitedBy: {
            select: { id: true, username: true, email: true },
          },
        },
      });

      const emailResult = await emailTripInvitation(userId, invitation, inCooldown);
      const expiresAt = await settleEmailMarker(invitation, emailResult);
      return { ...invitation, expiresAt, ...emailResult };
    }

    // Create new invitation
    const invitation = await prisma.tripInvitation.create({
      data: {
        tripId,
        invitedByUserId: userId,
        email: data.email.toLowerCase(),
        permissionLevel: data.permissionLevel,
        token: generateInvitationToken(),
        message: data.message || null,
        // In the cooldown this attempt sends nothing, so it must not push the last-emailed time on.
        expiresAt: recentExpiry ?? getExpiryDate(),
      },
      include: {
        trip: {
          select: {
            id: true,
            title: true,
            description: true,
            startDate: true,
            endDate: true,
          },
        },
        invitedBy: {
          select: { id: true, username: true, email: true },
        },
      },
    });

    const emailResult = await emailTripInvitation(userId, invitation, inCooldown);
    const expiresAt = await settleEmailMarker(invitation, emailResult);
    return { ...invitation, expiresAt, ...emailResult };
  },

  /**
   * Get all pending invitations for a user by email
   */
  async getPendingInvitationsForUser(userId: number) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new AppError("We couldn't find that user.", 404);
    }

    // Mark expired invitations
    await prisma.tripInvitation.updateMany({
      where: {
        email: user.email.toLowerCase(),
        status: InvitationStatus.PENDING,
        expiresAt: { lt: new Date() },
      },
      data: { status: InvitationStatus.EXPIRED },
    });

    const invitations = await prisma.tripInvitation.findMany({
      where: {
        email: user.email.toLowerCase(),
        status: InvitationStatus.PENDING,
      },
      include: {
        trip: {
          select: {
            id: true,
            title: true,
            description: true,
            startDate: true,
            endDate: true,
            // Either an uploaded cover image or a photo from the trip's gallery
            coverImagePath: true,
            coverImageThumbnailPath: true,
            coverColor: true,
            coverPhoto: {
              select: {
                id: true,
                localPath: true,
                thumbnailPath: true,
              },
            },
          },
        },
        invitedBy: {
          select: { id: true, username: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return invitations;
  },

  /**
   * Public preview of an invitation for the page an emailed link opens. Anyone holding the
   * token can read this, so it carries only what that page needs: the trip title, who invited
   * you, the invited address (the sign-in and sign-up forms need it) and whether it already has
   * an account. The token itself, the trip description and the inviter's email stay out.
   */
  async getInvitationByToken(token: string) {
    const invitation = await prisma.tripInvitation.findUnique({
      where: { token },
      select: {
        id: true,
        email: true,
        status: true,
        permissionLevel: true,
        message: true,
        expiresAt: true,
        trip: { select: { title: true } },
        invitedBy: { select: { username: true } },
      },
    });

    if (!invitation) {
      throw new AppError("We couldn't find that invitation.", 404);
    }

    // Check if expired
    if (invitation.expiresAt < new Date()) {
      if (invitation.status === InvitationStatus.PENDING) {
        await prisma.tripInvitation.update({
          where: { id: invitation.id },
          data: { status: InvitationStatus.EXPIRED },
        });
      }
      throw new AppError('This invitation has expired. Ask the person who invited you to send a new one.', 400);
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: invitation.email.toLowerCase() },
      select: { id: true },
    });

    return {
      email: invitation.email,
      status: invitation.status,
      permissionLevel: invitation.permissionLevel,
      expiresAt: invitation.expiresAt,
      trip: { title: invitation.trip.title },
      invitedBy: { username: invitation.invitedBy.username },
      // Shown as plain text on the invitation page (capped), never put in the email.
      message: invitation.message ? invitation.message.slice(0, PREVIEW_MESSAGE_MAX) : null,
      hasAccount: existingUser !== null,
    };
  },

  /**
   * Accept an invitation through its emailed token. The token only works for the invited
   * address: whoever is signed in must own that email. Idempotent for someone who already joined,
   * so opening the link twice still lands on the trip.
   */
  async acceptInvitationByToken(userId: number, token: string) {
    const [user, invitation] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true } }),
      prisma.tripInvitation.findUnique({
        where: { token },
        select: { id: true, tripId: true, email: true, status: true },
      }),
    ]);

    if (!user) {
      throw new AppError("We couldn't find that user.", 404);
    }
    if (!invitation) {
      throw new AppError("We couldn't find that invitation.", 404);
    }
    if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new AppError(
        'This invitation was sent to a different email address. Sign in with that account to accept it.',
        403
      );
    }

    const existingCollaborator = await prisma.tripCollaborator.findUnique({
      where: { tripId_userId: { tripId: invitation.tripId, userId } },
    });
    if (existingCollaborator) {
      if (invitation.status === InvitationStatus.PENDING) {
        await prisma.tripInvitation.update({
          where: { id: invitation.id },
          data: { status: InvitationStatus.ACCEPTED, respondedAt: new Date() },
        });
      }
      return existingCollaborator;
    }

    return this.acceptInvitation(userId, invitation.id);
  },

  /**
   * Accept an invitation
   */
  async acceptInvitation(userId: number, invitationId: number) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new AppError("We couldn't find that user.", 404);
    }

    const invitation = await prisma.tripInvitation.findFirst({
      where: {
        id: invitationId,
        email: user.email.toLowerCase(),
        status: InvitationStatus.PENDING,
      },
      include: {
        trip: true,
      },
    });

    if (!invitation) {
      throw new AppError('This invitation was already answered or has been cancelled.', 404);
    }

    // Check if expired
    if (invitation.expiresAt < new Date()) {
      await prisma.tripInvitation.update({
        where: { id: invitation.id },
        data: { status: InvitationStatus.EXPIRED },
      });
      throw new AppError('This invitation has expired. Ask the person who invited you to send a new one.', 400);
    }

    // Check if already a collaborator
    const existingCollaborator = await prisma.tripCollaborator.findUnique({
      where: {
        tripId_userId: {
          tripId: invitation.tripId,
          userId,
        },
      },
    });

    if (existingCollaborator) {
      // Update invitation status and return existing
      await prisma.tripInvitation.update({
        where: { id: invitation.id },
        data: {
          status: InvitationStatus.ACCEPTED,
          respondedAt: new Date(),
        },
      });
      throw new AppError('You are already a collaborator on this trip', 400);
    }

    // Create collaborator and update invitation in a transaction
    const result = await prisma.$transaction(async (tx) => {
      const collaborator = await tx.tripCollaborator.create({
        data: {
          tripId: invitation.tripId,
          userId,
          permissionLevel: invitation.permissionLevel,
        },
        include: {
          user: {
            select: { id: true, username: true, email: true, avatarUrl: true },
          },
          trip: {
            select: {
              id: true,
              title: true,
              description: true,
              startDate: true,
              endDate: true,
            },
          },
        },
      });

      await tx.tripInvitation.update({
        where: { id: invitation.id },
        data: {
          status: InvitationStatus.ACCEPTED,
          respondedAt: new Date(),
        },
      });

      return collaborator;
    });

    return result;
  },

  /**
   * Decline an invitation
   */
  async declineInvitation(userId: number, invitationId: number) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new AppError("We couldn't find that user.", 404);
    }

    const invitation = await prisma.tripInvitation.findFirst({
      where: {
        id: invitationId,
        email: user.email.toLowerCase(),
        status: InvitationStatus.PENDING,
      },
    });

    if (!invitation) {
      throw new AppError('This invitation was already answered or has been cancelled.', 404);
    }

    await prisma.tripInvitation.update({
      where: { id: invitation.id },
      data: {
        status: InvitationStatus.DECLINED,
        respondedAt: new Date(),
      },
    });

    return { message: 'Invitation declined' };
  },

  /**
   * Get all collaborators for a trip
   */
  async getCollaborators(userId: number, tripId: number) {
    // Verify user has access to this trip
    const { permissionLevel } = await this.getUserPermissionLevel(userId, tripId);
    if (!permissionLevel) {
      throw new AppError("We couldn't find that trip, or you don't have access to it.", 404);
    }

    const collaborators = await prisma.tripCollaborator.findMany({
      where: { tripId },
      include: {
        user: {
          select: { id: true, username: true, email: true, avatarUrl: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // Also get the trip owner
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        user: {
          select: { id: true, username: true, email: true, avatarUrl: true },
        },
      },
    });

    return {
      owner: trip?.user,
      collaborators,
    };
  },

  /**
   * Get pending invitations for a trip (for trip owners/admins)
   */
  async getTripInvitations(userId: number, tripId: number) {
    // Verify user can manage collaborators
    const hasAccess = await this.verifyTripOwnerOrAdmin(userId, tripId);
    if (!hasAccess) {
      throw new AppError("You don't have permission to view invitations.", 403);
    }

    // Mark expired invitations
    await prisma.tripInvitation.updateMany({
      where: {
        tripId,
        status: InvitationStatus.PENDING,
        expiresAt: { lt: new Date() },
      },
      data: { status: InvitationStatus.EXPIRED },
    });

    const invitations = await prisma.tripInvitation.findMany({
      where: {
        tripId,
        status: InvitationStatus.PENDING,
      },
      include: {
        invitedBy: {
          select: { id: true, username: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return invitations;
  },

  /**
   * Update a collaborator's permission level
   */
  async updateCollaborator(
    userId: number,
    tripId: number,
    collaboratorUserId: number,
    data: UpdateCollaboratorInput
  ) {
    // Verify user can manage collaborators
    const hasAccess = await this.verifyTripOwnerOrAdmin(userId, tripId);
    if (!hasAccess) {
      throw new AppError("You don't have permission to manage collaborators.", 403);
    }

    // Check if target is the trip owner
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (trip?.userId === collaboratorUserId) {
      throw new AppError("You can't change the trip owner's permissions.", 400);
    }

    // Find the collaborator
    const collaborator = await prisma.tripCollaborator.findUnique({
      where: {
        tripId_userId: {
          tripId,
          userId: collaboratorUserId,
        },
      },
    });

    if (!collaborator) {
      throw new AppError("We couldn't find that collaborator.", 404);
    }

    // Prevent non-owners from setting admin permissions
    if (data.permissionLevel === PermissionLevel.ADMIN && trip?.userId !== userId) {
      throw new AppError('Only the trip owner can grant admin permissions', 403);
    }

    const updated = await prisma.tripCollaborator.update({
      where: { id: collaborator.id },
      data: { permissionLevel: data.permissionLevel },
      include: {
        user: {
          select: { id: true, username: true, email: true, avatarUrl: true },
        },
      },
    });

    return updated;
  },

  /**
   * Remove a collaborator from a trip
   */
  async removeCollaborator(userId: number, tripId: number, collaboratorUserId: number) {
    // Allow self-removal (leaving a trip)
    const isSelfRemoval = userId === collaboratorUserId;

    if (!isSelfRemoval) {
      // Verify user can manage collaborators
      const hasAccess = await this.verifyTripOwnerOrAdmin(userId, tripId);
      if (!hasAccess) {
        throw new AppError("You don't have permission to remove collaborators.", 403);
      }
    }

    // Check if target is the trip owner
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (trip?.userId === collaboratorUserId) {
      throw new AppError("You can't remove the trip owner.", 400);
    }

    // Find the collaborator
    const collaborator = await prisma.tripCollaborator.findUnique({
      where: {
        tripId_userId: {
          tripId,
          userId: collaboratorUserId,
        },
      },
    });

    if (!collaborator) {
      throw new AppError("We couldn't find that collaborator.", 404);
    }

    await prisma.tripCollaborator.delete({
      where: { id: collaborator.id },
    });

    return { message: 'Collaborator removed successfully' };
  },

  /**
   * Cancel a pending invitation
   */
  async cancelInvitation(userId: number, tripId: number, invitationId: number) {
    // Verify user can manage collaborators
    const hasAccess = await this.verifyTripOwnerOrAdmin(userId, tripId);
    if (!hasAccess) {
      throw new AppError("You don't have permission to cancel invitations.", 403);
    }

    const invitation = await prisma.tripInvitation.findFirst({
      where: {
        id: invitationId,
        tripId,
        status: InvitationStatus.PENDING,
      },
    });

    if (!invitation) {
      throw new AppError("We couldn't find that invitation.", 404);
    }

    // Kept, not deleted: the row is the record of when this address was last emailed, which the
    // resend cooldown reads. Marked expired so the link stops working and it leaves every list.
    await prisma.tripInvitation.update({
      where: { id: invitation.id },
      data: { status: InvitationStatus.EXPIRED, respondedAt: new Date() },
    });

    return { message: 'Invitation cancelled' };
  },

  /**
   * Resend an invitation (generate new token and extend expiry)
   */
  async resendInvitation(userId: number, tripId: number, invitationId: number) {
    // Verify user can manage collaborators
    const hasAccess = await this.verifyTripOwnerOrAdmin(userId, tripId);
    if (!hasAccess) {
      throw new AppError("You don't have permission to resend invitations.", 403);
    }

    const invitation = await prisma.tripInvitation.findFirst({
      where: {
        id: invitationId,
        tripId,
        status: { in: [InvitationStatus.PENDING, InvitationStatus.EXPIRED] },
      },
    });

    if (!invitation) {
      throw new AppError("We couldn't find that invitation.", 404);
    }

    const recentExpiry = await recentEmailExpiry(userId, invitation.email);
    const inCooldown = recentExpiry !== null;

    const updated = await prisma.tripInvitation.update({
      where: { id: invitation.id },
      data: {
        // In the cooldown nothing is emailed, so the link already sent must keep working: keep
        // the token and the expiry (which doubles as the "last emailed" time).
        ...(inCooldown
          ? { status: InvitationStatus.PENDING }
          : { token: generateInvitationToken(), status: InvitationStatus.PENDING, expiresAt: getExpiryDate() }),
      },
      include: {
        trip: {
          select: {
            id: true,
            title: true,
            description: true,
            startDate: true,
            endDate: true,
          },
        },
        invitedBy: {
          select: { id: true, username: true, email: true },
        },
      },
    });

    const emailResult = await emailTripInvitation(userId, updated, inCooldown);
    const expiresAt = await settleEmailMarker(updated, emailResult);
    return { ...updated, expiresAt, ...emailResult };
  },

  /**
   * Get shared trips (trips where user is a collaborator, not owner)
   */
  async getSharedTrips(userId: number) {
    const collaborations = await prisma.tripCollaborator.findMany({
      where: { userId },
      include: {
        trip: {
          include: {
            user: {
              select: { id: true, username: true, email: true, avatarUrl: true },
            },
            coverPhoto: {
              select: {
                id: true,
                localPath: true,
                thumbnailPath: true,
              },
            },
            tagAssignments: {
              include: {
                tag: true,
              },
            },
          },
        },
      },
      orderBy: {
        trip: {
          startDate: 'desc',
        },
      },
    });

    return collaborations.map((c: (typeof collaborations)[number]) => ({
      ...c.trip,
      permissionLevel: c.permissionLevel,
      collaboratorSince: c.createdAt,
    }));
  },
};
