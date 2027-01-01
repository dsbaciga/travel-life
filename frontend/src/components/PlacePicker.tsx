import { useEffect, useId, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import geocodingService, { type GeocodingResult } from '../services/geocoding.service';
import locationService from '../services/location.service';
import { useAddPlaceToCache, usePlaces } from '../hooks/usePlaces';
import { locationInputFromGeocode, placeLabel, placeNameFromGeocode } from '../utils/placeFromGeocode';
import type { Location } from '../types/location';
import Icon from './ui/Icon';

export interface PlacePickerProps {
  tripId: number;
  /** The chosen place's id, or null/undefined for none. */
  value: number | null | undefined;
  /** Called with the new place id (null when cleared) and the place itself. */
  onChange: (placeId: number | null, place: Location | null) => void;
  /** Id of the input, so a `<label htmlFor>` can point at it. */
  id?: string;
  /** Accessible name when the caller renders no `<label>` of its own. */
  ariaLabel?: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

type Mode = 'pick' | 'add';

const SEARCH_DEBOUNCE_MS = 400;
const MIN_SEARCH_LENGTH = 3;
/** While a search for a new place runs no row is active, so Enter never picks an old result or goes back. */
const NO_ACTIVE_ROW = -1;

function matchesQuery(place: Location, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [place.name, place.city, place.address].some((part) => part?.toLowerCase().includes(q));
}

/**
 * Chooses the one place an item (activity, stay, meal, journal entry, photo, transport end...)
 * is at. Lists the trip's existing places with their city, searchable by name or city, and
 * offers "Add a new place": a geocoder search that creates the place (with its city) and picks
 * it. A combobox: type to filter, arrow keys and Enter to choose, Escape to close. Text left in
 * the field without choosing a place stays there with a note that nothing is linked yet.
 */
export default function PlacePicker({
  tripId,
  value,
  onChange,
  id,
  ariaLabel,
  disabled = false,
  placeholder = 'Search places or cities',
  className = '',
}: PlacePickerProps) {
  const generatedId = useId();
  const inputId = id ?? `place-picker-${generatedId}`;
  const listId = `${inputId}-list`;
  const { data: places = [] } = usePlaces(tripId);
  const addPlaceToCache = useAddPlaceToCache(tripId);

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('pick');
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [creating, setCreating] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const latestQueryRef = useRef('');

  const selected = useMemo(
    () => (value != null ? places.find((p) => p.id === value) ?? null : null),
    [places, value]
  );

  const filtered = useMemo(
    () => places.filter((p) => matchesQuery(p, query)).sort((a, b) => a.name.localeCompare(b.name)),
    [places, query]
  );

  // Row order: matching places then the "add" row, or in add mode the results then the "back" row.
  type Row =
    | { kind: 'place'; place: Location }
    | { kind: 'add' }
    | { kind: 'back' }
    | { kind: 'result'; result: GeocodingResult };
  const rows: Row[] = useMemo(() => {
    if (mode === 'add') {
      return [...results.map((result): Row => ({ kind: 'result', result })), { kind: 'back' }];
    }
    return [...filtered.map((place): Row => ({ kind: 'place', place })), { kind: 'add' }];
  }, [mode, filtered, results]);

  // Debounced geocoder search while adding a place.
  useEffect(() => {
    if (mode !== 'add') return;
    const trimmed = query.trim();
    latestQueryRef.current = trimmed;
    if (trimmed.length < MIN_SEARCH_LENGTH) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const found = await geocodingService.searchPlaces(trimmed);
        if (latestQueryRef.current === trimmed) {
          setResults(found);
          setActiveIndex(found.length > 0 ? 0 : NO_ACTIVE_ROW);
        }
      } catch (error) {
        console.error('Place search error:', error);
        if (latestQueryRef.current === trimmed) {
          setResults([]);
          toast.error("Couldn't search for places. Try again.");
        }
      } finally {
        if (latestQueryRef.current === trimmed) setSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [mode, query]);

  const close = () => {
    setOpen(false);
    setMode('pick');
    setQuery('');
    setResults([]);
    setActiveIndex(0);
  };

  const choose = (place: Location | null) => {
    onChange(place ? place.id : null, place);
    close();
  };

  const createFromResult = async (result: GeocodingResult) => {
    setCreating(true);
    try {
      const place = await locationService.createLocation(locationInputFromGeocode(tripId, result));
      addPlaceToCache(place);
      toast.success(`Added ${place.name}`);
      choose(place);
    } catch (error) {
      console.error('Failed to create place:', error);
      toast.error("Couldn't add the place. Try again.");
    } finally {
      setCreating(false);
    }
  };

  const activateRow = (row: Row | undefined) => {
    if (!row || creating) return;
    switch (row.kind) {
      case 'place':
        choose(row.place);
        break;
      case 'add':
        setMode('add');
        setResults([]);
        setActiveIndex(NO_ACTIVE_ROW);
        inputRef.current?.focus();
        break;
      case 'back':
        setMode('pick');
        setQuery('');
        setResults([]);
        setActiveIndex(0);
        break;
      case 'result':
        void createFromResult(row.result);
        break;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActiveIndex((i) => Math.min(i + 1, rows.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Home' && open) {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End' && open) {
      e.preventDefault();
      setActiveIndex(rows.length - 1);
    } else if (e.key === 'Enter') {
      // Never submit the surrounding form from the picker.
      if (open) {
        e.preventDefault();
        activateRow(rows[activeIndex]);
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (containerRef.current?.contains(e.relatedTarget as Node | null)) return;
    // Text that was typed but never chosen stays, so it does not vanish as if it had been linked.
    if (value == null && query.trim()) setOpen(false);
    else close();
  };

  const optionId = (index: number) => `${listId}-opt-${index}`;
  const trimmedQuery = query.trim();
  const notLinked = !open && !creating && value == null && trimmedQuery !== '';
  const noteId = `${inputId}-not-linked`;
  const inputValue = open ? query : selected ? placeLabel(selected) : value != null ? 'Selected place' : query;

  return (
    <div ref={containerRef} className={`relative ${className}`} onBlur={handleBlur}>
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            role="combobox"
            aria-label={ariaLabel}
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && rows[activeIndex] ? optionId(activeIndex) : undefined}
            aria-describedby={notLinked ? noteId : undefined}
            autoComplete="off"
            disabled={disabled}
            value={inputValue}
            placeholder={open && mode === 'add' ? 'Search for a place to add' : placeholder}
            onFocus={() => {
              if (!disabled) setOpen(true);
            }}
            onClick={() => {
              if (!disabled) setOpen(true);
            }}
            onChange={(e) => {
              setOpen(true);
              setQuery(e.target.value);
              setActiveIndex(mode === 'add' ? NO_ACTIVE_ROW : 0);
            }}
            onKeyDown={handleKeyDown}
            className="input w-full pr-9"
          />
          <Icon
            name="place"
            size={16}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-dusk-400 pointer-events-none"
          />
        </div>
        {value != null && !open && !disabled && (
          <button
            type="button"
            onClick={() => choose(null)}
            aria-label="Clear place"
            className="btn-ghost-sm"
          >
            Clear
          </button>
        )}
      </div>

      {notLinked && (
        <p id={noteId} role="status" className="mt-1 text-xs text-amber-700 dark:text-gold">
          No place linked yet. Choose one from the list, or select “Add a new place”.
        </p>
      )}

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={mode === 'add' ? 'Places to add' : 'Places'}
          // Keeps focus in the input, so dragging the list's scrollbar does not close it.
          onMouseDown={(e) => e.preventDefault()}
          className="mt-1 max-h-60 overflow-y-auto rounded-xl border border-gray-200 dark:border-dusk-700 bg-white dark:bg-navy-800 shadow-sm"
        >
          {rows.map((row, index) => {
            const active = index === activeIndex;
            const base = `min-h-[44px] sm:min-h-0 px-3 py-2 text-sm cursor-pointer ${
              active ? 'bg-primary-50 dark:bg-navy-700' : 'hover:bg-cream dark:hover:bg-navy-700'
            }`;
            if (row.kind === 'place') {
              return (
                <li
                  key={`place-${row.place.id}`}
                  id={optionId(index)}
                  role="option"
                  aria-selected={row.place.id === value}
                  onClick={() => activateRow(row)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      activateRow(row);
                    }
                  }}
                  className={base}
                >
                  <span className="place-name text-charcoal dark:text-white">{row.place.name}</span>
                  {row.place.city && (
                    <span className="ml-2 text-xs text-slate dark:text-dusk-400">{row.place.city}</span>
                  )}
                </li>
              );
            }
            if (row.kind === 'result') {
              return (
                <li
                  key={`result-${row.result.place_id}`}
                  id={optionId(index)}
                  role="option"
                  aria-selected={false}
                  onClick={() => activateRow(row)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      activateRow(row);
                    }
                  }}
                  className={base}
                >
                  <div className="place-name text-charcoal dark:text-white">{placeNameFromGeocode(row.result)}</div>
                  <div className="text-xs text-slate dark:text-dusk-400 truncate">{row.result.display_name}</div>
                </li>
              );
            }
            return (
              <li
                key={row.kind}
                id={optionId(index)}
                role="option"
                aria-selected={false}
                onClick={() => activateRow(row)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    activateRow(row);
                  }
                }}
                className={`${base} font-medium text-primary-700 dark:text-gold`}
              >
                {row.kind === 'add' ? 'Add a new place' : 'Back to this trip’s places'}
              </li>
            );
          })}
          {mode === 'pick' && filtered.length === 0 && (
            <li role="presentation" className="px-3 py-2 text-xs text-slate dark:text-dusk-400">
              {places.length === 0 ? 'No places yet.' : 'No places match.'}
            </li>
          )}
          {mode === 'add' && (
            <li role="presentation" className="px-3 py-2 text-xs text-slate dark:text-dusk-400" aria-live="polite">
              {creating
                ? 'Adding the place…'
                : searching
                  ? 'Searching…'
                  : trimmedQuery.length < MIN_SEARCH_LENGTH
                    ? 'Type at least 3 characters to search.'
                    : results.length === 0
                      ? 'No matches. Try a different spelling.'
                      : ''}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
