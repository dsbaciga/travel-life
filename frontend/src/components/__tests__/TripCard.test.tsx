import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import TripCard from '../TripCard';
import type { Trip } from '../../types/trip';

vi.mock('../pwa/OfflineStatusBadge', () => ({ default: () => null }));

const trip = {
  id: 7,
  title: 'Lisbon',
  status: 'PLANNING',
  startDate: '2027-03-01',
  endDate: '2027-03-05',
  archived: false,
} as unknown as Trip;

const renderCard = (props: Partial<React.ComponentProps<typeof TripCard>> = {}) =>
  render(
    <MemoryRouter>
      <TripCard trip={trip} onDelete={vi.fn()} onArchiveToggle={vi.fn()} {...props} />
    </MemoryRouter>
  );

describe('TripCard', () => {
  it('keeps Delete inside the actions menu', async () => {
    const onDelete = vi.fn();
    renderCard({ onDelete });
    expect(screen.queryByRole('button', { name: /delete/i })).toBeNull();
    // jsdom applies no media queries, so both the phone row and the card are in the document.
    const triggers = screen.getAllByRole('button', { name: 'Actions for Lisbon' });
    await userEvent.click(triggers[triggers.length - 1]);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith(7);
  });

  it('has no menu when actions are off', () => {
    renderCard({ showActions: false });
    expect(screen.queryByRole('button', { name: 'Actions for Lisbon' })).toBeNull();
  });
});
