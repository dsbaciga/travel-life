import { useEffect, useRef, useState } from 'react';

export type ChroniclePrintScope = 'day' | 'trip';

interface ChroniclePrintMenuProps {
  /** Which day "This day" prints, e.g. "Day 3". */
  dayLabel: string;
  onPrint: (scope: ChroniclePrintScope) => void;
}

/** The top bar's Print button: opens a two-choice menu, this day or the whole trip. */
export default function ChroniclePrintMenu({ dayLabel, onPrint }: ChroniclePrintMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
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
    'w-full text-left px-3 py-2 min-h-[40px] text-xs font-semibold text-charcoal dark:text-white hover:bg-cream dark:hover:bg-navy-900';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="btn btn-secondary text-xs py-2 px-3"
      >
        Print
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Print"
          className="absolute right-0 z-30 mt-1 w-44 overflow-hidden rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 shadow-lg"
        >
          <button type="button" role="menuitem" onClick={() => choose('day')} className={itemClass}>
            This day ({dayLabel})
          </button>
          <button type="button" role="menuitem" onClick={() => choose('trip')} className={itemClass}>
            Whole trip
          </button>
        </div>
      )}
    </div>
  );
}
