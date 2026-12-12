import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChronicleNowLine from '../ChronicleNowLine';

describe('ChronicleNowLine', () => {
  it('offers the quick add buttons to someone who can edit', async () => {
    const onCompose = vi.fn();
    render(<ChronicleNowLine tripTimezone="UTC" onCompose={onCompose} />);
    expect(screen.getByTestId('chronicle-now-line')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Meal/ }));
    expect(onCompose).toHaveBeenCalledWith('food');
  });

  it('shows the line but no add buttons to a view-only member', () => {
    render(<ChronicleNowLine tripTimezone="UTC" />);
    expect(screen.getByTestId('chronicle-now-line')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
