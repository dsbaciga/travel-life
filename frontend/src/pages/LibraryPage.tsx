import { Link } from 'react-router';
import PageHeader from '../components/PageHeader';
import Icon, { type IconName } from '../components/ui/Icon';

interface LibraryEntry {
  path: string;
  label: string;
  description: string;
  icon: IconName;
}

/**
 * Everything that is a collection or a look back rather than a trip. The
 * desktop top bar lists the same destinations in its Library dropdown, in
 * this same order (see `navLinks` in Navbar.tsx; keep the two in step). On
 * mobile this page is the Library tab.
 */
const SECTIONS: Array<{ title: string; subtitle: string; entries: LibraryEntry[] }> = [
  {
    title: 'Atlas',
    subtitle: 'Memories, places, food, and travel stats across every trip',
    entries: [
      {
        path: '/places-visited',
        label: 'Places',
        description: 'Map of everywhere you have been',
        icon: 'place',
      },
      {
        path: '/albums',
        label: 'Albums',
        description: 'Photo albums across all trips',
        icon: 'album',
      },
      {
        path: '/food-log',
        label: 'Food log',
        description: 'Meals and restaurants worth remembering',
        icon: 'foodLog',
      },
      {
        path: '/travel-stats',
        label: 'Travel stats',
        description: 'Totals across all of your trips',
        icon: 'dashboard',
      },
      {
        path: '/year-in-review',
        label: 'Year in review',
        description: 'A summary of each year of travel',
        icon: 'star',
      },
    ],
  },
  {
    title: 'Toolkit',
    subtitle: 'Planning utilities, checklists, companions, and calendars',
    entries: [
      {
        path: '/checklists',
        label: 'Checklists',
        description: 'Countries, parks and custom lists',
        icon: 'checklist',
      },
      {
        path: '/companions',
        label: 'Companions',
        description: 'The people you travel with',
        icon: 'users',
      },
      {
        path: '/trip-calendar',
        label: 'Trip calendar',
        description: 'When you have travelled and when you will',
        icon: 'calendar',
      },
      {
        path: '/trip-series',
        label: 'Trip series',
        description: 'Trips grouped into a longer journey',
        icon: 'series',
      },
    ],
  },
];

export default function LibraryPage() {
  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-8">
        <PageHeader
          title="Library"
          subtitle="Your collections and planning tools, across every trip"
          size="compact"
          className="!mb-0"
        />
        {SECTIONS.map((section) => (
          <section key={section.title} className="space-y-3">
            <div>
              <h2 className="eyebrow text-slate dark:text-dusk-400">{section.title}</h2>
              <p className="text-sm text-slate dark:text-dusk-400">{section.subtitle}</p>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {section.entries.map((entry) => (
                <li key={entry.path}>
                  <Link
                    to={entry.path}
                    className="panel-tight focus-ring flex items-center gap-3 min-h-[64px] transition-colors hover:border-primary-300 dark:hover:border-dusk-500"
                  >
                    <span className="flex-none w-9 h-9 rounded-full flex items-center justify-center bg-primary-50 text-primary-700 dark:bg-gold/15 dark:text-gold">
                      <Icon name={entry.icon} size={20} />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-display text-base font-semibold text-charcoal dark:text-white">
                        {entry.label}
                      </span>
                      <span className="block text-sm text-slate dark:text-dusk-400 truncate">
                        {entry.description}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
