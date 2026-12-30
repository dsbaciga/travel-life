import type { ReactNode } from 'react';
import type { TripPhase } from '../../hooks/useTripPhase';
import SegmentedControl from '../ui/SegmentedControl';
import Icon from '../ui/Icon';
import ChroniclePhaseMenu from './ChroniclePhaseMenu';
import ChroniclePrintMenu, { type ChroniclePrintScope } from './ChroniclePrintMenu';
import ChronicleViewModeToggle, { type ChronicleViewMode } from './ChronicleViewModeToggle';
import { friendlyZoneLabel } from './chronicleOptions';
import type { BrowseView } from './chronicleStreamUtils';

interface ChronicleToolbarProps {
  isFullWidthView: boolean;
  isDaysView: boolean;
  isDesktop: boolean;
  activeView: BrowseView;
  browseOptions: Array<{ value: BrowseView; label: string }>;
  onChangeBrowse: (view: BrowseView) => void;
  shownMode: ChronicleViewMode;
  onChangeViewMode: (mode: ChronicleViewMode) => void;
  daysCount: number;
  phase: TripPhase;
  defaultPhase: TripPhase;
  onChangePhase: (phase: TripPhase) => void;
  canShowSelect: boolean;
  selectMode: boolean;
  onToggleSelectMode: () => void;
  showHomeTimeToggle: boolean;
  showHomeTimePref: boolean;
  onToggleHomeTime: () => void;
  homeTimezone: string;
  activeDayShortLabel: string;
  onPrint: (scope: ChroniclePrintScope, withMaps?: boolean) => void;
  addButton: ReactNode;
}

export function ChronicleToolbar({
  isFullWidthView,
  isDaysView,
  isDesktop,
  activeView,
  browseOptions,
  onChangeBrowse,
  shownMode,
  onChangeViewMode,
  daysCount,
  phase,
  defaultPhase,
  onChangePhase,
  canShowSelect,
  selectMode,
  onToggleSelectMode,
  showHomeTimeToggle,
  showHomeTimePref,
  onToggleHomeTime,
  homeTimezone,
  activeDayShortLabel,
  onPrint,
  addButton,
}: ChronicleToolbarProps) {
  return (
    <div
      className={`panel-tight flex-wrap items-center gap-x-1.5 gap-y-2 max-sm:!p-1.5 sm:gap-x-3 lg:!mt-0 lg:flex ${
        // On a phone only Print would be left in it, and Print is about the days.
        isFullWidthView ? 'hidden' : 'flex'
      }`}
    >
      {/* A phone has its own switch above, with the phase panel and the map in it */}
      <div className="hidden lg:block">
        <SegmentedControl
          ariaLabel="Browse the trip by"
          look="underline"
          value={activeView}
          onChange={onChangeBrowse}
          options={browseOptions}
        />
      </div>
      {isDaysView && (
        <div className="hidden lg:block">
          <ChronicleViewModeToggle value={shownMode} onChange={onChangeViewMode} showBoard />
        </div>
      )}
      {daysCount > 0 && isDaysView && (
        <div className="lg:hidden">
          <ChronicleViewModeToggle value={shownMode} onChange={onChangeViewMode} />
        </div>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
        {/* The phase follows the trip's dates; this overrides it. Photos, Budget and Essentials look the same in every phase. */}
        {!isFullWidthView && (
          <ChroniclePhaseMenu phase={phase} defaultPhase={defaultPhase} onChange={onChangePhase} />
        )}
        {canShowSelect && (
          <button
            type="button"
            onClick={onToggleSelectMode}
            className={`btn-ghost-sm ${
              selectMode
                ? '!border-primary-500/50 !bg-primary-50 !text-primary-700 dark:!border-gold/40 dark:!bg-gold/15 dark:!text-gold'
                : ''
            }`}
          >
            <Icon name="checklist" size={16} />
            <span className={selectMode ? undefined : 'max-sm:sr-only'}>{selectMode ? 'Done' : 'Select'}</span>
          </button>
        )}
        {isDaysView && showHomeTimeToggle && (
          <button
            type="button"
            onClick={onToggleHomeTime}
            aria-pressed={showHomeTimePref}
            title={`Also show each time on your home clock (${friendlyZoneLabel(homeTimezone)})`}
            className={`btn-ghost-sm ${
              showHomeTimePref
                ? '!border-primary-500/50 !bg-primary-50 !text-primary-700 dark:!border-gold/40 dark:!bg-gold/15 dark:!text-gold'
                : ''
            }`}
          >
            <Icon name="timezone" size={16} />
            {/* The label needs the room; the icon, tooltip and name are there at every width. */}
            <span className="max-xl:sr-only">Show home time</span>
          </button>
        )}
        <ChroniclePrintMenu dayLabel={activeDayShortLabel} onPrint={onPrint} />
        {isDesktop && !isFullWidthView && addButton}
      </div>
    </div>
  );
}
