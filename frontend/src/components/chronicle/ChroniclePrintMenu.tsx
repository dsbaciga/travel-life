import { useEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon';

export type ChroniclePrintScope = 'day' | 'trip';

interface ChroniclePrintMenuProps {
  /** Which day "This day" prints, e.g. "Day 3". */
  dayLabel: string;
  onPrint: (scope: ChroniclePrintScope) => void;
}

/**
 * The toolbar's Print button: a simple disclosure with two choices, this day or the whole trip.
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

  const choose = (scope: ChroniclePrintScope) => {
    setOpen(false);
    onPrint(scope);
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
        Print
      </button>
      {open && (
        <div className="absolute left-0 z-30 mt-1 w-48 overflow-hidden rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 shadow-lg">
          <button type="button" onClick={() => choose('day')} className={itemClass}>
            This day ({dayLabel})
          </button>
          <button type="button" onClick={() => choose('trip')} className={itemClass}>
            Whole trip
          </button>
        </div>
      )}
    </div>
  );
}
