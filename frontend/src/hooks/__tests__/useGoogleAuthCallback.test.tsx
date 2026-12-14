import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StrictMode, type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { describeGoogleAuthResult, useGoogleAuthCallback } from '../useGoogleAuthCallback';

beforeEach(() => vi.clearAllMocks());

const wrapper = (url: string) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <StrictMode>
        <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
      </StrictMode>
    );
  };

describe('describeGoogleAuthResult', () => {
  it('covers every reason', () => {
    for (const reason of ['access_denied', 'auth_failed', 'missing_params', 'server_error', 'scope_not_granted']) {
      expect(describeGoogleAuthResult('error', reason)?.tone).toBe('error');
    }
    expect(describeGoogleAuthResult('connected', 'scope_partial')?.tone).toBe('warning');
    expect(describeGoogleAuthResult('connected', 'drive_dropped')?.text).toContain('automatic backups are off');
    expect(describeGoogleAuthResult('connected', 'photos_dropped')?.tone).toBe('warning');
    expect(describeGoogleAuthResult('connected', null)?.tone).toBe('success');
    expect(describeGoogleAuthResult('error', 'new_reason')?.text).toContain('Try again');
    expect(describeGoogleAuthResult('setup', null)).toBeNull();
  });
});

describe('useGoogleAuthCallback', () => {
  it('toasts once under StrictMode and strips the params but not tab', async () => {
    const { result } = renderHook(
      () => ({ cb: useGoogleAuthCallback('backup'), search: useLocation().search }),
      { wrapper: wrapper('/settings?tab=backup&google_auth=error&reason=access_denied') }
    );
    await waitFor(() => expect(result.current.search).toBe('?tab=backup'));
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(result.current.cb.feedback?.text).toBe('Google sign-in was cancelled.');
    expect(result.current.cb.cameBack).toBe(true);
  });

  it('leaves params meant for the other tab alone', async () => {
    const { result } = renderHook(
      () => ({ cb: useGoogleAuthCallback('backup'), search: useLocation().search }),
      { wrapper: wrapper('/settings?tab=integrations&google_auth=setup') }
    );
    expect(result.current.search).toBe('?tab=integrations&google_auth=setup');
    expect(toast.success).not.toHaveBeenCalled();
  });
});
