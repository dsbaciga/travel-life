import type { NavigationLayout } from '../store/navigationStore';

export interface TripLayoutOption {
  value: NavigationLayout;
  label: string;
  /** One plain line for Settings. */
  description: string;
}

/** The three ways to lay out a trip page, shared by Settings and the command palette. */
export const LAYOUT_OPTIONS: readonly TripLayoutOption[] = [
  {
    value: 'chronicle',
    label: 'Chronicle',
    description: 'Your trip as one scrolling story, a day at a time, with details beside it.',
  },
  {
    value: 'tabs',
    label: 'Tabs',
    description: 'Tabs along the top for the itinerary, places, photos, budget and the rest.',
  },
  {
    value: 'sidebar',
    label: 'Sidebar',
    description: 'The same sections in a menu down the side. Desktop only.',
  },
];
