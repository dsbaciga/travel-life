import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { TripPhase } from '../../hooks/useTripPhase';
import Icon from '../ui/Icon';

interface ChroniclePhaseMenuProps {
  phase: TripPhase;
  /** The phase the trip's dates and status give. */
  defaultPhase: TripPhase;
  onChange: (phase: TripPhase) => void;
}

const PHASES: Array<{ value: TripPhase; label: string; hint: string }> = [
  { value: 'plan', label: 'Plan', hint: 'Unplanned items, pacing and deadlines' },
  { value: 'go', label: 'Go', hint: 'What is next, directions and quick notes' },
  { value: 'relive', label: 'Relive', hint: 'Memories, photos and your notes' },
];

/**
 * The trip page's Plan / Go / Relive control. The phase follows the trip's dates, so this is a
 * quiet override rather than one more switch: the button names the phase and is tinted while it
 * differs from the automatic one. Choosing the automatic phase drops the override.
 */
export default function ChroniclePhaseMenu({ phase, defaultPhase, onChange }: ChroniclePhaseMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const overridden = phase !== defaultPhase;
  const label = PHASES.find((p) => p.value === phase)?.label;

  // Right-aligned to the button; on a phone the button can sit mid-row, so keep the panel on screen.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    const { left } = panel.getBoundingClientRect();
    if (left < 8) panel.style.right = `${left - 8}px`;
  }, [open]);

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

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Trip view: ${label}`}
        className={`btn-ghost-sm max-sm:!px-2.5 ${
          overridden
            ? '!border-primary-500/50 !bg-primary-50 !text-primary-700 dark:!border-gold/40 dark:!bg-gold/15 dark:!text-gold'
            : ''
        }`}
      >
        {label}
        <Icon name="expand" size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="group"
          aria-label="Trip view"
          className="absolute right-0 z-30 mt-1 w-64 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-lg dark:border-dusk-700 dark:bg-navy-800"
        >
          {PHASES.map((option) => {
            const active = option.value === phase;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                  onChange(option.value);
                }}
                className="focus-ring flex min-h-[44px] w-full items-start gap-2 px-3 py-2 text-left hover:bg-cream dark:hover:bg-navy-900"
              >
                <Icon
                  name="check"
                  size={16}
                  className={`mt-0.5 flex-shrink-0 text-primary-600 dark:text-gold ${active ? '' : 'invisible'}`}
                />
                <span className="min-w-0">
                  <span className="text-sm font-semibold text-charcoal dark:text-white">{option.label}</span>
                  {option.value === defaultPhase && (
                    <span className="ml-2 text-xs text-slate dark:text-dusk-400">From the trip&apos;s dates</span>
                  )}
                  <span className="block text-xs text-slate dark:text-dusk-400">{option.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
