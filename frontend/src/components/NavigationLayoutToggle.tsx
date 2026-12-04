/**
 * NavigationLayoutToggle Component
 *
 * Three-way switch between the Chronicle, Tabs and Sidebar trip layouts. The Sidebar
 * button only shows from the `md` breakpoint up.
 *
 * By default it shows and sets the stored layout. A parent can pass `activeLayout`
 * (what is really on screen, e.g. Tabs during a `?tab=` visit or on a phone with a
 * stored Sidebar layout) and `onSelect` (to also clear that override) instead.
 */

import { useNavigationStore, type NavigationLayout } from '../store/navigationStore';
import Icon, { type IconName } from './ui/Icon';

interface NavigationLayoutToggleProps {
  className?: string;
  /** The layout actually on screen; defaults to the stored layout. */
  activeLayout?: NavigationLayout;
  /** Called with the chosen layout; defaults to saving it. */
  onSelect?: (layout: NavigationLayout) => void;
}

const OPTIONS: Array<{
  id: NavigationLayout;
  label: string;
  icon: IconName;
  description: string;
  desktopOnly?: boolean;
}> = [
  { id: 'chronicle', label: 'Chronicle', icon: 'route', description: 'The whole trip as one story, day by day, with a map' },
  { id: 'tabs', label: 'Tabs', icon: 'list', description: 'One section at a time, like Photos or Budget' },
  { id: 'sidebar', label: 'Sidebar', icon: 'menu', description: 'Sections listed down the left, on wide screens', desktopOnly: true },
];

export default function NavigationLayoutToggle({
  className = '',
  activeLayout,
  onSelect,
}: NavigationLayoutToggleProps) {
  const { layout, setLayout } = useNavigationStore();
  const shown = activeLayout ?? layout;
  const choose = onSelect ?? setLayout;

  return (
    <div
      role="group"
      aria-label="Trip layout"
      className={`inline-flex items-center p-1 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 shadow-sm ${className}`}
    >
      {OPTIONS.map((opt) => {
        const active = shown === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => choose(opt.id)}
            title={opt.description}
            aria-pressed={active}
            className={`${opt.desktopOnly ? 'hidden md:inline-flex' : 'inline-flex'} items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors ${
              active
                ? 'bg-primary-600 dark:bg-gold text-white dark:text-navy-900 shadow-sm'
                : 'text-slate dark:text-dusk-300 hover:text-charcoal dark:hover:text-white'
            }`}
          >
            <Icon name={opt.icon} size={15} />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
