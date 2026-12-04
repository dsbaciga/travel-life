export interface PageResult<T> {
  items: T[];
  totalPages: number;
}

/**
 * Fetches every page of a paginated list. Page 1 is requested first to learn
 * `totalPages`; the remaining pages are requested in parallel and concatenated
 * in page order. A single page makes exactly one request.
 */
export async function fetchAllPages<T>(
  fetchPage: (page: number) => Promise<PageResult<T>>
): Promise<T[]> {
  const first = await fetchPage(1);
  const totalPages = Number.isFinite(first.totalPages) ? first.totalPages : 1;
  if (totalPages <= 1) return first.items;

  const rest = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, i) => fetchPage(i + 2))
  );
  return first.items.concat(...rest.map((page) => page.items));
}
