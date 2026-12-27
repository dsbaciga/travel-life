import type { ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router';
import ContourBackdrop from './brand/ContourBackdrop';
import Icon, { type IconName } from './ui/Icon';

interface EmptyStateProps {
  /** An icon name (see `ui/Icon`) or a custom element. */
  icon?: IconName | ReactNode;
  message: string;
  subMessage?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
  className?: string;
}

/**
 * Reusable empty state component for when no items exist
 *
 * @example
 * ```tsx
 * // Basic usage
 * <EmptyState
 *   icon="activity"
 *   message="No activities yet"
 *   subMessage="Add activities to your trip"
 * />
 *
 * // With action button
 * <EmptyState
 *   icon="photo"
 *   message="No photos yet"
 *   subMessage="Upload your first photo"
 *   actionLabel="Upload photo"
 *   onAction={() => setShowUploadModal(true)}
 * />
 *
 * // With link action
 * <EmptyState
 *   icon="flight"
 *   message="No trips yet"
 *   actionLabel="Create your first trip"
 *   actionHref="/trips/new"
 * />
 * ```
 */
export default function EmptyState({
  icon,
  message,
  subMessage,
  actionLabel,
  onAction,
  actionHref,
  className = '',
}: EmptyStateProps) {
  const inRouter = useInRouterContext();

  const ActionButton = () => {
    if (!actionLabel) return null;

    const buttonClasses = 'btn btn-primary inline-flex items-center justify-center';

    if (actionHref) {
      if (inRouter && actionHref.startsWith('/')) {
        return (
          <Link to={actionHref} className={buttonClasses}>
            {actionLabel}
          </Link>
        );
      }
      return (
        <a href={actionHref} className={buttonClasses}>
          {actionLabel}
        </a>
      );
    }

    if (onAction) {
      return (
        <button type="button" onClick={onAction} className={buttonClasses}>
          {actionLabel}
        </button>
      );
    }

    return null;
  };

  return (
    <div
      className={`relative overflow-hidden text-center py-12 px-6 bg-white dark:bg-navy-800 rounded-xl border border-dashed border-primary-500/20 dark:border-navy-700 ${className}`}
      role="status"
    >
      <ContourBackdrop seed={message} />
      {icon && (
        <div
          className="relative mb-4 mx-auto w-14 h-14 rounded-xl bg-primary-50 dark:bg-navy-700/80 flex items-center justify-center text-primary-600 dark:text-gold"
          aria-hidden="true"
        >
          {typeof icon === 'string' ? (
            <Icon name={icon as IconName} size={28} />
          ) : (
            icon
          )}
        </div>
      )}
      <p className="relative text-lg font-display font-bold text-charcoal dark:text-white mb-1.5">
        {message}
      </p>
      {subMessage && (
        <p className="relative text-sm text-slate dark:text-dusk-400 font-body max-w-md mx-auto">
          {subMessage}
        </p>
      )}
      {actionLabel && (actionHref || onAction) && (
        <div className="relative mt-5">
          <ActionButton />
        </div>
      )}
    </div>
  );
}

/**
 * Compact empty state for inline use
 */
EmptyState.Compact = function CompactEmptyState({
  icon,
  message,
  className = '',
}: Pick<EmptyStateProps, 'icon' | 'message' | 'className'>) {
  return (
    <div
      className={`flex items-center justify-center gap-3 py-6 px-4 text-slate dark:text-warm-gray/70 ${className}`}
      role="status"
    >
      {icon && (
        <span aria-hidden="true">
          {typeof icon === 'string' ? <Icon name={icon as IconName} size={24} /> : icon}
        </span>
      )}
      <span className="font-body">{message}</span>
    </div>
  );
};

/**
 * SVG Illustrations for common empty states
 */

// eslint-disable-next-line react-refresh/only-export-components
export const EmptyIllustrations = {
  NoTrips: () => (
    <Icon name="globe" size={96} className="mx-auto mb-4 text-primary-300 dark:text-gold/50" />
  ),

  NoPhotos: () => (
    <Icon name="photo" size={96} className="mx-auto mb-4 text-primary-300 dark:text-gold/50" />
  ),

  NoActivities: () => (
    <Icon name="checklist" size={96} className="mx-auto mb-4 text-primary-300 dark:text-gold/50" />
  ),

  NoTransportation: () => (
    <Icon name="navigate" size={96} className="mx-auto mb-4 text-primary-300 dark:text-gold/50" />
  ),

  NoLodging: () => (
    <Icon name="home" size={96} className="mx-auto mb-4 text-primary-300 dark:text-gold/50" />
  ),

  NoJournalEntries: () => (
    <Icon name="journal" size={96} className="mx-auto mb-4 text-primary-300 dark:text-gold/50" />
  ),

  NoCompanions: () => (
    <Icon name="users" size={96} className="mx-auto mb-4 text-primary-300 dark:text-gold/50" />
  ),

  NoTags: () => (
    <Icon name="tag" size={96} className="mx-auto mb-4 text-primary-300 dark:text-gold/50" />
  ),

  NoLocations: () => (
    <Icon name="place" size={96} className="mx-auto mb-4 text-primary-300 dark:text-gold/50" />
  ),
};
