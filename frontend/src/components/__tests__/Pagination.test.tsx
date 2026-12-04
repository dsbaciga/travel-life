import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import Pagination from '../Pagination';

const baseProps = {
  currentPage: 2,
  totalPages: 3,
  pageNumbers: [1, 2, 3] as (number | 'ellipsis')[],
  onPageChange: vi.fn(),
  onPrevious: vi.fn(),
  onNext: vi.fn(),
  hasPreviousPage: true,
  hasNextPage: true,
};

describe('Pagination', () => {
  it('marks the active page with aria-current and a gold wash, not white on gold', () => {
    render(<Pagination {...baseProps} />);

    const active = screen.getByRole('button', { name: 'Page 2' });
    expect(active).toHaveAttribute('aria-current', 'page');
    expect(active.className).toContain('bg-primary-50');
    expect(active.className).toContain('text-primary-700');
    expect(active.className).toContain('dark:bg-gold/15');
    expect(active.className).toContain('dark:text-gold');
    expect(active.className).not.toContain('text-white');
    expect(active.className).toContain('tabular-nums');

    const other = screen.getByRole('button', { name: 'Page 1' });
    expect(other).not.toHaveAttribute('aria-current');
  });

  it('renders nothing when there is only one page', () => {
    const { container } = render(<Pagination {...baseProps} totalPages={1} />);
    expect(container).toBeEmptyDOMElement();
  });
});
