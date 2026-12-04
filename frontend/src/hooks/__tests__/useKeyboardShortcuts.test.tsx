import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useKeyboardShortcuts, useRegisterShortcuts, type KeyboardShortcut } from '../useKeyboardShortcuts';
import KeyboardShortcutsHelp from '../../components/KeyboardShortcutsHelp';

function Registers({ shortcuts }: { shortcuts: KeyboardShortcut[] }) {
  useRegisterShortcuts(shortcuts);
  return <input aria-label="field" />;
}

function Listener() {
  // A second user of the hook must not make a key run its action twice.
  useKeyboardShortcuts();
  return null;
}

describe('useKeyboardShortcuts', () => {
  it('runs a shortcut once per key press, however many components use the hook', async () => {
    const action = vi.fn();
    render(
      <>
        <Listener />
        <Listener />
        <Registers shortcuts={[{ key: 'a', description: 'Add', action }]} />
      </>
    );
    await userEvent.keyboard('a');
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('stops listening once the component that registered it unmounts', async () => {
    const action = vi.fn();
    const { unmount } = render(<Registers shortcuts={[{ key: 'a', description: 'Add', action }]} />);
    unmount();
    await userEvent.keyboard('a');
    expect(action).not.toHaveBeenCalled();
  });

  it('skips a shortcut whose `when` is false and leaves the key alone', async () => {
    const action = vi.fn();
    render(<Registers shortcuts={[{ key: 'a', description: 'Add', action, when: () => false }]} />);
    const down = vi.fn((event: KeyboardEvent) => event.defaultPrevented);
    window.addEventListener('keydown', down);
    await userEvent.keyboard('a');
    window.removeEventListener('keydown', down);
    expect(action).not.toHaveBeenCalled();
    expect(down).toHaveReturnedWith(false);
  });

  it('uses the latest action without re-registering', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Registers shortcuts={[{ key: 'a', description: 'Add', action: first }]} />);
    rerender(<Registers shortcuts={[{ key: 'a', description: 'Add', action: second }]} />);
    await userEvent.keyboard('a');
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('ignores a bare key while typing in a field, but not Ctrl plus a key', async () => {
    const bare = vi.fn();
    const combo = vi.fn();
    render(
      <Registers
        shortcuts={[
          { key: 'a', description: 'Add', action: bare },
          { key: 'k', ctrl: true, description: 'Search', action: combo },
        ]}
      />
    );
    await userEvent.click(screen.getByLabelText('field'));
    await userEvent.keyboard('a');
    expect(bare).not.toHaveBeenCalled();
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(combo).toHaveBeenCalledTimes(1);
  });

  it('ignores a bare key with Ctrl, Alt, Meta or Shift held', async () => {
    const action = vi.fn();
    render(<Registers shortcuts={[{ key: ']', description: 'Next', action }]} />);
    await userEvent.keyboard('{Control>}]{/Control}');
    await userEvent.keyboard('{Alt>}]{/Alt}');
    await userEvent.keyboard('{Meta>}]{/Meta}');
    await userEvent.keyboard('{Shift>}]{/Shift}');
    expect(action).not.toHaveBeenCalled();
    await userEvent.keyboard(']');
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('ignores a bare key while a modal dialog is open, but not Ctrl plus a key', async () => {
    const bare = vi.fn();
    const combo = vi.fn();
    render(
      <>
        <Registers
          shortcuts={[
            { key: 'a', description: 'Add', action: bare },
            { key: 'k', ctrl: true, description: 'Search', action: combo },
          ]}
        />
        <div role="dialog" aria-modal="true" aria-label="Open dialog" />
      </>
    );
    await userEvent.keyboard('a');
    expect(bare).not.toHaveBeenCalled();
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(combo).toHaveBeenCalledTimes(1);
  });
});

describe('KeyboardShortcutsHelp', () => {
  it('opens on ?, lists registered shortcuts by group, and always lists search', async () => {
    render(
      <>
        <KeyboardShortcutsHelp />
        <Registers shortcuts={[{ key: ']', description: 'Next day', action: vi.fn(), category: 'Trip' }]} />
      </>
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.keyboard('?');
    const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(dialog).toHaveTextContent('Trip');
    expect(dialog).toHaveTextContent('Next day');
    // Listed although no search component is mounted in this test.
    expect(dialog).toHaveTextContent('Search and commands');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not open while typing a ? in a field', async () => {
    render(
      <>
        <KeyboardShortcutsHelp />
        <Registers shortcuts={[]} />
      </>
    );
    await userEvent.click(screen.getByLabelText('field'));
    await userEvent.keyboard('?');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('field')).toHaveValue('?');
  });
});
