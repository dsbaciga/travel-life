import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChronicleTripStream, { type ChronicleTripStreamProps } from '../ChronicleTripStream';
import { testBlock } from './chronicleTestBlocks';

const days = ['2027-03-01', '2027-03-02', '2027-03-03'];

function setup(overrides: Partial<ChronicleTripStreamProps> = {}) {
  const props: ChronicleTripStreamProps = {
    days,
    blocksByDay: new Map([
      ['2027-03-01', [testBlock('activity-1', { title: 'Museum', time: '2027-03-01T01:00:00.000Z', allDay: false, timezone: 'Asia/Tokyo' })]],
      ['2027-03-02', [testBlock('activity-2', { title: 'Temple' }), testBlock('food-3', { title: 'Ramen', entityType: 'food' })]],
    ]),
    overlapsByDay: new Map([['2027-03-02', new Map([['activity-2', ['Ramen']]])]]),
    todayKey: '2027-03-02',
    selectedDay: '2027-03-01',
    selectedKey: null,
    displayCurrency: 'JPY',
    inlineInspectKey: null,
    renderInspector: (block) => <div>Inspector for {block.title}</div>,
    onSelectBlock: vi.fn(),
    ...overrides,
  };
  render(<ChronicleTripStream {...props} />);
  return props;
}

describe('ChronicleTripStream', () => {
  it('renders every day under its own header, including empty days', () => {
    setup();
    expect(screen.getByRole('button', { name: /Day 1 · /i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Day 2 · /i })).toBeInTheDocument();
    const empty = screen.getByTestId('trip-day-2027-03-03');
    expect(within(empty).getByText('Nothing on this day.')).toBeInTheDocument();
    expect(screen.getByText('Museum')).toBeInTheDocument();
    expect(screen.getByText('Temple')).toBeInTheDocument();
    expect(screen.getByText('Today')).toBeInTheDocument();
  });

  it('sticks day headers below the navbar plus the floating trip header', () => {
    setup();
    const header = screen.getByRole('button', { name: /Day 1 · /i }).closest('h3');
    expect(header).toHaveClass('sticky');
    expect(header?.className).toContain('top-[calc(4rem+var(--trip-floating-header-h,0px))]');
    expect(header?.className).toContain('sm:top-[calc(5rem+var(--trip-floating-header-h,0px))]');
  });

  it('shows each time in the block own zone', () => {
    setup();
    // 01:00 UTC is 10:00 in Tokyo.
    expect(screen.getByText(/10:00/)).toBeInTheDocument();
  });

  it('reports the day with the block when one is clicked', async () => {
    const props = setup();
    await userEvent.click(screen.getByRole('button', { name: /Temple/ }));
    expect(props.onSelectBlock).toHaveBeenCalledWith('2027-03-02', 'activity-2');
  });

  it('marks overlapping blocks and counts them in the day header', () => {
    setup();
    expect(screen.getAllByTestId('chronicle-overlap-chip')).toHaveLength(1);
    expect(screen.getByText('1 overlapping')).toBeInTheDocument();
  });

  it('collapses and expands one day, then all days', async () => {
    const user = userEvent.setup();
    setup();
    const day2 = screen.getByTestId('trip-day-2027-03-02');
    await user.click(within(day2).getByRole('button', { name: /Day 2/ }));
    expect(screen.queryByText('Temple')).not.toBeInTheDocument();
    expect(screen.getByText('Museum')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(screen.queryByText('Museum')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Collapse all' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(screen.getByText('Museum')).toBeInTheDocument();
    expect(screen.getByText('Temple')).toBeInTheDocument();
  });

  it('shows the inline Inspector only under the selected day block', () => {
    setup({ selectedDay: '2027-03-02', selectedKey: 'activity-2', inlineInspectKey: 'activity-2' });
    expect(screen.getByText('Inspector for Temple')).toBeInTheDocument();
  });

  it('stays quick for a 30-day trip', () => {
    const many = Array.from({ length: 30 }, (_, i) => `2027-04-${String(i + 1).padStart(2, '0')}`);
    const blocksByDay = new Map(
      many.map((day, i) => [day, Array.from({ length: 12 }, (_, j) => testBlock(`activity-${i * 100 + j}`, { title: `Item ${i}-${j}` }))])
    );
    const start = performance.now();
    setup({ days: many, blocksByDay, overlapsByDay: new Map(), selectedDay: many[0], todayKey: null });
    expect(screen.getByText('Item 29-11')).toBeInTheDocument();
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
