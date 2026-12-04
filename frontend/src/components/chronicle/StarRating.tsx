import { useId, type KeyboardEvent } from 'react';
import Icon from '../ui/Icon';

interface StarRatingProps {
  /** 1 to `max`; 0 means no rating yet. */
  value: number;
  onChange: (value: number) => void;
  max?: number;
  /** Names the group for screen readers. */
  label?: string;
  /** Id of a visible label that names the group; used instead of `label` when given. */
  labelledBy?: string;
  disabled?: boolean;
  className?: string;
}

/** A rating as read-only stars, named for screen readers ("4 of 5 stars"). */
export function StarRatingDisplay({ value, max = 5, className = '' }: { value: number; max?: number; className?: string }) {
  const stars = Array.from({ length: max }, (_, index) => index + 1);
  return (
    <span
      role="img"
      aria-label={`${value} of ${max} stars`}
      className={`inline-flex items-center text-primary-700 dark:text-gold ${className}`}
    >
      {stars.map((star) => (
        <Icon key={star} name={star <= value ? 'starFilled' : 'star'} size={14} />
      ))}
    </span>
  );
}

/**
 * A row of stars with radio-group semantics: one tab stop, arrow keys move the rating, and each
 * star is named ("3 stars"). Used by the Inspector and the Add to Day composer.
 */
export default function StarRating({
  value,
  onChange,
  max = 5,
  label = 'Rating',
  labelledBy,
  disabled = false,
  className = '',
}: StarRatingProps) {
  const uid = useId();
  const stars = Array.from({ length: max }, (_, index) => index + 1);
  // With no rating yet the first star is the tab stop.
  const tabStop = value >= 1 ? value : 1;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(max, (value || 0) + 1);
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = Math.max(1, (value || 2) - 1);
    if (next === null) return;
    event.preventDefault();
    onChange(next);
    document.getElementById(`${uid}-star-${next}`)?.focus();
  };

  return (
    <div role="radiogroup" aria-label={labelledBy ? undefined : label} aria-labelledby={labelledBy} className={`flex items-center gap-0.5 ${className}`}>
      {stars.map((star) => {
        const filled = star <= value;
        return (
          <button
            key={star}
            id={`${uid}-star-${star}`}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
            tabIndex={star === tabStop ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(star)}
            onKeyDown={handleKeyDown}
            className={`min-h-[40px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50 ${
              filled
                ? 'text-primary-600 dark:text-gold'
                : 'text-gray-300 dark:text-dusk-600 hover:text-primary-500 dark:hover:text-gold'
            }`}
          >
            <Icon name={filled ? 'starFilled' : 'star'} size={24} />
          </button>
        );
      })}
    </div>
  );
}
