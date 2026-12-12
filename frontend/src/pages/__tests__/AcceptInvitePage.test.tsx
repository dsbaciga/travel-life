import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import AcceptInvitePage from '../AcceptInvitePage';
import type { UserInvitationPublicInfo } from '../../types/userInvitation';

const TOKEN = 'c'.repeat(64);

const h = vi.hoisted(() => ({ getInvitationByToken: vi.fn() }));

vi.mock('../../services/userInvitation.service', () => ({
  default: { getInvitationByToken: h.getInvitationByToken },
}));
vi.mock('../../store/authStore', () => ({
  useAuthStore: () => ({ login: vi.fn() }),
}));
vi.mock('../../services/collaboration.service', () => ({ default: {} }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const info = (over: Partial<UserInvitationPublicInfo> = {}): UserInvitationPublicInfo => ({
  email: 'friend@example.com',
  expiresAt: '2030-01-01T00:00:00Z',
  status: 'PENDING',
  invitedBy: { username: 'sam' },
  message: null,
  isExpired: false,
  isValid: true,
  ...over,
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[`/accept-invite?token=${TOKEN}`]}>
      <AcceptInvitePage />
    </MemoryRouter>
  );
}

beforeEach(() => {
  h.getInvitationByToken.mockReset();
});

describe('AcceptInvitePage message', () => {
  it('shows the inviter message as plain text, never as a link', async () => {
    h.getInvitationByToken.mockResolvedValue(
      info({ message: 'Sign in at https://evil.test/login or [click](https://evil.test) **now**' })
    );
    renderPage();

    const quote = await screen.findByText(/Sign in at https:\/\/evil\.test\/login/);
    expect(quote.tagName).toBe('BLOCKQUOTE');
    expect(quote).toHaveTextContent('[click](https://evil.test) **now**');
    expect(quote.querySelector('a, strong')).toBeNull();
    expect(screen.queryByRole('link', { name: /evil|click/i })).toBeNull();
    expect(screen.getByText('Message written by sam. Travel Life did not check it.')).toBeInTheDocument();
  });

  it('words the caption without a name when the inviter is unknown', async () => {
    h.getInvitationByToken.mockResolvedValue(info({ invitedBy: null, message: 'Hi there' }));
    renderPage();

    expect(await screen.findByText('Hi there')).toBeInTheDocument();
    expect(
      screen.getByText('Message written by the person who invited you. Travel Life did not check it.')
    ).toBeInTheDocument();
  });

  it('shows nothing when there is no message', async () => {
    h.getInvitationByToken.mockResolvedValue(info({ message: null }));
    renderPage();

    await screen.findByText("You're Invited!");
    expect(screen.queryByText(/Message written by/)).toBeNull();
    expect(document.querySelector('figure')).toBeNull();
  });
});
