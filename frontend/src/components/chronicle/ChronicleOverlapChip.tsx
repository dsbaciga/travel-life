/** A small warning on a block whose time overlaps another block the same day. */
export default function ChronicleOverlapChip({ with: others }: { with: string[] | undefined }) {
  if (!others || others.length === 0) return null;
  const label = `Overlaps with ${others.join(', ')}`;
  return (
    <span
      title={label}
      aria-label={label}
      data-testid="chronicle-overlap-chip"
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 border border-amber-300/60 dark:border-amber-700/60"
    >
      <span aria-hidden="true">!</span>
      Overlap
    </span>
  );
}
