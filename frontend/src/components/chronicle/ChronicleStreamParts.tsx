import { useMemo } from 'react';
import { useNow } from '../../hooks/useNow';
import { type ChronicleBlock } from '../../utils/dayChronicle';
import { findChronicleNextUp, findNowLinePosition } from '../../utils/chronicleNextUp';
import { splitAlsoToday } from './chronicleTypes';
import ChronicleNowLine from './ChronicleNowLine';
import DirectionsButton from '../DirectionsButton';
import { chronicleDirectionsDestination, chronicleDirectionsOrigin } from './chronicleDirections';
import Icon from '../ui/Icon';
import { ChronicleBlockList } from './ChronicleBlockRow';
import ChronicleWeatherChip from './ChronicleWeatherChip';
import { ChronicleDaylightLine } from './ChronicleDaylightLine';
import { buildDaylightMarkers } from '../../utils/chronicleDaylight';
import type { WeatherDisplay } from '../../types/weather';
import { type ComposerItemType } from './TripItemComposerModal';
import { useShowBudget } from '../../hooks/useShowBudget';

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
