/**
 * Keyboard Shortcuts Hook
 *
 * One app-wide registry of shortcuts. The help dialog (`?`) lists whatever is registered, so a
 * page registers its keys here and they show up there.
 *
 * Rules every shortcut gets:
 * - A bare key (no Ctrl, Cmd or Alt) never fires while focus is in an input, textarea, select or
 *   editable element, or while a modal dialog (`aria-modal`) is open.
 * - A key only matches when no other modifier is held, so browser and screen reader combinations
 *   are left alone.
 * - `when` lets a shortcut opt out for the current state; the key then behaves normally.
 *
 * Usage:
 * ```tsx
 * // A page's shortcuts, registered while it is mounted:
 * useRegisterShortcuts([
 *   { key: ']', description: 'Next day', action: goNext, category: 'Trip', when: () => hasNext },
 * ]);
 *
 * // Or one at a time:
 * const { registerShortcut } = useKeyboardShortcuts();
 * useEffect(() => registerShortcut({ key: 'k', ctrl: true, description: 'Search', action: open }), [registerShortcut]);
 * ```
 */

import { useEffect, useRef, useSyncExternalStore } from 'react';

export interface KeyboardShortcut {
  key: string;
  description: string;
  action: () => void;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean; // Cmd on Mac
  category?: 'Navigation' | 'Actions' | 'Editing' | 'General' | 'Trip';
  /**
   * Asked on every key press. When it returns false the shortcut does not match, so the key keeps
   * its normal behaviour (nothing is prevented). For shortcuts that only make sense in some states.
   */
  when?: () => boolean;
}

interface UseKeyboardShortcutsReturn {
  registerShortcut: (shortcut: KeyboardShortcut) => () => void;
  unregisterShortcut: (key: string) => void;
  showHelp: boolean;
  setShowHelp: (show: boolean) => void;
  shortcuts: KeyboardShortcut[];
}

// One registry for the whole app, so the help dialog sees what every other component registered and
// a key press runs a shortcut once however many components use the hook.
let registry: KeyboardShortcut[] = [];
let helpOpen = false;
const listeners = new Set<() => void>();
let hookUsers = 0;

function notify() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function addShortcut(shortcut: KeyboardShortcut): () => void {
  registry = [...registry, shortcut];
  notify();
  return () => {
    const next = registry.filter((s) => s !== shortcut);
    if (next.length !== registry.length) {
      registry = next;
      notify();
    }
  };
}

function setHelpOpen(open: boolean) {
  if (helpOpen === open) return;
  helpOpen = open;
  notify();
}

/** True when focus is somewhere text is typed, where single keys must stay ordinary typing. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
}

/** True while a modal dialog is on screen, which owns the keyboard. */
function isModalOpen(): boolean {
  return document.querySelector('[aria-modal="true"], dialog[open]') !== null;
}

function matches(s: KeyboardShortcut, event: KeyboardEvent): boolean {
  const keyMatch = s.key.toLowerCase() === event.key.toLowerCase();
  const ctrlMatch = s.ctrl ? event.ctrlKey || event.metaKey : !event.ctrlKey && !event.metaKey;
  const altMatch = s.alt ? event.altKey : !event.altKey;
  const shiftMatch = s.shift ? event.shiftKey : !event.shiftKey;
  const metaMatch = s.meta ? event.metaKey : !event.metaKey;
  return keyMatch && ctrlMatch && altMatch && shiftMatch && metaMatch;
}

function handleKeyDown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return;
  const typing = isTypingTarget(event.target);

  // Help dialog: `?` opens it (not while typing), Escape closes it.
  if (event.key === 'Escape' && helpOpen) {
    event.preventDefault();
    setHelpOpen(false);
    return;
  }
  if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey && !typing) {
    event.preventDefault();
    setHelpOpen(true);
    return;
  }

  const modal = isModalOpen();
  const shortcut = registry.find((s) => {
    if (!matches(s, event)) return false;
    const hasModifier = Boolean(s.ctrl || s.meta || s.alt);
    // A combination with Ctrl, Cmd or Alt cannot be typing. A bare key must not steal a typed
    // character, nor act on the page behind a dialog.
    if (!hasModifier && (typing || modal)) return false;
    return s.when ? s.when() : true;
  });

  if (shortcut) {
    event.preventDefault();
    shortcut.action();
  }
}

export function useKeyboardShortcuts(): UseKeyboardShortcutsReturn {
  const shortcuts = useSyncExternalStore(subscribe, () => registry);
  const showHelp = useSyncExternalStore(subscribe, () => helpOpen);

  // One window listener serves every user of the hook.
  useEffect(() => {
    if (hookUsers === 0) window.addEventListener('keydown', handleKeyDown);
    hookUsers += 1;
    return () => {
      hookUsers -= 1;
      if (hookUsers === 0) window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return {
    registerShortcut: addShortcut,
    unregisterShortcut: (key: string) => {
      const found = registry.find((s) => s.key === key);
      if (found) addShortcut(found)(); // removes this one entry
    },
    showHelp,
    setShowHelp: setHelpOpen,
    shortcuts,
  };
}

/**
 * Registers shortcuts for as long as the component is mounted. Actions and `when` checks may close
 * over fresh state on every render; the registration itself stays put.
 */
export function useRegisterShortcuts(shortcuts: KeyboardShortcut[]) {
  // Mounting this hook is what keeps the window listener alive.
  useKeyboardShortcuts();
  const latest = useRef(shortcuts);
  latest.current = shortcuts;
  const signature = shortcuts
    .map((s) => `${s.key}|${s.ctrl ? 1 : 0}${s.alt ? 1 : 0}${s.shift ? 1 : 0}${s.meta ? 1 : 0}|${s.description}|${s.category ?? ''}`)
    .join('\n');

  useEffect(() => {
    const cleanups = latest.current.map((shortcut, index) =>
      addShortcut({
        ...shortcut,
        action: () => latest.current[index]?.action(),
        when: shortcut.when ? () => latest.current[index]?.when?.() ?? false : undefined,
      })
    );
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [signature]);
}

/**
 * Hook for form-specific shortcuts (Escape to close)
 */
export function useFormShortcuts(onClose: () => void) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);
}

/**
 * Hook for photo gallery shortcuts (arrow keys for navigation)
 */
export function usePhotoGalleryShortcuts(
  currentIndex: number,
  totalPhotos: number,
  onNavigate: (index: number) => void,
  onClose?: () => void
) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          if (currentIndex > 0) {
            onNavigate(currentIndex - 1);
          }
          break;
        case 'ArrowRight':
          event.preventDefault();
          if (currentIndex < totalPhotos - 1) {
            onNavigate(currentIndex + 1);
          }
          break;
        case 'Escape':
          if (onClose) {
            event.preventDefault();
            onClose();
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, totalPhotos, onNavigate, onClose]);
}

/**
 * Get display string for shortcut
 */
export function getShortcutDisplay(shortcut: KeyboardShortcut): string {
  const parts: string[] = [];

  if (shortcut.ctrl) parts.push('Ctrl');
  if (shortcut.alt) parts.push('Alt');
  if (shortcut.shift) parts.push('Shift');
  if (shortcut.meta) parts.push('⌘'); // Cmd symbol

  const keyDisplay = shortcut.key.length === 1
    ? shortcut.key.toUpperCase()
    : shortcut.key.charAt(0).toUpperCase() + shortcut.key.slice(1);

  parts.push(keyDisplay);

  return parts.join(' + ');
}
