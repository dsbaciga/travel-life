import type { ReactNode } from 'react';
import Icon, { type IconName } from './Icon';

type NoticeTone = 'info' | 'warning' | 'success' | 'error';

interface NoticeProps {
  tone?: NoticeTone;
  /** Optional bold line above the content */
  title?: string;
  children?: ReactNode;
  className?: string;
  /** Overrides the default role (none for info and warning, status for success, alert for error) */
  role?: 'alert' | 'status' | 'note';
}

const TONES: Record<NoticeTone, { box: string; icon: IconName }> = {
  info: {
    // Neutral, not the primary tint: primary is gold here and would read as a warning.
    box: 'border-gray-200 bg-cream text-charcoal dark:border-dusk-700 dark:bg-navy-900 dark:text-warm-gray',
    icon: 'info',
  },
  warning: {
    box: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-400/30 dark:bg-amber-900/20 dark:text-amber-100',
    icon: 'alert',
  },
  success: {
    box: 'border-green-200 bg-green-50 text-green-900 dark:border-green-400/30 dark:bg-green-900/20 dark:text-green-100',
    icon: 'success',
  },
  error: {
    box: 'border-red-200 bg-red-50 text-red-900 dark:border-red-400/30 dark:bg-red-900/20 dark:text-red-100',
    icon: 'error',
  },
};

const DEFAULT_ROLE: Partial<Record<NoticeTone, 'alert' | 'status'>> = {
  success: 'status',
  error: 'alert',
};

/** A flat, tinted inline message for a page or panel. See STYLE_GUIDE "Workspace density". */
export default function Notice({ tone = 'info', title, children, className = '', role }: NoticeProps) {
  const { box, icon } = TONES[tone];
  return (
    <div
      role={role ?? DEFAULT_ROLE[tone]}
      className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${box} ${className}`}
    >
      <Icon name={icon} size={16} className={`mt-0.5 flex-shrink-0 ${tone === 'info' ? 'text-teal-700 dark:text-teal-300' : ''}`} />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}
