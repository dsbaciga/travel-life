import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../../lib/axios', () => ({ getAccessToken: () => 'token' }));
vi.mock('../../lib/config', () => ({
  getFullAssetUrl: (path: string | null | undefined) => (path ? `http://api.test${path}` : null),
}));

import { useImmichThumbnail } from '../useImmichThumbnail';

interface PendingFetch {
  url: string;
  signal: AbortSignal;
  resolve: (blobText: string) => void;
}

describe('useImmichThumbnail', () => {
  let pending: PendingFetch[];
  let created: string[];
  let revoked: string[];

  beforeEach(() => {
    pending = [];
    created = [];
    revoked = [];
    let n = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: { signal: AbortSignal }) => {
        return new Promise((resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          pending.push({
            url,
            signal: init.signal,
            resolve: (text) => resolve({ ok: true, blob: async () => new Blob([text]) }),
          });
        });
      })
    );
    URL.createObjectURL = vi.fn(() => {
      const url = `blob:test-${++n}`;
      created.push(url);
      return url;
    });
    URL.revokeObjectURL = vi.fn((url: string) => {
      revoked.push(url);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the direct URL for a local photo', () => {
    const { result } = renderHook(() => useImmichThumbnail('/uploads/a.jpg', 'local'));
    expect(result.current).toBe('http://api.test/uploads/a.jpg');
  });

  it('aborts the in-flight request when the path changes, so a slow earlier photo cannot win', async () => {
    const { result, rerender } = renderHook(
      ({ path }: { path: string }) => useImmichThumbnail(path, undefined),
      { initialProps: { path: '/api/immich/assets/1/thumbnail' } }
    );
    await waitFor(() => expect(pending).toHaveLength(1));

    rerender({ path: '/api/immich/assets/2/thumbnail' });
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0].signal.aborted).toBe(true);

    // The second photo finishes first; the first one never lands.
    await act(async () => {
      pending[1].resolve('two');
    });
    await waitFor(() => expect(result.current).toBe('blob:test-1'));
    await act(async () => {
      pending[0].resolve('one');
    });
    expect(result.current).toBe('blob:test-1');
    expect(created).toEqual(['blob:test-1']);
  });

  it('does not show the previous photo while the next one loads', async () => {
    const { result, rerender } = renderHook(
      ({ path }: { path: string }) => useImmichThumbnail(path, undefined),
      { initialProps: { path: '/api/immich/assets/1/thumbnail' } }
    );
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => {
      pending[0].resolve('one');
    });
    await waitFor(() => expect(result.current).toBe('blob:test-1'));

    rerender({ path: '/api/immich/assets/2/thumbnail' });
    expect(result.current).toBeNull();
    expect(revoked).toContain('blob:test-1');
  });

  it('revokes its blob URL on unmount and never creates one after unmounting', async () => {
    const { result, unmount } = renderHook(() => useImmichThumbnail('/api/immich/assets/1/thumbnail', undefined));
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => {
      pending[0].resolve('one');
    });
    await waitFor(() => expect(result.current).toBe('blob:test-1'));
    unmount();
    expect(revoked).toContain('blob:test-1');

    const second = renderHook(() => useImmichThumbnail('/api/immich/assets/9/thumbnail', undefined));
    await waitFor(() => expect(pending).toHaveLength(2));
    second.unmount();
    await act(async () => {
      pending[1].resolve('late');
    });
    expect(created).toEqual(['blob:test-1']);
  });
});
