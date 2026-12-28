import { useState } from 'react';
import Icon from '../ui/Icon';
import { useShowBudget } from '../../hooks/useShowBudget';
import type { ChronicleBlock, ChronicleLens } from '../../utils/dayChronicle';

interface ChronicleLensFilterProps {
  blocks: ChronicleBlock[];
  activeLens: ChronicleLens;
  onChange: (lens: ChronicleLens) => void;
}

const LENS_OPTIONS: Array<{ id: ChronicleLens; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'logistics', label: 'Logistics' },
  { id: 'activity', label: 'Activities' },
  { id: 'food', label: 'Meals' },
  { id: 'journal', label: 'Journal' },
  { id: 'money', label: 'Expenses' },
  { id: 'custom', label: 'Custom' },
];

function countForLens(blocks: ChronicleBlock[], lens: ChronicleLens): number {
  if (lens === 'all') return blocks.length;
  if (lens === 'money') return blocks.filter((b) => (b.cost ?? 0) > 0).length;
  if (lens === 'custom') return blocks.filter((b) => b.entityType === 'custom').length;
  return blocks.filter((b) => b.lens === lens).length;
}

/**
 * Responsive kind filter for the Chronicle stream.
 *
 * - Desktop (`md+`): wrap-safe pill row with live item counts.
 * - Mobile (`< md`): compact full-width trigger pill + 1-tap Reset that expands
 *   into a clean 2-column grid (no horizontal off-screen clipping).
 */
export default function ChronicleLensFilter({
  blocks,
  activeLens,
  onChange,
}: ChronicleLensFilterProps) {
  const showCosts = useShowBudget();
  const options = LENS_OPTIONS.filter((opt) => showCosts || opt.id !== 'money');
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeOption = LENS_OPTIONS.find((opt) => opt.id === activeLens) ?? LENS_OPTIONS[0];
  const activeCount = countForLens(blocks, activeOption.id);

  const selectLens = (lens: ChronicleLens) => {
    onChange(lens);
    setMobileOpen(false);
  };

  return (
    <div>
      {/* Mobile: Compact trigger pill + expandable 2-column grid */}
      <div className="md:hidden space-y-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            aria-expanded={mobileOpen}
            className="focus-ring flex min-h-[44px] flex-1 items-center justify-between rounded-full border border-gray-200 bg-white px-3.5 py-2 text-sm font-semibold text-charcoal dark:border-dusk-700 dark:bg-navy-800 dark:text-white"
          >
            <span className="flex items-center gap-2">
              <span className="text-slate dark:text-dusk-400 font-medium">Filter:</span>
              <span className="text-primary-600 dark:text-gold">{activeOption.label}</span>
              <span className="rounded-full border border-gray-200 bg-cream px-2 py-0.5 text-xs tabular-nums text-slate dark:border-dusk-700 dark:bg-navy-900 dark:text-dusk-300">
                {activeCount}
              </span>
            </span>
            <Icon
              name={mobileOpen ? 'collapse' : 'expand'}
              size={16}
              className="text-slate dark:text-dusk-400"
            />
          </button>

          {activeLens !== 'all' && (
            <button
              type="button"
              onClick={() => selectLens('all')}
              className="chip min-h-[44px] px-3.5"
            >
              Reset
            </button>
          )}
        </div>

        {mobileOpen && (
          <div
            role="group"
            aria-label="Filter by kind"
            className="grid grid-cols-2 gap-2 rounded-2xl border border-gray-200 bg-cream p-2.5 dark:border-dusk-700 dark:bg-navy-900"
          >
            {options.map((opt) => {
              const selected = opt.id === activeLens;
              const count = countForLens(blocks, opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => selectLens(opt.id)}
                  aria-pressed={selected}
                  className={`chip min-h-[44px] justify-between ${selected ? 'chip-active' : ''}`}
                >
                  <span>{opt.label}</span>
                  <span className="tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop: Wrap-safe pills with live counts */}
      <div
        role="group"
        aria-label="Filter by kind"
        className="hidden md:flex flex-wrap gap-1.5"
      >
        {options.map((opt) => {
          const selected = opt.id === activeLens;
          const count = countForLens(blocks, opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              aria-pressed={selected}
              className={`chip ${selected ? 'chip-active' : ''}`}
            >
              <span>{opt.label}</span>
              <span className="tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
