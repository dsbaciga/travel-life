import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import StarRating from '../../ui/StarRating';
import ChronicleDayList from '../ChronicleDayList';
import KeyboardShortcutsHelp from '../../KeyboardShortcutsHelp';
import { useKeyboardShortcuts, useRegisterShortcuts } from '../../../hooks/useKeyboardShortcuts';

describe('StarRating', () => {
  const Harness = () => {
    const [value, setValue] = useState(2);
    return (
      <>
        <span id="rating-label">Rating</span>
        <StarRating value={value} onChange={setValue} labelledBy="rating-label" />
      </>
    );
  };

  it('is a radio group named by its visible label', () => {
    render(<Harness />);
    expect(screen.getByRole('radiogroup', { name: 'Rating' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
  });

  it('has one tab stop and moves with the arrow keys', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const stars = screen.getAllByRole('radio');
    expect(stars.filter((s) => s.tabIndex === 0)).toHaveLength(1);
    stars[1].focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: '3 stars' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '3 stars' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('radio', { name: '1 star' })).toBeChecked();
  });
});

describe('ChronicleDayList', () => {
  it('is a list of days with the current one marked', async () => {
    const onSelect = vi.fn();
    render(
      <ChronicleDayList
        days={['2027-03-01', '2027-03-02']}
        selectedDay="2027-03-02"
        todayKey="2027-03-01"
        getDayLabel={(d) => (d === '2027-03-01' ? 'Day 1' : 'Day 2')}
        onSelect={onSelect}
      />
    );
    const list = screen.getByRole('list', { name: 'Days' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /^Day 2/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: /^Day 1/ })).not.toHaveAttribute('aria-current');
    // "Today" is text, not only a colour.
    expect(screen.getByRole('button', { name: /^Day 1.*Today/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Day 1/ }));
    expect(onSelect).toHaveBeenCalledWith('2027-03-01');
  });
});

describe('KeyboardShortcutsHelp dialog', () => {
  const Page = () => {
    useRegisterShortcuts([{ key: 'j', description: 'Jump somewhere', category: 'Trip', action: () => {} }]);
    const { setShowHelp } = useKeyboardShortcuts();
    return (
      <>
        <button type="button" onClick={() => setShowHelp(true)}>
          Open help
        </button>
        <KeyboardShortcutsHelp />
      </>
    );
  };

  it('is a labelled modal that takes focus, keeps Tab inside, and gives focus back on Esc', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Open help' });
    opener.focus();
    await user.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    // Only the Close button can take focus, so Tab and Shift+Tab stay on the dialog.
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Keys are written as keyboard keys.
    expect(within(dialog).getByText('Jump somewhere').parentElement?.querySelector('kbd')).toHaveTextContent('J');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('closes with its Close button and gives focus back', async () => {
    const user = userEvent.setup();
    render(<Page />);
    const opener = screen.getByRole('button', { name: 'Open help' });
    await user.click(opener);
    await user.click(await screen.findByRole('button', { name: /close/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});
