/**
 * SegmentedControl: the one switch for "pick one of a few views".
 *
 * - `variant="toggle"` (default): a radio group. Use it for a setting or a view mode.
 * - `variant="tabs"`: a tablist. Use it to switch panels; give each panel
 *   `id={segmentedPanelId(idBase, value)}`, `role="tabpanel"` and
 *   `aria-labelledby={segmentedTabId(idBase, value)}`.
 *
 * - `look="underline"`: no box, an underlined active segment. For the page's main view switch,
 *   so it does not read as one more setting beside the boxed controls.
 *
 * The active segment is tinted (gold text on a gold wash), never a solid fill: solid gold is for
 * the one primary action on a screen. Arrow keys, Home and End move between segments.
 * A `fullWidth` control wider than its container scrolls sideways, and keeps the active segment in
 * view when it changes and on first render.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import Icon, { type IconName } from './Icon';
import { segmentedPanelId, segmentedTabId } from './segmentedIds';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  /** Tooltip. */
  title?: string;
  /** Hide this segment below the given breakpoint. */
  hiddenBelow?: 'md';
  /** Show only the icon; `label` still names the segment for assistive tech. */
  iconOnly?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  /** Names the group for assistive tech. */
  ariaLabel: string;
  size?: 'sm' | 'md';
  /** Stretch to the container and share the width equally. */
  fullWidth?: boolean;
  variant?: 'toggle' | 'tabs';
  /** Prefix for tab and panel ids (`tabs` variant). Defaults to a generated id. */
  idBase?: string;
  className?: string;
  /**
   * For more options than fit: segments keep their natural width (never shrink into each other),
   * the control scrolls sideways and fades at an edge that has more behind it. Taller tap targets.
   */
  scrollable?: boolean;
  look?: 'boxed' | 'underline';
}

export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  fullWidth = false,
  variant = 'toggle',
  idBase,
  className = '',
  scrollable = false,
  look = 'boxed',
}: SegmentedControlProps<T>) {
  const generatedId = useId();
  const base = idBase ?? `seg${generatedId.replace(/:/g, '')}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const isTabs = variant === 'tabs';
  const underline = look === 'underline';
  // Which edges of a scrollable control have more behind them (drives the edge fades).
  const [moreBefore, setMoreBefore] = useState(false);
  const [moreAfter, setMoreAfter] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!scrollable || !root) return;
    const update = () => {
      setMoreBefore(root.scrollLeft > 1);
      setMoreAfter(root.scrollLeft + root.clientWidth < root.scrollWidth - 1);
    };
    update();
    root.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      root.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [scrollable, options.length]);

  // A control that scrolls sideways must not hide the active segment (e.g. landing on the last one).
  useEffect(() => {
    const root = rootRef.current;
    if (!root || root.scrollWidth <= root.clientWidth) return;
    const active = root.querySelector<HTMLElement>('button[data-segment][aria-checked="true"], button[data-segment][aria-selected="true"]');
    if (!active) return;
    const rootBox = root.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    if (box.left >= rootBox.left && box.right <= rootBox.right) return;
    root.scrollLeft += box.left - rootBox.left - (root.clientWidth - box.width) / 2;
    // Setting scrollLeft fires a scroll event in a browser, which refreshes the edge fades.
  }, [value]);

  const move = (event: KeyboardEvent<HTMLButtonElement>, current: T) => {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    // Segments hidden at this width cannot take focus, so they are skipped.
    const buttons = Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>('button[data-segment]') ?? []).filter(
      (el) => window.getComputedStyle(el).display !== 'none'
    );
    const values = buttons.map((el) => el.dataset.segment as T);
    const index = values.indexOf(current);
    if (index < 0) return;
    let nextIndex = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % values.length;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + values.length) % values.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = values.length - 1;
    const next = values[nextIndex];
    if (next === undefined) return;
    if (next !== value) onChange(next);
    buttons[nextIndex]?.focus();
  };

  const sizeClass = `${(size === 'sm' || underline) && !scrollable ? 'px-2.5' : 'px-3.5'} ${size === 'sm' ? 'text-xs' : 'text-sm'}`;

  const control = (
    <div
      ref={rootRef}
      role={isTabs ? 'tablist' : 'radiogroup'}
      aria-label={ariaLabel}
      className={`${fullWidth ? 'flex w-full overflow-x-auto' : 'inline-flex max-w-full'} ${
        scrollable ? 'scrollbar-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden' : ''
      } items-center ${
        underline ? 'gap-0.5' : 'gap-0.5 rounded-xl border border-gray-200 bg-cream p-0.5 dark:border-dusk-700 dark:bg-navy-900'
      } ${className}`}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role={isTabs ? 'tab' : 'radio'}
            id={isTabs ? segmentedTabId(base, option.value) : undefined}
            data-segment={option.value}
            {...(isTabs
              ? { 'aria-selected': active, 'aria-controls': segmentedPanelId(base, option.value) }
              : { 'aria-checked': active })}
            aria-label={option.iconOnly ? option.label : undefined}
            title={option.title}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => move(event, option.value)}
            className={`${option.hiddenBelow === 'md' ? 'hidden md:inline-flex' : 'inline-flex'} ${
              scrollable ? 'flex-none' : fullWidth ? 'flex-1' : ''
            } ${scrollable ? 'min-h-[44px]' : 'min-h-[36px]'} items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/60 dark:focus-visible:ring-gold/60 ${sizeClass} ${
              underline
                ? active
                  ? 'text-primary-700 shadow-[inset_0_-2px_0_currentColor] !rounded-none dark:text-gold'
                  : 'text-slate hover:text-charcoal dark:text-dusk-300 dark:hover:text-white'
                : active
                ? 'bg-primary-50 text-primary-700 shadow-sm dark:bg-gold/15 dark:text-gold'
                : 'text-slate hover:text-charcoal dark:text-dusk-300 dark:hover:text-white'
            }`}
          >
            {option.icon && <Icon name={option.icon} size={16} />}
            {!option.iconOnly && <span>{option.label}</span>}
          </button>
        );
      })}
    </div>
  );

  if (!scrollable) return control;
  return (
    <div className="relative">
      {control}
      {moreBefore && (
        <div
          aria-hidden="true"
          data-testid="segmented-fade-start"
          className="pointer-events-none absolute inset-y-px left-px w-6 rounded-l-xl bg-gradient-to-r from-cream to-transparent dark:from-navy-900"
        />
      )}
      {moreAfter && (
        <div
          aria-hidden="true"
          data-testid="segmented-fade-end"
          className="pointer-events-none absolute inset-y-px right-px w-6 rounded-r-xl bg-gradient-to-l from-cream to-transparent dark:from-navy-900"
        />
      )}
    </div>
  );
}
