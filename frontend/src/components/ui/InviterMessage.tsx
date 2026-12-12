interface InviterMessageProps {
  /** What the inviter wrote. Shown as plain text, never as Markdown or links. */
  message: string;
  /** Who wrote it; null when the inviter is unknown. */
  inviterName: string | null;
}

/**
 * A message typed by whoever sent an invitation. Anyone can send one, so it is labelled as
 * unchecked and rendered as a React text node: no Markdown, no links.
 */
export default function InviterMessage({ message, inviterName }: InviterMessageProps) {
  return (
    <figure className="text-left rounded-xl border border-gray-200 dark:border-dusk-700 bg-cream dark:bg-navy-900 p-3">
      <figcaption className="text-xs text-slate dark:text-dusk-400 mb-1">
        {inviterName ? `Message written by ${inviterName}.` : 'Message written by the person who invited you.'} Travel Life did not check it.
      </figcaption>
      <blockquote className="text-sm text-charcoal dark:text-white whitespace-pre-wrap break-words">
        {message}
      </blockquote>
    </figure>
  );
}
