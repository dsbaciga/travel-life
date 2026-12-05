import { useState, useEffect, useId } from 'react';
import { isAxiosError } from 'axios';
import userInvitationService from '../services/userInvitation.service';
import type { UserInvitation } from '../types/userInvitation';
import toast from 'react-hot-toast';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import PendingInvitations from './PendingInvitations';
import Icon from './ui/Icon';
import Notice from './ui/Notice';
import SettingsPanel from './settings/SettingsPanel';
import LoadingSpinner from './LoadingSpinner';
import EmptyState from './EmptyState';

export default function InviteUsersSection() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [invitations, setInvitations] = useState<UserInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [emailConfigured, setEmailConfigured] = useState(true);
  const [resendingId, setResendingId] = useState<number | null>(null);

  const emailInputId = useId();
  const messageInputId = useId();

  useEffect(() => {
    loadInvitations();
    checkEmailStatus();
  }, []);

  const loadInvitations = async () => {
    try {
      const data = await userInvitationService.getSentInvitations();
      setInvitations(data);
    } catch (error) {
      console.error('Failed to load invitations:', error);
    } finally {
      setLoading(false);
    }
  };

  const checkEmailStatus = async () => {
    try {
      const status = await userInvitationService.getEmailStatus();
      setEmailConfigured(status.emailConfigured);
    } catch (error) {
      console.error('Failed to check email status:', error);
    }
  };

  const handleSendInvitation = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email.trim()) {
      toast.error('Enter an email address');
      return;
    }

    setSending(true);
    try {
      const invitation = await userInvitationService.sendInvitation({
        email: email.trim(),
        message: message.trim() || undefined,
      });

      setEmail('');
      setMessage('');
      await loadInvitations();

      if (invitation.emailSent) {
        toast.success('Invitation sent');
      } else {
        toast.success('Invitation created. The email is sent once SMTP is configured.');
      }
    } catch (error: unknown) {
      if (isAxiosError(error)) {
        toast.error(error.response?.data?.message || "Couldn't send invitation. Try again.");
      } else {
        toast.error("Couldn't send invitation. Try again.");
      }
    } finally {
      setSending(false);
    }
  };

  const handleCancelInvitation = async (invitationId: number) => {
    const confirmed = await confirm({
      title: 'Cancel invitation',
      message: 'The invitation link stops working.',
      confirmLabel: 'Cancel invitation',
      variant: 'danger',
    });

    if (!confirmed) return;

    try {
      await userInvitationService.cancelInvitation(invitationId);
      toast.success('Invitation cancelled');
      await loadInvitations();
    } catch (error: unknown) {
      if (isAxiosError(error)) {
        toast.error(error.response?.data?.message || "Couldn't cancel invitation. Try again.");
      } else {
        toast.error("Couldn't cancel invitation. Try again.");
      }
    }
  };

  const handleResendInvitation = async (invitationId: number) => {
    setResendingId(invitationId);
    try {
      const invitation = await userInvitationService.resendInvitation(invitationId);
      await loadInvitations();

      if (invitation.emailSent) {
        toast.success('Invitation resent');
      } else {
        toast.success('Invitation updated. The email is sent once SMTP is configured.');
      }
    } catch (error: unknown) {
      if (isAxiosError(error)) {
        toast.error(error.response?.data?.message || "Couldn't resend invitation. Try again.");
      } else {
        toast.error("Couldn't resend invitation. Try again.");
      }
    } finally {
      setResendingId(null);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const getStatusBadge = (status: string) => {
    const badges: Record<string, { classes: string; label: string }> = {
      PENDING: {
        classes: 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200',
        label: 'Pending',
      },
      ACCEPTED: {
        classes: 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-200',
        label: 'Accepted',
      },
      DECLINED: {
        classes: 'bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-200',
        label: 'Declined',
      },
      EXPIRED: {
        classes: 'bg-gray-100 text-slate dark:bg-dusk-700 dark:text-dusk-300',
        label: 'Expired',
      },
    };

    const badge = badges[status] || badges.PENDING;
    return (
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.classes}`}>
        {badge.label}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Received Trip Collaboration Invitations */}
      <PendingInvitations onUpdate={loadInvitations} />

      {/* Email Configuration Warning */}
      {!emailConfigured && (
        <Notice tone="warning" title="Email not configured">
          <p>
            SMTP is not configured on the server. Invitations will be created but emails won't be sent.
            Contact your administrator to configure email settings.
          </p>
        </Notice>
      )}

      {/* Send Invitation Form */}
      <SettingsPanel
        title="Invite someone to Travel Life"
        description="Send an invitation to someone you'd like to join Travel Life. They'll receive an email with a link to create their account."
      >
        <form onSubmit={handleSendInvitation} className="space-y-4">
          <div>
            <label htmlFor={emailInputId} className="label">
              Email address
            </label>
            <input
              type="email"
              id={emailInputId}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="friend@example.com"
              className="input w-full max-w-md"
              required
            />
          </div>

          <div>
            <label htmlFor={messageInputId} className="label">
              Personal message (optional)
            </label>
            <textarea
              id={messageInputId}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Add a personal message to include in the invitation email…"
              className="input w-full max-w-md h-24 resize-none"
              maxLength={1000}
            />
            <p className="mt-1 text-xs tabular-nums text-slate dark:text-dusk-400">
              {message.length}/1000 characters
            </p>
          </div>

          <button type="submit" className="btn btn-primary btn-sm" disabled={sending}>
            {sending ? (
              <>
                <Icon name="spinner" size={16} className="animate-spin" />
                Sending…
              </>
            ) : (
              <>
                <Icon name="mail" size={16} />
                Send invitation
              </>
            )}
          </button>
        </form>
      </SettingsPanel>

      {/* Sent Invitations List */}
      <SettingsPanel title="Sent invitations">
        {/* Accessibility: aria-live region for status updates */}
        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {loading ? 'Loading invitations…' : `${invitations.length} invitation${invitations.length !== 1 ? 's' : ''} loaded`}
        </div>

        {loading ? (
          <LoadingSpinner label="Loading invitations…" className="py-6" />
        ) : invitations.length === 0 ? (
          <EmptyState.Compact
            icon="mail"
            message="No invitations sent yet. Invite someone above to get started."
          />
        ) : (
          <ul
            role="list"
            aria-label="Sent invitations"
            className="divide-y divide-gray-200 dark:divide-dusk-700"
          >
            {invitations.map((invitation) => (
              <li key={invitation.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-display text-base font-semibold text-charcoal dark:text-white">
                        {invitation.email}
                      </span>
                      {getStatusBadge(invitation.status)}
                    </div>
                    <div className="mt-1 text-xs tabular-nums text-slate dark:text-dusk-400">
                      Sent {formatDate(invitation.createdAt)}
                      {invitation.status === 'PENDING' && (
                        <span className="ml-2">
                          · Expires {formatDate(invitation.expiresAt)}
                        </span>
                      )}
                      {invitation.status === 'ACCEPTED' && invitation.acceptedUser && (
                        <span className="ml-2">
                          · Joined as <span className="font-medium">{invitation.acceptedUser.username}</span>
                        </span>
                      )}
                    </div>
                    {invitation.message && (
                      <p className="mt-2 text-sm italic text-charcoal dark:text-warm-gray">
                        "{invitation.message}"
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  {(invitation.status === 'PENDING' || invitation.status === 'EXPIRED') && (
                    <div className="flex flex-shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleResendInvitation(invitation.id)}
                        disabled={resendingId === invitation.id}
                        className="btn-link-sm"
                      >
                        {resendingId === invitation.id ? 'Resending…' : 'Resend'}
                      </button>
                      {invitation.status === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => handleCancelInvitation(invitation.id)}
                          className="btn-link-danger-sm"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SettingsPanel>

      <ConfirmDialogComponent />
    </div>
  );
}
