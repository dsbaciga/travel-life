import { useState } from 'react';
import Icon from '../ui/Icon';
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
  { id: 'food', label: 'Food' },
  { id: 'journal', label: 'Journal' },
  { id: 'money', label: 'Expenses' },
];

function countForLens(blocks: ChronicleBlock[], lens: ChronicleLens): number {
  if (lens === 'all') return blocks.length;
  if (lens === 'money') return blocks.filter((b) => (b.cost ?? 0) > 0).length;
  return blocks.filter((b) => b.lens === lens).length;
}

/**
 * Responsive block-type filter for the Chronicle stream.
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
            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 flex items-center justify-between text-xs font-semibold text-charcoal dark:text-white"
          >
            <span className="flex items-center gap-2">
              <span className="text-slate dark:text-dusk-400 font-medium">Filter:</span>
              <span className="text-primary-600 dark:text-gold">{activeOption.label}</span>
              <span className="px-2 py-0.5 rounded-full bg-cream dark:bg-navy-900 border border-gray-200 dark:border-dusk-700 text-slate dark:text-dusk-300 tabular-nums">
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
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 text-xs font-semibold text-slate dark:text-dusk-300 hover:text-charcoal dark:hover:text-white"
            >
              Reset
            </button>
          )}
        </div>

        {mobileOpen && (
          <div
            role="group"
            aria-label="Filter stream by block type"
            className="grid grid-cols-2 gap-2 p-2.5 rounded-xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900"
          >
            {LENS_OPTIONS.map((opt) => {
              const selected = opt.id === activeLens;
              const count = countForLens(blocks, opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => selectLens(opt.id)}
                  aria-pressed={selected}
                  className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between transition-colors ${
                    selected
                      ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900 border-primary-600 dark:border-gold'
                      : 'bg-white dark:bg-navy-800 text-charcoal dark:text-warm-gray border-gray-200 dark:border-dusk-700 hover:border-primary-400 dark:hover:border-gold/50'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span className="tabular-nums opacity-80">{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop: Wrap-safe pills with live counts */}
      <div
        role="group"
        aria-label="Filter stream by block type"
        className="hidden md:flex flex-wrap gap-1.5"
      >
        {LENS_OPTIONS.map((opt) => {
          const selected = opt.id === activeLens;
          const count = countForLens(blocks, opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              aria-pressed={selected}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                selected
                  ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900 border-primary-600 dark:border-gold'
                  : 'bg-white dark:bg-navy-800 text-slate dark:text-dusk-300 border-gray-200 dark:border-dusk-700 hover:text-charcoal dark:hover:text-white hover:border-primary-300 dark:hover:border-dusk-500'
              }`}
            >
              <span>{opt.label}</span>
              <span className="tabular-nums opacity-75">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
