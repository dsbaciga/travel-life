/**
 * Keyboard Shortcuts Help Modal
 *
 * Displays all available keyboard shortcuts in a modal.
 * Triggered by pressing `?` key.
 */

import { useEffect, useId, useRef } from 'react';
import { useKeyboardShortcuts, getShortcutDisplay } from '../hooks/useKeyboardShortcuts';
import type { KeyboardShortcut } from '../hooks/useKeyboardShortcuts';
import Icon from './ui/Icon';

export default function KeyboardShortcutsHelp() {
  const { showHelp } = useKeyboardShortcuts();
  return showHelp ? <ShortcutsDialog /> : null;
}

/** Selector for what Tab can reach inside the dialog. */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function ShortcutsDialog() {
  const { setShowHelp, shortcuts } = useKeyboardShortcuts();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  // Focus moves into the dialog on open and back to where it was on close (Esc is handled by the shortcut registry).
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    return () => {
      if (opener && opener.isConnected) opener.focus();
    };
  }, []);

  // Tab stays inside the dialog.
  const trapTab = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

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
    <div
      className="fixed inset-0 bg-black/50 z-[80] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={() => setShowHelp(false)}
      onKeyDown={trapTab}
    >
      <div
        ref={dialogRef}
        className="bg-white dark:bg-navy-800 rounded-2xl shadow-xl border border-charcoal/10 dark:border-dusk-700 max-w-2xl w-full max-h-[80vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 bg-white dark:bg-navy-800 border-b border-gray-200 dark:border-dusk-700 p-6 rounded-t-2xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 id={titleId} className="text-2xl font-display font-bold text-gray-900 dark:text-white">
                Keyboard shortcuts
              </h2>
              <p className="text-sm text-gray-600 dark:text-dusk-400 mt-1">
                Keys that work on this page.
              </p>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={() => setShowHelp(false)}
              className="min-w-[44px] min-h-[44px] p-2 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-dusk-700 rounded-lg transition-colors"
              aria-label="Close"
            >
              <Icon name="close" size={24} className="text-gray-500 dark:text-dusk-400" />
            </button>
          </div>
        </div>

        {/* Shortcuts List */}
        <div className="p-6 space-y-6">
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

        {/* Footer */}
        <div className="sticky bottom-0 bg-gray-50 dark:bg-dusk-700/50 border-t border-gray-200 dark:border-dusk-700 p-4 rounded-b-2xl">
          <p className="text-xs text-center text-gray-600 dark:text-dusk-400">
            Press <kbd className="px-2 py-1 bg-white dark:bg-dusk-800 border border-gray-300 dark:border-dusk-600 rounded text-xs font-mono">?</kbd> anytime to show this help,{' '}
            <kbd className="px-2 py-1 bg-white dark:bg-dusk-800 border border-gray-300 dark:border-dusk-600 rounded text-xs font-mono">Esc</kbd> to close
          </p>
        </div>
      </div>
    </div>
  );
}
