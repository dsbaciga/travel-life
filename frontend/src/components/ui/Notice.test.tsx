import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import Notice from './Notice';

describe('Notice', () => {
  it('renders the title and children', () => {
    render(<Notice title="Heads up">Check this</Notice>);
    expect(screen.getByText('Heads up')).toBeInTheDocument();
    expect(screen.getByText('Check this')).toBeInTheDocument();
  });

  it('has no role for info and warning', () => {
    const { rerender } = render(<Notice>Hello</Notice>);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    rerender(<Notice tone="warning">Hello</Notice>);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('defaults to status for success and alert for error', () => {
    const { rerender } = render(<Notice tone="success">Saved</Notice>);
    expect(screen.getByRole('status')).toBeInTheDocument();
    rerender(<Notice tone="error">Failed</Notice>);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('lets a passed role win', () => {
    render(<Notice tone="error" role="status">Failed</Notice>);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
