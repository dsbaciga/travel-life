import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PageHeader from './PageHeader';

const renderHeader = (size?: 'default' | 'compact') =>
  render(
    <MemoryRouter>
      <PageHeader title="Library" size={size} action={{ label: 'Add', onClick: () => {} }} />
    </MemoryRouter>,
  );

describe('PageHeader size', () => {
  it('uses regular buttons by default', () => {
    renderHeader();
    expect(screen.getByRole('button', { name: 'Add' })).not.toHaveClass('btn-sm');
  });

  it('uses btn-sm buttons when compact', () => {
    renderHeader('compact');
    expect(screen.getByRole('button', { name: 'Add' })).toHaveClass('btn', 'btn-primary', 'btn-sm');
  });
});
