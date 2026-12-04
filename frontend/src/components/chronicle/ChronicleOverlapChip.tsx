import Icon from '../ui/Icon';

/** A small warning on a block whose time overlaps another block the same day. */
export default function ChronicleOverlapChip({ with: others }: { with: string[] | undefined }) {
  if (!others || others.length === 0) return null;
  const label = `Overlaps with ${others.join(', ')}`;
  return (
    <span
      title={label}
      aria-label={label}
      data-testid="chronicle-overlap-chip"
      className="inline-flex items-center gap-1 rounded-full border border-amber-300/60 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-900/20 dark:text-amber-300"
    >
      <Icon name="alert" size={14} />
      Overlap
    </span>
  );
}
