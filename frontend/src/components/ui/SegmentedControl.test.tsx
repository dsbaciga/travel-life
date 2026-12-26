import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SegmentedControl from './SegmentedControl';
import { segmentedPanelId, segmentedTabId } from './segmentedIds';

const OPTIONS = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta', title: 'The second one' },
  { value: 'c', label: 'Gamma' },
];

describe('SegmentedControl toggle', () => {
  it('is a radiogroup of radios with aria-checked', () => {
    render(<SegmentedControl options={OPTIONS} value="b" onChange={() => {}} ariaLabel="Letters" />);
    expect(screen.getByRole('radiogroup', { name: 'Letters' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Beta' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Alpha' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radio', { name: 'Beta' })).toHaveAttribute('title', 'The second one');
  });

  it('keeps the same roles and selection with the underline look', () => {
    render(<SegmentedControl look="underline" options={OPTIONS} value="b" onChange={() => {}} ariaLabel="Letters" />);
    expect(screen.getByRole('radiogroup', { name: 'Letters' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Beta' })).toHaveAttribute('aria-checked', 'true');
  });

  it('calls onChange on click', async () => {
    const onChange = vi.fn();
    render(<SegmentedControl options={OPTIONS} value="a" onChange={onChange} ariaLabel="Letters" />);
    await userEvent.click(screen.getByRole('radio', { name: 'Gamma' }));
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('moves with the arrow keys, Home and End, and has one tab stop', async () => {
    const onChange = vi.fn();
    function Controlled() {
      const [value, setValue] = useState('a');
      return (
        <SegmentedControl
          options={OPTIONS}
          value={value}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
          ariaLabel="Letters"
        />
      );
    }
    render(<Controlled />);
    expect(screen.getByRole('radio', { name: 'Alpha' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: 'Beta' })).toHaveAttribute('tabindex', '-1');
    screen.getByRole('radio', { name: 'Alpha' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('b');
    expect(screen.getByRole('radio', { name: 'Beta' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(onChange).toHaveBeenLastCalledWith('c');
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('a');
    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('radio', { name: 'Alpha' })).toHaveFocus();
  });

  it('names an icon-only segment by its label', () => {
    render(
      <SegmentedControl
        options={[{ value: 'grid', label: 'Grid view', icon: 'grid', iconOnly: true }]}
        value="grid"
        onChange={() => {}}
        ariaLabel="View"
      />
    );
    expect(screen.getByRole('radio', { name: 'Grid view' })).toBeInTheDocument();
  });
});

describe('SegmentedControl tabs', () => {
  it('is a tablist with aria-selected and aria-controls', () => {
    render(
      <SegmentedControl options={OPTIONS} value="b" onChange={() => {}} ariaLabel="Panels" variant="tabs" idBase="p" />
    );
    expect(screen.getByRole('tablist', { name: 'Panels' })).toBeInTheDocument();
    const beta = screen.getByRole('tab', { name: 'Beta' });
    expect(beta).toHaveAttribute('aria-selected', 'true');
    expect(beta).toHaveAttribute('aria-controls', segmentedPanelId('p', 'b'));
    expect(beta).toHaveAttribute('id', segmentedTabId('p', 'b'));
    expect(screen.getByRole('tab', { name: 'Alpha' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: 'Alpha' })).toHaveAttribute('tabindex', '-1');
  });

  it('moves with arrow keys and calls onChange', async () => {
    const onChange = vi.fn();
    render(<SegmentedControl options={OPTIONS} value="a" onChange={onChange} ariaLabel="Panels" variant="tabs" />);
    screen.getByRole('tab', { name: 'Alpha' }).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('c');
    expect(screen.getByRole('tab', { name: 'Gamma' })).toHaveFocus();
  });
});

describe('SegmentedControl scrolling', () => {
  it('scrolls the active segment into view when the control is wider than its container', () => {
    // jsdom has no layout, so the geometry is stubbed: a 100px strip with the active segment far to the right.
    const widths = [
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(400),
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100),
    ];
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const isStrip = this.getAttribute('role') === 'radiogroup';
      return (isStrip ? { left: 0, right: 100, width: 100 } : { left: 300, right: 360, width: 60 }) as DOMRect;
    });
    try {
      render(<SegmentedControl options={OPTIONS} value="c" onChange={() => {}} ariaLabel="Letters" fullWidth />);
      // 300 (segment left) - 0 (strip left) - (100 - 60) / 2 centres it.
      expect(screen.getByRole('radiogroup', { name: 'Letters' }).scrollLeft).toBe(280);
    } finally {
      rect.mockRestore();
      widths.forEach((spy) => spy.mockRestore());
    }
  });
});

describe('SegmentedControl scrollable', () => {
  it('keeps segments at their natural width with 44px tap targets', () => {
    render(<SegmentedControl options={OPTIONS} value="a" onChange={() => {}} ariaLabel="Letters" fullWidth scrollable />);
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio.className).toContain('flex-none');
      expect(radio.className).toContain('whitespace-nowrap');
      expect(radio.className).toContain('min-h-[44px]');
      expect(radio.className).not.toContain('flex-1');
    }
  });

  it('fades the edge that has more options behind it', () => {
    const scrollWidth = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(600);
    const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    try {
      render(<SegmentedControl options={OPTIONS} value="a" onChange={() => {}} ariaLabel="Letters" fullWidth scrollable />);
      expect(screen.getByTestId('segmented-fade-end')).toBeInTheDocument();
      expect(screen.queryByTestId('segmented-fade-start')).toBeNull();
    } finally {
      scrollWidth.mockRestore();
      clientWidth.mockRestore();
    }
  });

  it('shows no fade when everything fits', () => {
    render(<SegmentedControl options={OPTIONS} value="a" onChange={() => {}} ariaLabel="Letters" fullWidth scrollable />);
    expect(screen.queryByTestId('segmented-fade-end')).toBeNull();
    expect(screen.queryByTestId('segmented-fade-start')).toBeNull();
  });
});
