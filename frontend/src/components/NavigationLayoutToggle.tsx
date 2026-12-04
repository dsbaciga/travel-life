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
import SegmentedControl, { type SegmentedOption } from './ui/SegmentedControl';

interface NavigationLayoutToggleProps {
  className?: string;
  /** The layout actually on screen; defaults to the stored layout. */
  activeLayout?: NavigationLayout;
  /** Called with the chosen layout; defaults to saving it. */
  onSelect?: (layout: NavigationLayout) => void;
}

const OPTIONS: Array<SegmentedOption<NavigationLayout>> = [
  { value: 'chronicle', label: 'Chronicle', icon: 'route', title: 'The whole trip as one story, day by day, with a map' },
  { value: 'tabs', label: 'Tabs', icon: 'list', title: 'One section at a time, like Photos or Budget' },
  {
    value: 'sidebar',
    label: 'Sidebar',
    icon: 'menu',
    title: 'Sections listed down the left, on wide screens',
    hiddenBelow: 'md',
  },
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
    <SegmentedControl
      options={OPTIONS}
      value={shown}
      onChange={choose}
      ariaLabel="Trip layout"
      size="sm"
      className={className}
    />
  );
}
