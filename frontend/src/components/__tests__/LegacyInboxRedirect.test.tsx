import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router';
import LegacyInboxRedirect from '../LegacyInboxRedirect';

const auth = vi.hoisted(() => ({ authenticated: false }));
vi.mock('../../store/authStore', () => ({
  useIsAuthenticated: () => auth.authenticated,
  useIsAuthInitialized: () => true,
  useIsAuthLoading: () => false,
}));

import ProtectedRoute from '../ProtectedRoute';

function Where() {
  const { pathname, search, hash } = useLocation();
  return <p data-testid="where">{`${pathname}${search}${hash}`}</p>;
}

function renderAt(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/saved-links" element={<LegacyInboxRedirect />} />
        <Route
          path="/inbox"
          element={
            <ProtectedRoute>
              <Where />
            </ProtectedRoute>
          }
        />
        <Route path="/login" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('LegacyInboxRedirect', () => {
  it('sends /saved-links to /inbox and keeps the query and hash', () => {
    auth.authenticated = true;
    renderAt('/saved-links?reviewImport=7#top');
    expect(screen.getByTestId('where')).toHaveTextContent('/inbox?reviewImport=7#top');
  });

  it('keeps the query through sign-in when signed out', () => {
    auth.authenticated = false;
    renderAt('/saved-links?reviewImport=7');
    const where = screen.getByTestId('where').textContent ?? '';
    expect(where.startsWith('/login?redirect=')).toBe(true);
    expect(decodeURIComponent(where.split('redirect=')[1])).toBe('/inbox?reviewImport=7');
  });
});
