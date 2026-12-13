import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  buildMapsAppLinks,
  describeRoute,
  hasUsableLocation,
  resolvePlace,
  type MapsPlace,
  type TravelMode,
} from '../lib/mapsDeepLinks';
import { useMapsPreferences } from '../hooks/useMapsPreferences';
import Icon from './ui/Icon';

interface DirectionsButtonProps {
  /** Where the user wants to go. Nothing renders if it has no usable location. */
  destination: MapsPlace;
  /**
   * Where they are coming from — normally the previous itinerary item, which
   * is what makes this useful on the ground (hotel to restaurant, not just a
   * bare pin). Omit to let the maps app use the device's current location.
   */
  origin?: MapsPlace | null;
  mode?: TravelMode;
  /** `icon` is a 44x44 square; `inline` adds a visible "Directions" label. */
  variant?: 'icon' | 'inline';
  className?: string;
}

const VIEWPORT_MARGIN = 8;
const MENU_GAP = 4;
/** Height of the sticky top bar, which would cover a menu opened upward behind it. */
const TOP_BAR_RESERVE = 72;
/** Height of the fixed bottom tab bar plus a little breathing room; it is only shown below md. */
const BOTTOM_TAB_BAR_RESERVE = 72;
const MD_BREAKPOINT = 768;

interface MenuPlacement {
  /** Offset from the button's left edge, in px. */
  left: number;
  openUpward: boolean;
}

function NavigationIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <Icon name="navigate" className={className} />
  );
}

/**
 * One tap from an itinerary item to turn-by-turn directions in the user's
 * maps app, with origin and destination pre-filled.
 *
 * Renders nothing when the destination has neither coordinates, an address,
 * nor a name — a "Directions" button that cannot produce a route is worse
 * than no button at all.
 */
export default function DirectionsButton({
  destination,
  origin = null,
  mode = 'driving',
  variant = 'icon',
  className = '',
}: DirectionsButtonProps) {
  const { preferredApp, platform } = useMapsPreferences();
  const [isOpen, setIsOpen] = useState(false);
  const [placement, setPlacement] = useState<MenuPlacement>({ left: 0, openUpward: false });
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // Only treat the origin as real if it can actually be turned into a route
  // start; a journal entry with no place must not blank out the whole button.
  const usableOrigin = hasUsableLocation(origin) ? origin : null;

  const links = useMemo(
    () =>
      buildMapsAppLinks(
        { destination, origin: usableOrigin, mode, platform },
        preferredApp
      ),
    [destination, usableOrigin, mode, platform, preferredApp]
  );

  const routeDescription = describeRoute({ destination, origin: usableOrigin });
  const originLabel = useMemo(() => {
    const resolved = resolvePlace(usableOrigin);
    if (resolved === null) return null;
    return resolved.kind === 'coords' ? resolved.label : resolved.query;
  }, [usableOrigin]);

  // The button can sit anywhere along a row, so line the menu up with its left edge and then shift
  // it to stay on screen. Measured before paint, and again if the screen turns or resizes.
  useLayoutEffect(() => {
    if (!isOpen) return;

    const place = () => {
      const container = containerRef.current;
      const button = buttonRef.current;
      const menu = menuRef.current;
      if (!container || !button || !menu) return;

      const containerLeft = container.getBoundingClientRect().left;
      const anchor = button.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const maxLeft = viewportWidth - menu.offsetWidth - VIEWPORT_MARGIN;
      const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.left, maxLeft));

      const bottomReserve = window.innerWidth < MD_BREAKPOINT ? BOTTOM_TAB_BAR_RESERVE : VIEWPORT_MARGIN;
      const needed = menu.offsetHeight + MENU_GAP;
      const fitsBelow = anchor.bottom + needed <= window.innerHeight - bottomReserve;
      const fitsAbove = anchor.top - needed >= TOP_BAR_RESERVE;
      setPlacement({ left: left - containerLeft, openUpward: !fitsBelow && fitsAbove });
    };

    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [isOpen, links.length]);

  // Close on outside click and on Escape.
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target;
      if (target instanceof Node && containerRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (links.length === 0) return null;

  const isInline = variant === 'inline';

  return (
    <div ref={containerRef} className={`relative print:hidden ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((open) => !open);
        }}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        aria-label={routeDescription}
        title={routeDescription}
        className={`min-w-[44px] min-h-[44px] flex items-center justify-center gap-1.5 rounded-lg transition-colors text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 dark:hover:text-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 dark:focus-visible:ring-blue-400/50 ${
          isInline ? 'px-3 text-sm font-medium' : 'p-2'
        } ${isOpen ? 'text-blue-600 bg-blue-50 dark:text-blue-400 dark:bg-blue-900/30' : ''}`}
      >
        <NavigationIcon className={isInline ? 'w-4 h-4' : 'w-5 h-5'} />
        {isInline && <span>Directions</span>}
      </button>

      {isOpen && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Open directions in"
          style={{ left: placement.left }}
          className={`absolute z-30 w-64 max-w-[calc(100vw-1rem)] ${
            placement.openUpward ? 'bottom-full mb-1' : 'top-full mt-1'
          } rounded-lg border border-gray-200 dark:border-dusk-700 bg-white dark:bg-dusk-800 shadow-lg py-1 animate-scale-in`}
        >
          <div className="px-3 py-2 border-b border-gray-100 dark:border-dusk-700">
            <p className="eyebrow text-gray-500 dark:text-dusk-400">
              Open directions in
            </p>
            {originLabel !== null && (
              <p className="mt-1 text-xs text-gray-500 dark:text-dusk-400 line-clamp-2">
                From {originLabel}
              </p>
            )}
          </div>

          {links.map((link) => (
            <a
              key={link.app}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
              }}
              className="flex items-center justify-between gap-2 px-3 py-2 min-h-[44px] text-sm text-gray-700 dark:text-dusk-200 hover:bg-gray-100 dark:hover:bg-dusk-700 focus-visible:outline-none focus-visible:bg-gray-100 dark:focus-visible:bg-dusk-700"
            >
              <span className="truncate">{link.label}</span>
              {link.app === preferredApp && (
                <span className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-400">
                  Default
                </span>
              )}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
