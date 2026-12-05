import { useId, type ReactNode } from 'react';

interface SettingsPanelStatus {
  label: string;
  tone: 'on' | 'off' | 'warning';
}

interface SettingsPanelProps {
  title: string;
  description?: string;
  /** A small non-interactive pill, such as "Connected" or "Not set up" */
  status?: SettingsPanelStatus;
  /** Controls on the right of the header */
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  headingLevel?: 2 | 3;
  id?: string;
}

const STATUS_CLASSES: Record<SettingsPanelStatus['tone'], string> = {
  on: 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-200',
  off: 'bg-gray-100 text-slate dark:bg-dusk-700 dark:text-dusk-300',
  warning: 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200',
};

/** One titled group of settings, drawn as a flat `.panel`. */
export default function SettingsPanel({
  title,
  description,
  status,
  actions,
  children,
  className = '',
  headingLevel = 2,
  id,
}: SettingsPanelProps) {
  const headingId = useId();
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  return (
    <section id={id} aria-labelledby={headingId} className={`panel ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Heading id={headingId} className="font-display text-lg font-semibold text-charcoal dark:text-white">
            {title}
          </Heading>
          {description && <p className="text-sm text-slate dark:text-dusk-400">{description}</p>}
        </div>
        {(status || actions) && (
          <div className="flex flex-shrink-0 items-center gap-2">
            {status && (
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_CLASSES[status.tone]}`}>
                {status.label}
              </span>
            )}
            {actions}
          </div>
        )}
      </div>
      {children !== undefined && children !== null && <div className="mt-4">{children}</div>}
    </section>
  );
}
