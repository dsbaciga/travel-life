import { describe, it, expect, vi } from 'vitest';
import { invitationSentMessage, isInviteToken, pathAfterInviteSignup, redirectQuery, tripInvitePath } from '../inviteRedirect';

const TOKEN = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);

describe('isInviteToken', () => {
  it('accepts 64 lowercase hex characters only', () => {
    expect(isInviteToken(TOKEN)).toBe(true);
    expect(isInviteToken('abc')).toBe(false);
    expect(isInviteToken('A'.repeat(64))).toBe(false);
    expect(isInviteToken(null)).toBe(false);
  });
});

describe('redirectQuery', () => {
  it('keeps an internal path, encoded', () => {
    expect(redirectQuery(tripInvitePath(TOKEN))).toBe(
      `?redirect=${encodeURIComponent(`/trip-invite?token=${TOKEN}`)}`
    );
  });

  it('drops external, protocol-relative and auth-page targets', () => {
    expect(redirectQuery('https://evil.example/x')).toBe('');
    expect(redirectQuery('//evil.example')).toBe('');
    expect(redirectQuery('/\\evil.example')).toBe('');
    expect(redirectQuery('/login')).toBe('');
    expect(redirectQuery(null)).toBe('');
  });
});

describe('pathAfterInviteSignup', () => {
  it('prefers an explicit internal redirect and skips the lookup', async () => {
    const fetchPending = vi.fn();
    await expect(pathAfterInviteSignup('/trips/5', fetchPending)).resolves.toBe('/trips/5');
    expect(fetchPending).not.toHaveBeenCalled();
  });

  it('ignores an external redirect', async () => {
    const fetchPending = vi.fn().mockResolvedValue([]);
    await expect(pathAfterInviteSignup('https://evil.example', fetchPending)).resolves.toBe('/dashboard');
  });

  it('sends someone with one waiting trip invitation to it', async () => {
    const fetchPending = vi.fn().mockResolvedValue([{ token: TOKEN, createdAt: '2026-12-01T00:00:00Z' }]);
    await expect(pathAfterInviteSignup(null, fetchPending)).resolves.toBe(`/trip-invite?token=${TOKEN}`);
  });

  it('goes to the dashboard, which lists them all, when several are waiting', async () => {
    const fetchPending = vi.fn().mockResolvedValue([
      { token: TOKEN, createdAt: '2026-12-01T00:00:00Z' },
      { token: OTHER, createdAt: '2026-12-02T00:00:00Z' },
    ]);
    await expect(pathAfterInviteSignup(null, fetchPending)).resolves.toBe('/dashboard');
  });

  it('never trusts a malformed token from the list, and survives a failing lookup', async () => {
    await expect(
      pathAfterInviteSignup(null, vi.fn().mockResolvedValue([{ token: '../../x', createdAt: '2026-12-01T00:00:00Z' }]))
    ).resolves.toBe('/dashboard');
    await expect(pathAfterInviteSignup(null, vi.fn().mockRejectedValue(new Error('down')))).resolves.toBe(
      '/dashboard'
    );
  });
});

describe('invitationSentMessage', () => {
  it('confirms an email that went out', () => {
    expect(invitationSentMessage('a@x.test', { emailSent: true })).toBe('Invitation emailed to a@x.test.');
  });

  it.each([
    ['cooldown', /a few minutes ago/],
    ['not_configured', /can't send email/],
    ['failed', /couldn't be sent/],
  ] as const)('explains %s and points to the Home page', (reason, pattern) => {
    const text = invitationSentMessage('a@x.test', { emailSent: false, emailSkippedReason: reason });
    expect(text).toMatch(pattern);
    expect(text).toContain('Home page');
  });
});
