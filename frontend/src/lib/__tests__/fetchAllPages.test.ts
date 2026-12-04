import { describe, it, expect, vi } from 'vitest';
import { fetchAllPages } from '../fetchAllPages';

describe('fetchAllPages', () => {
  it('makes one request when there is a single page', async () => {
    const fetchPage = vi.fn(async () => ({ items: [1, 2], totalPages: 1 }));

    expect(await fetchAllPages(fetchPage)).toEqual([1, 2]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('fetches the remaining pages and keeps page order', async () => {
    const fetchPage = vi.fn(async (page: number) => ({ items: [page], totalPages: 3 }));

    expect(await fetchAllPages(fetchPage)).toEqual([1, 2, 3]);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it('treats a missing totalPages as one page', async () => {
    const fetchPage = vi.fn(async () => ({ items: [1], totalPages: Number.NaN }));

    expect(await fetchAllPages(fetchPage)).toEqual([1]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });
});
