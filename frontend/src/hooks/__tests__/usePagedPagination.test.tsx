import { describe, it, expect, vi, afterEach } from 'vitest';
import { useEffect } from 'react';
import { render, waitFor, act } from '@testing-library/react';
import { usePagedPagination } from '../usePagedPagination';

type Loader = (skip: number, take: number) => Promise<{ items: number[]; total: number; hasMore: boolean }>;
type Pagination = ReturnType<typeof usePagedPagination<number>>;

/** Renders the hook's state into the DOM so the test can read it back. */
function ListProbe({ load, expose }: { load: Loader; expose?: (p: Pagination) => void }) {
  const pagination = usePagedPagination<number>(load, { pageSize: 2 });
  const { loadInitial } = pagination;

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  if (expose) expose(pagination);

  return (
    <div data-page={pagination.currentPage} data-items={pagination.items.join(',')}>
      {pagination.isEmpty ? 'empty' : pagination.items.join(',')}
    </div>
  );
}

const probe = () => document.querySelector('[data-page]');

describe('usePagedPagination', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads the first page', async () => {
    const load = vi.fn(async (skip: number, take: number) => ({
      items: [1, 2, 3, 4, 5].slice(skip, skip + take),
      total: 5,
      hasMore: skip + take < 5,
    }));
    render(<ListProbe load={load} />);

    await waitFor(() => expect(probe()?.getAttribute('data-items')).toBe('1,2'));
    expect(probe()?.getAttribute('data-page')).toBe('1');
    expect(load).toHaveBeenCalledWith(0, 2);
  });

  it('falls back to the last populated page when the requested page is past the end', async () => {
    // Three items, page size 2: page 3 is past the end, but the collection is
    // not empty, so the list should show item 3 rather than an empty page.
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const load = vi.fn(async (skip: number, take: number) => ({
      items: [1, 2, 3].slice(skip, skip + take),
      total: 3,
      hasMore: skip + take < 3,
    }));

    let pagination: Pagination | null = null;
    render(<ListProbe load={load} expose={(p) => { pagination = p; }} />);
    await waitFor(() => expect(probe()?.getAttribute('data-items')).toBe('1,2'));

    await act(async () => {
      await pagination?.loadPage(3);
    });

    expect(probe()?.getAttribute('data-items')).toBe('3');
    expect(probe()?.getAttribute('data-page')).toBe('2');
  });

  it('keeps the empty state when the collection really is empty', async () => {
    const load = vi.fn(async () => ({ items: [], total: 0, hasMore: false }));
    const { container } = render(<ListProbe load={load} />);

    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.textContent).toBe('empty'));
    expect(probe()?.getAttribute('data-page')).toBe('1');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('stays on the page it moved to when the loader is stable', async () => {
    // With a stable loader, changing page must not give loadInitial a new
    // identity: that re-ran the caller's initial-load effect and jumped back to page 1.
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const load = vi.fn(async (skip: number, take: number) => ({
      items: [1, 2, 3, 4, 5].slice(skip, skip + take),
      total: 5,
      hasMore: skip + take < 5,
    }));

    let pagination: Pagination | null = null;
    render(<ListProbe load={load} expose={(p) => { pagination = p; }} />);
    await waitFor(() => expect(probe()?.getAttribute('data-items')).toBe('1,2'));

    await act(async () => {
      await pagination?.loadPage(2);
    });
    // Let any effect the page change re-triggered run to completion.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(probe()?.getAttribute('data-page')).toBe('2');
    expect(probe()?.getAttribute('data-items')).toBe('3,4');
    expect(load.mock.calls).toEqual([
      [0, 2],
      [2, 2],
    ]);
  });
});
