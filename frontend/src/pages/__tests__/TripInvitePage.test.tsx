import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import TripInvitePage from '../TripInvitePage';
import type { TripInvitationPreview } from '../../types/collaboration';

const TOKEN = 'e'.repeat(64);

const h = vi.hoisted(() => ({
  user: null as { email: string } | null,
  getInvitationByToken: vi.fn(),
  acceptInvitationByToken: vi.fn(),
  logout: vi.fn(),
  getOidcConfig: vi.fn(),
}));

vi.mock('../../store/authStore', () => ({
  useUser: () => h.user,
  useLogout: () => h.logout,
  useIsAuthInitialized: () => true,
}));
vi.mock('../../services/collaboration.service', () => ({
  default: {
    getInvitationByToken: h.getInvitationByToken,
    acceptInvitationByToken: h.acceptInvitationByToken,
  },
}));
vi.mock('../../services/auth.service', () => ({ default: { getOidcConfig: h.getOidcConfig } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const preview = (over: Partial<TripInvitationPreview> = {}): TripInvitationPreview => ({
  email: 'friend@example.com',
  status: 'pending',
  permissionLevel: 'edit',
  expiresAt: '2030-01-01T00:00:00Z',
  trip: { title: 'Lisbon' },
  invitedBy: { username: 'sam' },
  message: null,
  hasAccount: true,
  ...over,
});

function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}

function renderPage(url = `/trip-invite?token=${TOKEN}`) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/trip-invite" element={<TripInvitePage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  h.user = null;
  Object.values(h).forEach((v) => typeof v === 'function' && 'mockReset' in v && v.mockReset());
  h.getInvitationByToken.mockResolvedValue(preview());
  h.logout.mockResolvedValue(undefined);
  h.getOidcConfig.mockResolvedValue({ enabled: false, buttonText: '', passwordLoginDisabled: false, registrationDisabled: false });
});

describe('TripInvitePage', () => {
  it('sends a signed-out person with an account to sign in, then back here', async () => {
    renderPage();
    const link = await screen.findByRole('link', { name: 'Sign in' });
    expect(link).toHaveAttribute(
      'href',
      `/login?redirect=${encodeURIComponent(`/trip-invite?token=${TOKEN}`)}`
    );
  });

  it('offers account creation, with the same way back, when the email has no account', async () => {
    h.getInvitationByToken.mockResolvedValue(preview({ hasAccount: false }));
    renderPage();
    const link = await screen.findByRole('link', { name: 'Create account' });
    expect(link.getAttribute('href')).toBe(
      `/register?redirect=${encodeURIComponent(`/trip-invite?token=${TOKEN}`)}`
    );
  });

  it('says to ask for an account invitation when sign-up is closed and SSO does not create accounts', async () => {
    h.getInvitationByToken.mockResolvedValue(preview({ hasAccount: false }));
    h.getOidcConfig.mockResolvedValue({ enabled: true, buttonText: 'SSO', passwordLoginDisabled: true, registrationDisabled: true, autoProvision: false });
    renderPage();
    expect(await screen.findByText(/Ask sam for an account invitation/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Create account' })).toBeNull();
  });

  it('offers single sign-on, coming back here, when it creates the account', async () => {
    h.getInvitationByToken.mockResolvedValue(preview({ hasAccount: false }));
    h.getOidcConfig.mockResolvedValue({ enabled: true, buttonText: 'SSO', passwordLoginDisabled: true, registrationDisabled: true, autoProvision: true });
    renderPage();
    const link = await screen.findByRole('link', { name: 'Sign in with single sign-on' });
    expect(link.getAttribute('href')).toContain(encodeURIComponent(`/trip-invite?token=${TOKEN}`));
    expect(screen.queryByRole('link', { name: 'Create account' })).toBeNull();
  });

  it('joins the trip and opens it for the invited account', async () => {
    h.user = { email: 'Friend@Example.com' };
    h.acceptInvitationByToken.mockResolvedValue({ tripId: 42 });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Join trip' }));
    await waitFor(() => expect(h.acceptInvitationByToken).toHaveBeenCalledWith(TOKEN));
    expect(await screen.findByTestId('where')).toHaveTextContent('/trips/42');
  });

  it('explains a mismatch instead of offering to join, and lets the person switch account', async () => {
    h.user = { email: 'someone-else@example.com' };
    renderPage();
    expect(await screen.findByText(/sent to friend@example.com/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join trip' })).toBeNull();
    expect(h.acceptInvitationByToken).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in as friend@example.com' }));
    await waitFor(() => expect(h.logout).toHaveBeenCalled());
    expect(await screen.findByTestId('where')).toHaveTextContent(
      `/login?redirect=${encodeURIComponent(`/trip-invite?token=${TOKEN}`)}`
    );
  });

  it('shows the inviter message as plain text, labelled, with no markup or links', async () => {
    h.getInvitationByToken.mockResolvedValue(
      preview({ message: 'See <b>this</b> [click](https://evil.test) www.evil.test' })
    );
    renderPage();
    const quote = await screen.findByText(/See <b>this<\/b>/);
    expect(quote.tagName).toBe('BLOCKQUOTE');
    expect(quote.querySelector('a, b')).toBeNull();
    expect(screen.getByText(/Message written by sam/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /click|evil/ })).toBeNull();
  });

  it('refuses a malformed token without calling the server', async () => {
    renderPage('/trip-invite?token=../../evil');
    expect(await screen.findByText(/incomplete/)).toBeInTheDocument();
    expect(h.getInvitationByToken).not.toHaveBeenCalled();
  });

  it('shows the server message for an unknown or expired token', async () => {
    h.getInvitationByToken.mockRejectedValue({ response: { data: { message: 'This invitation has expired.' } } });
    renderPage();
    expect(await screen.findByText('This invitation has expired.')).toBeInTheDocument();
  });
});
