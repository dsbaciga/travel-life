/**
 * NavigationLayoutToggle Component
 *
 * A toggle button to switch between tab-based and sidebar navigation layouts.
 * Only shows on desktop screens where sidebar layout is practical.
 */

import { useNavigationStore, type NavigationLayout } from '../store/navigationStore';
import Icon, { type IconName } from './ui/Icon';

interface NavigationLayoutToggleProps {
  className?: string;
}

const OPTIONS: Array<{
  id: NavigationLayout;
  label: string;
  icon: IconName;
  desktopOnly?: boolean;
}> = [
  { id: 'chronicle', label: 'Chronicle', icon: 'route' },
  { id: 'tabs', label: 'Tabs', icon: 'list' },
  { id: 'sidebar', label: 'Sidebar', icon: 'menu', desktopOnly: true },
];

export default function NavigationLayoutToggle({
  className = '',
}: NavigationLayoutToggleProps) {
  const { layout, setLayout } = useNavigationStore();

  return (
    <div
      role="group"
      aria-label="Trip layout"
      className={`inline-flex items-center p-1 rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 shadow-sm ${className}`}
    >
      {OPTIONS.map((opt) => {
        const active = layout === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setLayout(opt.id)}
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
