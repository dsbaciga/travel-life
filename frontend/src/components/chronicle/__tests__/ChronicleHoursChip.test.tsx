import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChronicleHoursChip, OpeningHoursNote } from '../ChronicleHoursChip';
import ChronicleBlockRow from '../ChronicleBlockRow';
import { testBlock } from './chronicleTestBlocks';

describe('opening hours chip and note', () => {
  it('shows the verdict on the row and the sentence in Details', () => {
    const check = { activityId: 1, status: 'CLOSED' as const, closedAllDay: true, weekday: 1 };
    render(
      <ChronicleBlockRow
        block={testBlock('activity-1')}
        dayKey="2027-03-01"
        isSelected={false}
        displayCurrency="USD"
        openingCheck={check}
        onClick={vi.fn()}
      />
    );
    expect(screen.getByTestId('chronicle-hours-chip')).toHaveTextContent('Closed Mondays');
    render(<OpeningHoursNote check={check} />);
    expect(screen.getByTestId('opening-hours-note')).toHaveTextContent('closed on Mondays');
  });

  it('shows nothing when there is no verdict worth showing', () => {
    const { container } = render(
      <>
        <ChronicleHoursChip check={undefined} />
        <ChronicleHoursChip check={{ activityId: 1, status: 'OPEN', closesAt: null }} />
        <OpeningHoursNote check={null} />
      </>
    );
    expect(container).toBeEmptyDOMElement();
  });
});
