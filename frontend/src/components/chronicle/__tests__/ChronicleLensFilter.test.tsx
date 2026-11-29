import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChronicleLensFilter from '../ChronicleLensFilter';
import type { ChronicleBlock } from '../../../utils/dayChronicle';

const sampleBlocks: ChronicleBlock[] = [
  {
    key: 'activity-1',
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: 'Temple Visit',
    subtitle: null,
    notes: null,
    time: '2026-10-14T08:00:00.000Z',
    timezone: 'UTC',
    allDay: false,
    cost: 0,
    currency: 'USD',
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    legacyTab: 'activities',
  },
  {
    key: 'food-2',
    number: 2,
    entityType: 'food',
    entityId: 2,
    lens: 'food',
    title: 'Ramen Shop',
    subtitle: null,
    notes: null,
    time: null,
    timezone: 'UTC',
    allDay: true,
    cost: 15,
    currency: 'USD',
    rating: 5,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    legacyTab: 'food-log',
  },
];

describe('ChronicleLensFilter', () => {
  it('renders live counts and triggers onChange when selecting a lens', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <ChronicleLensFilter
        blocks={sampleBlocks}
        activeLens="all"
        onChange={onChange}
      />
    );

    // Desktop pill button for Food
    const foodButtons = screen.getAllByRole('button', { name: /Food/i });
    await user.click(foodButtons[0]);
    expect(onChange).toHaveBeenCalledWith('food');
  });

  it('shows Reset button on mobile when a non-all lens is active', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <ChronicleLensFilter
        blocks={sampleBlocks}
        activeLens="food"
        onChange={onChange}
      />
    );

    const resetBtn = screen.getByRole('button', { name: 'Reset' });
    await user.click(resetBtn);
    expect(onChange).toHaveBeenCalledWith('all');
  });
});
