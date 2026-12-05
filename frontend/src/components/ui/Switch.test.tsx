import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Switch from './Switch';

describe('Switch', () => {
  it('is labelled by its label and reflects checked', () => {
    render(<Switch checked label="Dark mode" description="Dim it" onChange={() => {}} />);
    expect(screen.getByRole('switch', { name: 'Dark mode' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Dim it')).toBeInTheDocument();
  });

  it('calls onChange with the next value', async () => {
    const onChange = vi.fn();
    render(<Switch checked={false} label="Dark mode" onChange={onChange} />);
    await userEvent.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('does nothing when disabled', async () => {
    const onChange = vi.fn();
    render(<Switch checked={false} disabled label="Dark mode" onChange={onChange} />);
    await userEvent.click(screen.getByRole('switch'));
    expect(onChange).not.toHaveBeenCalled();
  });
});
