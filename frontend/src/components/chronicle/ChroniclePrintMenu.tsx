import { useEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon';

export type ChroniclePrintScope = 'day' | 'trip';

interface ChroniclePrintMenuProps {
  /** Which day "This day" prints, e.g. "Day 3". */
  dayLabel: string;
  /** `withMaps` is only passed (as true) by the "with maps" choices. */
  onPrint: (scope: ChroniclePrintScope, withMaps?: boolean) => void;
}

/**
 * The toolbar's Print button: a simple disclosure with this day or the whole trip, each plain or
 * with a map for every day.
 * Plain buttons in tab order; Esc closes it and returns focus to the Print button.
 */
export default function ChroniclePrintMenu({ dayLabel, onPrint }: ChroniclePrintMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (scope: ChroniclePrintScope, withMaps = false) => {
    setOpen(false);
    if (withMaps) onPrint(scope, true);
    else onPrint(scope);
  };

  const itemClass =
    'focus-ring w-full text-left px-3 py-2 min-h-[40px] text-sm font-semibold text-charcoal dark:text-white hover:bg-cream dark:hover:bg-navy-900';

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="btn-ghost-sm"
      >
        <Icon name="print" size={16} />
        <span className="max-sm:sr-only">Print</span>
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-56 overflow-hidden rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 shadow-lg">
          <button type="button" onClick={() => choose('day')} className={itemClass}>
            This day ({dayLabel})
          </button>
          <button type="button" onClick={() => choose('trip')} className={itemClass}>
            Whole trip
          </button>
          <div className="border-t border-gray-100 dark:border-dusk-700" role="presentation" />
          <button type="button" onClick={() => choose('day', true)} className={itemClass}>
            This day with maps ({dayLabel})
          </button>
          <button type="button" onClick={() => choose('trip', true)} className={itemClass}>
            Whole trip with maps
          </button>
        </div>
      )}
    </div>
  );
}
