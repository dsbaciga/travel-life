/**
 * Keyboard Shortcuts Help Modal
 *
 * Displays all available keyboard shortcuts in a modal.
 * Triggered by pressing `?` key.
 */

import { useKeyboardShortcuts, getShortcutDisplay } from '../hooks/useKeyboardShortcuts';
import type { KeyboardShortcut } from '../hooks/useKeyboardShortcuts';
import Modal from './Modal';

export default function KeyboardShortcutsHelp() {
  const { showHelp } = useKeyboardShortcuts();
  return showHelp ? <ShortcutsDialog /> : null;
}

function ShortcutsDialog() {
  const { setShowHelp, shortcuts } = useKeyboardShortcuts();

  // Always listed, even when the component that registers them is not on screen.
  const builtInShortcuts: KeyboardShortcut[] = [
    {
      key: '?',
      description: 'Show keyboard shortcuts',
      action: () => {},
      category: 'General',
    },
    {
      key: 'Escape',
      description: 'Close dialogs and forms',
      action: () => {},
      category: 'Navigation',
    },
    {
      key: 'k',
      ctrl: true,
      description: 'Search and commands',
      action: () => {},
      category: 'Navigation',
    },
  ];

  // A registered shortcut replaces the built-in entry for the same keys.
  const sameKeys = (a: KeyboardShortcut, b: KeyboardShortcut) =>
    a.key.toLowerCase() === b.key.toLowerCase() && Boolean(a.ctrl) === Boolean(b.ctrl);
  const allShortcuts = [
    ...builtInShortcuts.filter((builtIn) => !shortcuts.some((s) => sameKeys(s, builtIn))),
    ...shortcuts,
  ];
  const categoryOrder = ['General', 'Navigation', 'Trip', 'Actions', 'Editing'];
  const categories = Array.from(new Set(allShortcuts.map((s) => s.category || 'General'))).sort(
    (a, b) => categoryOrder.indexOf(a) - categoryOrder.indexOf(b)
  );

  return (
    <Modal
      isOpen
      onClose={() => setShowHelp(false)}
      title="Keyboard shortcuts"
      maxWidth="2xl"
      footer={
        <p className="w-full text-xs text-center text-gray-600 dark:text-dusk-400">
          Press{' '}
          <kbd className="px-2 py-1 bg-white dark:bg-dusk-800 border border-gray-300 dark:border-dusk-600 rounded text-xs font-mono">
            ?
          </kbd>{' '}
          anytime to show this help,{' '}
          <kbd className="px-2 py-1 bg-white dark:bg-dusk-800 border border-gray-300 dark:border-dusk-600 rounded text-xs font-mono">
            Esc
          </kbd>{' '}
          to close
        </p>
      }
    >
      <p className="text-sm text-gray-600 dark:text-dusk-400 mb-5">
        Keys that work on this page.
      </p>
      <div className="space-y-6">
        {categories.map((category) => {
          const categoryShortcuts = allShortcuts.filter(
            (s) => (s.category || 'General') === category
          );

          if (categoryShortcuts.length === 0) return null;

          return (
            <div key={category}>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3 font-display">
                {category}
              </h3>
              <div className="space-y-2">
                {categoryShortcuts.map((shortcut, index) => (
                  <div
                    key={`${shortcut.key}-${index}`}
                    className="flex items-center justify-between p-3 bg-gray-50 dark:bg-dusk-700/50 rounded-lg"
                  >
                    <span className="text-sm text-gray-700 dark:text-dusk-300 font-body">
                      {shortcut.description}
                    </span>
                    <kbd className="px-3 py-1.5 bg-white dark:bg-dusk-800 border border-gray-300 dark:border-dusk-600 rounded-md text-sm font-mono font-semibold text-gray-900 dark:text-white shadow-sm">
                      {getShortcutDisplay(shortcut)}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
