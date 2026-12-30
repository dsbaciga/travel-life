interface SkeletonProps {
  className?: string;
  animate?: boolean;
}

/**
 * Base skeleton element for loading states
 */
export function Skeleton({ className = '', animate = true }: SkeletonProps) {
  return (
    <div
      className={`bg-charcoal/[0.08] dark:bg-navy-700 rounded ${animate ? 'animate-pulse' : ''} ${className}`}
      aria-hidden="true"
    />
  );
}

/**
 * Skeleton placeholder for a text line
 */
export function SkeletonText({ width = 'w-full', className = '' }: { width?: string; className?: string }) {
  return <Skeleton className={`h-4 ${width} ${className}`} />;
}

/**
 * Skeleton placeholder for a title/heading
 */
export function SkeletonTitle({ width = 'w-1/2', className = '' }: { width?: string; className?: string }) {
  return <Skeleton className={`h-6 ${width} ${className}`} />;
}

interface SkeletonCardProps {
  hasImage?: boolean;
  lines?: number;
  className?: string;
}

/**
 * Skeleton card for trip/entity cards
 */
function SkeletonCard({ hasImage = false, lines = 3, className = '' }: SkeletonCardProps) {
  return (
    <div
      className={`bg-white/95 dark:bg-navy-800 rounded-2xl p-6 border border-charcoal/10 dark:border-dusk-700 shadow-sm ${className}`}
      aria-hidden="true"
    >
      {hasImage && (
        <Skeleton className="h-40 w-full rounded-lg mb-4" />
      )}
      <SkeletonTitle className="mb-4" />
      <div className="space-y-2">
        {Array.from({ length: lines }).map((_, i) => (
          <SkeletonText
            key={i}
            width={i === lines - 1 ? 'w-2/3' : 'w-full'}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Skeleton grid for multiple cards
 */
export function SkeletonGrid({
  count = 6,
  columns = 3,
  hasImage = false,
}: {
  count?: number;
  columns?: 1 | 2 | 3 | 4;
  hasImage?: boolean;
}) {
  const gridClasses = {
    1: 'grid-cols-1',
    2: 'grid-cols-1 md:grid-cols-2',
    3: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  };

  return (
    <div className={`grid ${gridClasses[columns]} gap-6`} role="status" aria-live="polite">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} hasImage={hasImage} />
      ))}
      <span className="sr-only">Loading content…</span>
    </div>
  );
}
