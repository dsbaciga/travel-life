import { useMemo } from 'react';
import { useNow } from '../../hooks/useNow';
import { type ChronicleBlock, type ChronicleLens } from '../../utils/dayChronicle';
import { type ChronicleUrlState, type ChronicleView } from '../../utils/chronicleUrlState';
import { findChronicleNextUp, findNowLinePosition } from '../../utils/chronicleNextUp';
import { splitAlsoToday } from './chronicleTypes';
import ChronicleNowLine from './ChronicleNowLine';
import DirectionsButton from '../DirectionsButton';
import { chronicleDirectionsDestination, chronicleDirectionsOrigin } from './chronicleDirections';
import Icon from '../ui/Icon';
import { ChronicleBlockList } from './ChronicleBlockRow';
import { type ChronicleViewMode } from './ChronicleViewModeToggle';
import ChronicleWeatherChip from './ChronicleWeatherChip';
import { ChronicleDaylightLine } from './ChronicleDaylightLine';
import { buildDaylightMarkers } from '../../utils/chronicleDaylight';
import type { WeatherDisplay } from '../../types/weather';
import { type ComposerItemType } from './TripItemComposerModal';
import { useShowBudget } from '../../hooks/useShowBudget';

/** The side panel's tabs. Named apart from the page's Budget and Essentials views. */
export type ContextTab = 'map' | 'inspector' | 'spend' | 'checklists';
/** What a phone shows besides a browse view: the day stream, the phase panel or the map. */
export type MobileSurface = 'stream' | 'phase' | 'map';
/** What the browse switch shows: the day stream, or one of the other views. */
export type BrowseView = 'days' | ChronicleView;
/** An option of the phone's switch: a browse view or one of the phone-only surfaces. */
export type PhoneOption = BrowseView | Exclude<MobileSurface, 'stream'>;
export type MapScope = 'day' | 'trip' | 'photos';
export type ChronicleUrlPatch = { [K in keyof ChronicleUrlState]?: ChronicleUrlState[K] };

export const CONTEXT_TABS: Array<{ value: ContextTab; label: string }> = [
  { value: 'map', label: 'Map' },
  { value: 'inspector', label: 'Details' },
  { value: 'spend', label: 'Spend' },
  { value: 'checklists', label: 'Checklists' },
];

export const MAP_SCOPES: Array<{ value: MapScope; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'trip', label: 'Trip' },
  { value: 'photos', label: 'Photos' },
];

export const BROWSE_OPTIONS: Array<{ value: BrowseView; label: string }> = [
  { value: 'days', label: 'Days' },
  { value: 'places', label: 'Places' },
  { value: 'photos', label: 'Photos' },
  { value: 'budget', label: 'Budget' },
  { value: 'essentials', label: 'Essentials' },
];

/** Essentials "Quick access" entries that are a lens on the whole trip, not a place of their own. */
export const QUICK_LENS_LINKS: Array<{ lens: ChronicleLens; label: string }> = [
  { lens: 'journal', label: 'Journal' },
  { lens: 'food', label: 'Food log' },
  { lens: 'custom', label: 'Custom' },
];

/** Where a sticky bar sits: just under the app header (and the trip's floating header). */
export const STICKY_TOP =
  'top-[calc(4rem+var(--trip-floating-header-h,0px))] sm:top-[calc(5rem+var(--trip-floating-header-h,0px))]';

/** Smooth scrolling unless the user asked for less motion. */
export function scrollBehavior(): ScrollBehavior {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';
}

/** Bring a Board column into view; a column already on screen does not move. */
export function scrollBoardDayIntoView(day: string) {
  requestAnimationFrame(() => {
    document
      .querySelector<HTMLElement>(`[data-board-day="${day}"]`)
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: scrollBehavior() });
  });
}

/** Opening an item from outside the Board shows it in the Day view, where it opens as it normally does. */
export const boardToDay = (mode: ChronicleViewMode): ChronicleViewMode => (mode === 'board' ? 'day' : mode);

/** Stands in for the gap renderer while items are being selected. */
export const hideGapLines = (): React.ReactNode => null;

/** The Go phase's hero: what is next today. Its own component so the clock only re-renders this card. */
export function GoHeroCard({
  eyebrow,
  isToday,
  blocks,
  weather,
  onCompose,
}: {
  eyebrow: string;
  isToday: boolean;
  blocks: ChronicleBlock[];
  weather: WeatherDisplay | undefined;
  onCompose: (type: ComposerItemType) => void;
}) {
  const showCosts = useShowBudget();
  const now = useNow(30_000);
  const nextUp = findChronicleNextUp(blocks, now.getTime(), isToday);
  const nextUpDestination = nextUp.state === 'next' ? chronicleDirectionsDestination(nextUp.block) : null;
  const headline =
    nextUp.state === 'next'
      ? `Next up: ${nextUp.block.title}`
      : nextUp.state === 'done'
        ? 'Nothing else scheduled today. Enjoy the free time.'
        : nextUp.state === 'nothing-timed'
          ? 'Nothing timed today.'
          : blocks.length === 0
            ? 'Nothing planned.'
            : `${blocks.length} ${blocks.length === 1 ? 'item' : 'items'} planned`;
  return (
    <div className="panel space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="eyebrow text-primary-700 dark:text-gold">{eyebrow}</div>
          <h3 className="mt-0.5 font-display text-xl font-semibold text-charcoal dark:text-white">{headline}</h3>
        </div>
        <ChronicleWeatherChip weather={weather} />
      </div>
      {nextUpDestination && (
        <DirectionsButton
          destination={nextUpDestination}
          origin={nextUp.state === 'next' ? chronicleDirectionsOrigin(blocks, nextUp.block) : null}
          variant="inline"
          className="[&>button]:border [&>button]:border-primary-500/20 [&>button]:font-medium [&>button]:text-primary-700 dark:[&>button]:text-gold"
        />
      )}
      <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-3 dark:border-dusk-700">
        {showCosts && (
          <button type="button" onClick={() => onCompose('expense')} className="btn-ghost-sm">
            <Icon name="add" size={16} />
            Expense
          </button>
        )}
        <button type="button" onClick={() => onCompose('food')} className="btn-ghost-sm">
          <Icon name="add" size={16} />
          Meal
        </button>
        <button type="button" onClick={() => onCompose('journal')} className="btn-ghost-sm">
          <Icon name="add" size={16} />
          Quick note
        </button>
      </div>
    </div>
  );
}

/**
 * The day's blocks with their gap lines. During Go on today it also keeps the 30 s clock tick
 * that moves the Now-Line and dims finished items, so the rest of the page stays still.
 * The Now-Line sits between two items; a gap line, when there is one, stays inside the next
 * item's list entry directly above that item.
 */
export function DayStreamWithTimeline({
  blocks,
  renderGap,
  isGoToday,
  selectMode,
  canEdit,
  tripTimezone,
  dayKey,
  dayWeather,
  onCompose,
  renderRow,
}: {
  blocks: ChronicleBlock[];
  renderGap: (block: ChronicleBlock, shownKeys: ReadonlySet<string>) => React.ReactNode;
  isGoToday: boolean;
  selectMode: boolean;
  /** The Now-Line's quick-add buttons are editing controls. */
  canEdit: boolean;
  tripTimezone: string;
  /** The Chronicle day these blocks are filed under; a sunrise or sunset from another date is ignored. */
  dayKey: string;
  dayWeather?: WeatherDisplay;
  onCompose: (type: ComposerItemType) => void;
  renderRow: (block: ChronicleBlock, dimmed: boolean) => React.ReactNode;
}) {
  const { timed } = useMemo(() => splitAlsoToday(blocks), [blocks]);
  const daylightMarkers = useMemo(
    () => (selectMode ? [] : buildDaylightMarkers(dayWeather, timed, tripTimezone, dayKey)),
    [dayWeather, timed, tripTimezone, dayKey, selectMode]
  );
  const renderDaylightMarker = useMemo(
    () =>
      selectMode
        ? undefined
        : (marker: ReturnType<typeof buildDaylightMarkers>[number]) => (
            <ChronicleDaylightLine marker={marker} />
          ),
    [selectMode]
  );

  if (isGoToday) {
    return (
      <GoDayStream
        blocks={blocks}
        renderGap={renderGap}
        selectMode={selectMode}
        canEdit={canEdit}
        tripTimezone={tripTimezone}
        daylightMarkers={daylightMarkers}
        renderDaylightMarker={renderDaylightMarker}
        onCompose={onCompose}
        renderRow={renderRow}
      />
    );
  }
  return (
    <ChronicleBlockList
      blocks={blocks}
      renderGap={renderGap}
      daylightMarkers={daylightMarkers}
      renderDaylightMarker={renderDaylightMarker}
      renderRow={(block) => renderRow(block, false)}
    />
  );
}

function GoDayStream({
  blocks,
  renderGap,
  selectMode,
  canEdit,
  tripTimezone,
  daylightMarkers,
  renderDaylightMarker,
  onCompose,
  renderRow,
}: {
  blocks: ChronicleBlock[];
  renderGap: (block: ChronicleBlock, shownKeys: ReadonlySet<string>) => React.ReactNode;
  selectMode: boolean;
  canEdit: boolean;
  tripTimezone: string;
  daylightMarkers?: ReturnType<typeof buildDaylightMarkers>;
  renderDaylightMarker?: (marker: ReturnType<typeof buildDaylightMarkers>[number]) => React.ReactNode;
  onCompose: (type: ComposerItemType) => void;
  renderRow: (block: ChronicleBlock, dimmed: boolean) => React.ReactNode;
}) {
  const now = useNow(30_000);
  const { timed } = useMemo(() => splitAlsoToday(blocks), [blocks]);
  const nowPos = useMemo(
    () => findNowLinePosition(timed, now.getTime(), !selectMode),
    [timed, now, selectMode]
  );

  return (
    <ChronicleBlockList
      blocks={blocks}
      renderGap={renderGap}
      daylightMarkers={daylightMarkers}
      renderDaylightMarker={renderDaylightMarker}
      renderRow={(block) => renderRow(block, nowPos.completedKeys.has(block.key))}
      nowLineIndex={nowPos.insertBeforeIndex}
      nowMs={now.getTime()}
      renderNowLine={
        !selectMode
          ? () => <ChronicleNowLine tripTimezone={tripTimezone} onCompose={canEdit ? onCompose : undefined} />
          : undefined
      }
    />
  );
}
