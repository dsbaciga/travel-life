import type { ReactNode } from 'react';
import SegmentedControl from '../ui/SegmentedControl';
import Icon from '../ui/Icon';
import { formatDateOnly } from '../../utils/timezone';
import { STICKY_TOP, type BrowseView, type MobileSurface, type PhoneOption } from './chronicleStreamUtils';
import type { ChronicleViewMode } from './ChronicleViewModeToggle';

interface ChronicleMobileViewSwitchProps {
  isDaysView: boolean;
  activeView: BrowseView;
  mobileSurface: MobileSurface;
  phaseSurfaceLabel: string;
  showBudget: boolean;
  onSelectOption: (option: PhoneOption) => void;
}

export function ChronicleMobileViewSwitch({
  isDaysView,
  activeView,
  mobileSurface,
  phaseSurfaceLabel,
  showBudget,
  onSelectOption,
}: ChronicleMobileViewSwitchProps) {
  return (
    <div className="lg:hidden">
      {/* Seven options do not fit across 375px, so this control scrolls sideways (see SegmentedControl) */}
      <SegmentedControl
        ariaLabel="Show on this screen"
        size="sm"
        fullWidth
        scrollable
        value={(isDaysView ? (mobileSurface === 'stream' ? 'days' : mobileSurface) : activeView) as PhoneOption}
        onChange={onSelectOption}
        options={(
          [
            { value: 'days', label: 'Days' },
            { value: 'places', label: 'Places' },
            { value: 'photos', label: 'Photos' },
            { value: 'budget', label: 'Budget' },
            { value: 'essentials', label: 'Essentials' },
            { value: 'phase', label: phaseSurfaceLabel },
            { value: 'map', label: 'Map' },
          ] as Array<{ value: PhoneOption; label: string }>
        ).filter((option) => showBudget || option.value !== 'budget')}
      />
    </div>
  );
}

interface ChronicleMobileDayBarProps {
  isFullWidthView: boolean;
  isDaysView: boolean;
  isDesktop: boolean;
  shownMode: ChronicleViewMode;
  days: string[];
  activeDayIndex: number;
  selectedDay: string;
  dayCountLabel: string;
  canJumpToToday: boolean;
  todayKey: string | null;
  onRequestDay: (day: string) => void;
  onOpenDayPicker: () => void;
  onJumpToToday: (todayKey: string) => void;
  addButton: ReactNode;
}

export function ChronicleMobileDayBar({
  isFullWidthView,
  isDaysView,
  isDesktop,
  shownMode,
  days,
  activeDayIndex,
  selectedDay,
  dayCountLabel,
  canJumpToToday,
  todayKey,
  onRequestDay,
  onOpenDayPicker,
  onJumpToToday,
  addButton,
}: ChronicleMobileDayBarProps) {
  return (
    <div
      className={`sticky z-20 -mx-1 items-center gap-2 bg-cream/95 px-1 py-2 backdrop-blur dark:bg-navy-900/95 lg:hidden ${STICKY_TOP} ${
        isFullWidthView ? 'hidden' : 'flex'
      }`}
    >
      {days.length > 0 && isDaysView && shownMode === 'day' && (
        <div className="panel-tight flex min-w-0 flex-1 items-center justify-between gap-1 !p-1.5">
          <button
            type="button"
            disabled={activeDayIndex <= 0}
            onClick={() => onRequestDay(days[Math.max(0, activeDayIndex - 1)])}
            className="btn-ghost-sm min-w-[44px] !px-2"
            aria-label="Previous day"
          >
            <Icon name="chevronLeft" size={20} />
          </button>
          <button
            type="button"
            onClick={onOpenDayPicker}
            aria-haspopup="dialog"
            className="focus-ring min-w-0 flex-1 rounded-lg px-1 text-center"
          >
            <div className="truncate text-sm font-semibold text-charcoal dark:text-white">
              {dayCountLabel}
            </div>
            <div className="truncate text-xs text-slate dark:text-dusk-400">{formatDateOnly(selectedDay)}</div>
          </button>
          <button
            type="button"
            disabled={activeDayIndex >= days.length - 1}
            onClick={() => onRequestDay(days[Math.min(days.length - 1, activeDayIndex + 1)])}
            className="btn-ghost-sm min-w-[44px] !px-2"
            aria-label="Next day"
          >
            <Icon name="chevronRight" size={20} />
          </button>
        </div>
      )}
      {canJumpToToday && isDaysView && (
        <button type="button" onClick={() => todayKey && onJumpToToday(todayKey)} className="btn-ghost-sm shrink-0">
          Today
        </button>
      )}
      {!isDesktop && !isFullWidthView && <div className="ml-auto shrink-0">{addButton}</div>}
    </div>
  );
}
