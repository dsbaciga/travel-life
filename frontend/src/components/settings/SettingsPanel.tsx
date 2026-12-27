import { useContext, useId, useState, type ReactNode } from 'react';
import Icon from '../ui/Icon';
import { SettingsPanelCollapsibleContext } from './settingsPanelContext';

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
  /**
   * Draw the panel as a row that opens on click: the title and status stay visible, the description
   * and children show when open. Defaults to the nearest `SettingsPanelCollapsibleContext`.
   */
  collapsible?: boolean;
  /** Whether a collapsible panel starts open. */
  defaultOpen?: boolean;
  /** From `lg`, put the title and description in a left column and the controls in a right one. */
  split?: boolean;
}

const STATUS_CLASSES: Record<SettingsPanelStatus['tone'], string> = {
  on: 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-200',
  off: 'bg-gray-100 text-slate dark:bg-dusk-700 dark:text-dusk-300',
  warning: 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200',
};

const HEADING_CLASSES = 'font-display text-lg font-semibold text-charcoal dark:text-white';

function StatusPill({ status }: { status: SettingsPanelStatus }) {
  return (
    <span className={`flex-shrink-0 rounded-full px-2.5 py-0.5 font-body text-xs font-semibold ${STATUS_CLASSES[status.tone]}`}>
      {status.label}
    </span>
  );
}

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
  collapsible,
  defaultOpen = false,
  split = false,
}: SettingsPanelProps) {
  const headingId = useId();
  const bodyId = useId();
  const collapsibleFromContext = useContext(SettingsPanelCollapsibleContext);
  const isCollapsible = collapsible ?? collapsibleFromContext;
  const [open, setOpen] = useState(defaultOpen);
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const hasChildren = children !== undefined && children !== null;

  if (isCollapsible) {
    return (
      <section id={id} aria-labelledby={headingId} className={`panel ${className}`}>
        <div className="flex items-center gap-2">
          <Heading id={headingId} className={`min-w-0 flex-1 ${HEADING_CLASSES}`}>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={() => setOpen((prev) => !prev)}
              className="focus-ring -m-2 flex min-h-[44px] w-[calc(100%+1rem)] items-center gap-2 rounded-xl p-2 text-left"
            >
              <Icon
                name="chevronRight"
                size={20}
                className={`flex-shrink-0 text-slate transition-transform dark:text-dusk-400 ${open ? 'rotate-90' : ''}`}
              />
              <span className="min-w-0 flex-1 break-words">{title}</span>
              {status && <StatusPill status={status} />}
            </button>
          </Heading>
          {actions && <div className="flex flex-shrink-0 items-center gap-2">{actions}</div>}
        </div>
        {/* Kept mounted while closed so anything typed in a form survives closing the row. */}
        <div id={bodyId} hidden={!open} className="mt-3">
          {description && <p className="text-sm text-slate dark:text-dusk-400">{description}</p>}
          {hasChildren && <div className={description ? 'mt-4' : ''}>{children}</div>}
        </div>
      </section>
    );
  }

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={`panel ${split ? 'lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-8 lg:p-6' : ''} ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Heading id={headingId} className={HEADING_CLASSES}>
            {title}
          </Heading>
          {description && <p className={`text-sm text-slate dark:text-dusk-400 ${split ? 'mt-1' : ''}`}>{description}</p>}
        </div>
        {(status || actions) && (
          <div className="flex flex-shrink-0 items-center gap-2">
            {status && <StatusPill status={status} />}
            {actions}
          </div>
        )}
      </div>
      {hasChildren && <div className={`mt-4 ${split ? 'min-w-0 lg:mt-0' : ''}`}>{children}</div>}
    </section>
  );
}
