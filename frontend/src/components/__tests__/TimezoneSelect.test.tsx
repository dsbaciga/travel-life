import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import TimezoneSelect from '../TimezoneSelect';

describe('TimezoneSelect', () => {
  it('words the empty choice in sentence case with no dashes', () => {
    render(<TimezoneSelect value="" onChange={() => {}} />);
    expect(screen.getByRole('option', { name: "Use the trip's time zone" })).toBeInTheDocument();
    expect(screen.queryByText(/--/)).not.toBeInTheDocument();
  });

  it('lets a form say what the empty choice means', () => {
    render(<TimezoneSelect value="" onChange={() => {}} label="Arrival time zone" emptyLabel="Same as the departure" />);
    expect(screen.getByLabelText('Arrival time zone')).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Same as the departure' })).toBeInTheDocument();
  });
});
