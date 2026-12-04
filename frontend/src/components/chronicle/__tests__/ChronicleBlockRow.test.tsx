import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChronicleBlockRow from '../ChronicleBlockRow';
import ChronicleTripStream from '../ChronicleTripStream';
import { ChroniclePrintable } from '../ChroniclePrintable';
import { testBlock } from './chronicleTestBlocks';

const block = testBlock('activity-1', { title: 'Museum', number: 3, notes: 'Bring **cash** for the shop' });

describe('ChronicleBlockRow', () => {
  it('shows the map number unless told not to', () => {
    const { rerender } = render(
      <ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />
    );
    expect(screen.getByText('3')).toBeInTheDocument();
    rerender(
      <ChronicleBlockRow
        block={block}
        dayKey="2027-03-01"
        isSelected={false}
        showNumber={false}
        displayCurrency="JPY"
        onClick={vi.fn()}
      />
    );
    expect(screen.queryByText('3')).not.toBeInTheDocument();
  });

  it('renders notes as Markdown only when asked', () => {
    const { rerender } = render(
      <ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected={false} displayCurrency="JPY" onClick={vi.fn()} />
    );
    expect(screen.queryByText(/Bring/)).not.toBeInTheDocument();
    rerender(
      <ChronicleBlockRow
        block={block}
        dayKey="2027-03-01"
        isSelected={false}
        showNotes
        displayCurrency="JPY"
        onClick={vi.fn()}
      />
    );
    const bold = screen.getByText('cash');
    expect(bold.tagName).toBe('STRONG');
    expect(document.body.textContent).not.toContain('**');
  });

  it('reports a click, and tags the row with its day and key', async () => {
    const onClick = vi.fn();
    render(<ChronicleBlockRow block={block} dayKey="2027-03-01" isSelected displayCurrency="JPY" onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { pressed: true }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-block-id="2027-03-01|activity-1"]')).not.toBeNull();
  });

  it('shows the inline Inspector with a way to close it', async () => {
    const onCloseInline = vi.fn();
    render(
      <ChronicleBlockRow
        block={block}
        dayKey="2027-03-01"
        isSelected
        displayCurrency="JPY"
        onClick={vi.fn()}
        inlineInspector={<div>Inspector body</div>}
        onCloseInline={onCloseInline}
      />
    );
    expect(screen.getByText('Inspector body')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close details' }));
    expect(onCloseInline).toHaveBeenCalled();
  });
});

describe('day labels outside the trip', () => {
  it('uses the labels the stream is given', () => {
    render(
      <ChronicleTripStream
        days={['2027-02-28', '2027-03-01']}
        blocksByDay={new Map()}
        overlapsByDay={new Map()}
        todayKey={null}
        selectedDay="2027-03-01"
        selectedKey={null}
        displayCurrency="JPY"
        inlineInspectKey={null}
        renderInspector={() => null}
        onSelectBlock={vi.fn()}
        getDayLabel={(day) => (day === '2027-02-28' ? 'Before the trip' : 'Day 1')}
        dayCountLabel="1 day, plus 1 outside the trip"
      />
    );
    expect(screen.getByRole('button', { name: /^Before the trip · / })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Day 1 · / })).toBeInTheDocument();
    expect(screen.getByText('1 day, plus 1 outside the trip')).toBeInTheDocument();
  });

  it('prints a day outside the trip with its label, not a number', () => {
    render(
      <ChroniclePrintable
        tripTitle="Japan"
        tripTimezone="Asia/Tokyo"
        defaultCurrency="JPY"
        days={[{ day: '2027-02-28', dayNumber: null, dayLabel: 'Before the trip', blocks: [] }]}
      />
    );
    expect(screen.getByText('Before the trip', { selector: '.print-day-number' })).toBeInTheDocument();
    expect(screen.getByText(/^Before the trip · /, { selector: '.print-dates' })).toBeInTheDocument();
    expect(screen.getByText('Nothing planned.')).toBeInTheDocument();
  });
});
