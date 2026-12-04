import { Link } from 'react-router';
import Icon from './ui/Icon';

/**
 * The "← Library" link at the top left of every page reached from Library.
 * Pages built on `PageHeader` pass `LIBRARY_BACK_LINK` to its `backLink`
 * prop instead; both render the same link.
 */
export const LIBRARY_BACK_LINK = { label: '← Library', href: '/library' } as const;

export default function LibraryBackLink({ className = '' }: { className?: string }) {
  return (
    <Link
      to={LIBRARY_BACK_LINK.href}
      className={`text-primary-600 dark:text-gold hover:text-primary-800 dark:hover:text-gold/80 mb-2 inline-flex items-center min-h-[44px] ${className}`}
    >
      <Icon name="back" size={16} className="mr-1" />
      {LIBRARY_BACK_LINK.label.replace(/^←\s*/, '')}
    </Link>
  );
}
