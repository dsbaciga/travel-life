/**
 * GlobalSearch Component
 *
 * Provides global search across trips, locations, photos, and journal entries.
 * Features autocomplete, keyboard navigation, and quick actions.
 *
 * Features:
 * - Search across multiple entity types
 * - Real-time autocomplete suggestions
 * - Keyboard navigation (arrow keys, enter, escape)
 * - Recent searches history
 * - Quick access to results
 * - Dark mode support
 *
 * @example
 * ```tsx
 * <GlobalSearch />
 * ```
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useMatch } from 'react-router';
import { getQueryClient } from '../lib/queryClientSetup';
import { isAxiosError } from 'axios';
import toast from 'react-hot-toast';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { useTimezoneResolver } from '../hooks/useTimezoneResolver';
import { dayKeyInTimezone } from '../utils/timezone';
import { useOfflineSearch, type UnifiedSearchResult } from '../hooks/useOfflineSearch';
import searchService, { type SearchResult } from '../services/search.service';
import savedLinkService from '../services/savedLink.service';
import { useShowBudget } from '../hooks/useShowBudget';
import quickCaptureService from '../services/quickCapture.service';
import OfflineSearchResults from './OfflineSearchResults';
import Icon, { type IconName } from './ui/Icon';
import { useTripCommandStore } from '../store/tripCommandStore';
import { useAddAnythingStore } from '../store/addAnythingStore';
import { useAuthStore } from '../store/authStore';
import { getApiErrorMessage } from '../lib/errors';
import {
  describeParsedCapture,
  isLlmQuickCaptureCandidate,
  parseQuickCapture,
  withoutCost,
} from '../utils/quickCaptureParser';
import {
  groupResults,
  iconForType,
  resultSubtitle,
  tripActionSpecs,
  addAnythingActionSpecs,
} from './globalSearchModel';

interface QuickAction {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
  run: () => void;
}

type NavItem =
  | { kind: 'result'; result: SearchResult }
  | { kind: 'offline-result'; result: UnifiedSearchResult }
  | { kind: 'action'; action: QuickAction };

const OFFLINE_SEARCH_HOOK_OPTIONS = {
  preferOffline: true,
  debounceMs: 0,
} as const;

const OFFLINE_MAX_PER_GROUP = 5;

function isNetworkOrOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  if (isAxiosError(error)) {
    return (
      !error.response ||
      error.code === 'ERR_NETWORK' ||
      error.code === 'ECONNABORTED'
    );
  }
  if (error instanceof TypeError) {
    return true;
  }
  if (error instanceof Error) {
    return /network|offline|failed to fetch|load failed/i.test(error.message);
  }
  return false;
}

interface GlobalSearchProps {
  /** Show as compact mode (for navbar) */
  compact?: boolean;
  /** Callback when search is closed */
  onClose?: () => void;
  /** Render inside a full-screen host: focus on mount, results flow in the page instead of floating. */
  embedded?: boolean;
}

export default function GlobalSearch({ compact = false, onClose, embedded = false }: GlobalSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUsingOfflineSearch, setIsUsingOfflineSearch] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showResults, setShowResults] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const queryRef = useRef(query);
  queryRef.current = query;
  const requestGenerationRef = useRef(0);
  const navigate = useNavigate();
  const postTripCommand = useTripCommandStore((state) => state.post);
  const openAddAnything = useAddAnythingStore((state) => state.open);
  const baseCurrency = useAuthStore((state) => state.user?.baseCurrency) || 'USD';

  const showCosts = useShowBudget();

  const { isOnline } = useNetworkStatus();
  const {
    results: offlineResults,
    groupedResults: offlineGroupedResults,
    isSearching: isOfflineSearching,
    lastIndexed,
    error: offlineError,
    search: runOfflineSearch,
    clearResults: clearOfflineResults,
  } = useOfflineSearch(OFFLINE_SEARCH_HOOK_OPTIONS);

  // On a trip page the palette can act on that trip:
  // add to a day, jump to a day.
  const tripMatch = useMatch('/trips/:id');
  const openTripId = /^\d+$/.test(tripMatch?.params.id ?? '') ? Number(tripMatch?.params.id) : null;
  const onChronicleTrip = openTripId !== null;
  // A cost typed here starts in the open trip's currency, else the home currency.
  const entryCurrency =
    (openTripId !== null
      ? getQueryClient().getQueryData<{ defaultCurrency?: string | null }>(['trip', openTripId])?.defaultCurrency
      : null) || baseCurrency;
  // "Today" and "tomorrow" in a typed capture mean the day where the user is: the open trip's zone, else theirs.
  const resolveTz = useTimezoneResolver();
  const tripTimezone = resolveTz(
    openTripId !== null
      ? getQueryClient().getQueryData<{ timezone?: string | null }>(['trip', openTripId])?.timezone
      : null
  );

  useEffect(() => {
    if (embedded) {
      inputRef.current?.focus();
      setShowResults(true);
    }
  }, [embedded]);

  // Load recent searches from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('recentSearches');
    if (saved) {
      try {
        setRecentSearches(JSON.parse(saved));
      } catch {
        // Ignore parse errors
      }
    }
  }, []);

  // Save search to recent searches
  const saveRecentSearch = useCallback((searchQuery: string) => {
    if (!searchQuery.trim()) return;

    setRecentSearches((prev) => {
      const updated = [searchQuery, ...prev.filter((q) => q !== searchQuery)].slice(0, 5);
      localStorage.setItem('recentSearches', JSON.stringify(updated));
      return updated;
    });
  }, []);

  // Online search with automatic fallback to IndexedDB offline search
  const performSearch = useCallback(
    async (searchQuery: string) => {
      const generation = ++requestGenerationRef.current;

      if (!searchQuery.trim()) {
        setResults([]);
        setIsUsingOfflineSearch(false);
        clearOfflineResults();
        setIsLoading(false);
        return;
      }

      setIsLoading(true);

      if (!isOnline) {
        setResults([]);
        setIsUsingOfflineSearch(true);
        try {
          await runOfflineSearch(searchQuery);
        } finally {
          if (generation === requestGenerationRef.current) {
            setIsLoading(false);
          }
        }
        return;
      }

      try {
        const response = await searchService.globalSearch(searchQuery, 'all', undefined, 40);
        if (generation !== requestGenerationRef.current) return;
        setIsUsingOfflineSearch(false);
        clearOfflineResults();
        setResults(showCosts ? response.results : response.results.filter((r) => r.type !== 'expense'));
      } catch (error) {
        if (generation !== requestGenerationRef.current) return;
        if (isNetworkOrOfflineError(error)) {
          setResults([]);
          setIsUsingOfflineSearch(true);
          await runOfflineSearch(searchQuery);
        } else {
          console.error('Search failed:', error);
          setIsUsingOfflineSearch(false);
          setResults([]);
        }
      } finally {
        if (generation === requestGenerationRef.current) {
          setIsLoading(false);
        }
      }
    },
    [isOnline, runOfflineSearch, clearOfflineResults, showCosts]
  );

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      void performSearch(query);
    }, 300);

    return () => clearTimeout(timer);
  }, [query, performSearch]);

  // Quick actions (the ⌘K command palette). Filtered by the query so typing
  // "stats" narrows the palette as well as the search results.
  const quickActions = useMemo<QuickAction[]>(() => {
    const actions: QuickAction[] = [
      {
        id: 'new-trip',
        label: 'Plan a new trip',
        hint: 'Create trip',
        icon: 'add',
        run: () => navigate('/trips/new'),
      },
      {
        id: 'open-inbox',
        label: 'Open inbox (saved links and bookings)',
        hint: 'Inbox',
        icon: 'savedLink',
        run: () => navigate('/inbox'),
      },
      {
        id: 'open-checklists',
        label: 'Open checklists',
        hint: 'Toolkit',
        icon: 'checklist',
        run: () => navigate('/checklists'),
      },
      {
        id: 'open-stats',
        label: 'Open travel stats',
        hint: 'Atlas',
        icon: 'dashboard',
        run: () => navigate('/travel-stats'),
      },
    ];
    const addActions: QuickAction[] = addAnythingActionSpecs(query).map((spec) => ({
      id: spec.id,
      label: spec.label,
      hint: spec.hint,
      icon: spec.icon,
      run: () => openAddAnything(spec.prefill),
    }));
    const q = query.trim().toLowerCase();
    const filtered = q
      ? actions.filter((a) => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q))
      : actions;

    // Natural-language quick capture (instant offline parser + optional LLM fallback)
    const todayKey = dayKeyInTimezone(new Date().toISOString(), tripTimezone) ?? new Date().toISOString().slice(0, 10);
    const parsedCapture = parseQuickCapture(query, { todayKey, defaultCurrency: entryCurrency });
    const captureActions: QuickAction[] = [];

    if (parsedCapture) {
      if (parsedCapture.kind === 'saved-link') {
        if (onChronicleTrip && openTripId !== null) {
          captureActions.push({
            id: 'quick-capture-link-trip',
            label: `Save link to this trip`,
            hint: parsedCapture.url,
            icon: 'savedLink',
            run: () => {
              void savedLinkService
                .createSavedLink({
                  url: parsedCapture.url,
                  notes: parsedCapture.notes,
                  tripId: openTripId,
                })
                .then(() => {
                  const qc = getQueryClient();
                  qc.invalidateQueries({ queryKey: ['savedLinks'] });
                  qc.invalidateQueries({ queryKey: ['savedLinksInboxCount'] });
                  toast.success('Link saved to trip');
                })
                .catch((err) => toast.error(getApiErrorMessage(err, "Couldn't save link.")));
            },
          });
        }
        captureActions.push({
          id: 'quick-capture-link-inbox',
          label: 'Save link to Inbox',
          hint: parsedCapture.url,
          icon: 'savedLink',
          run: () => {
            void savedLinkService
              .createSavedLink({ url: parsedCapture.url, notes: parsedCapture.notes })
              .then(() => {
                const qc = getQueryClient();
                qc.invalidateQueries({ queryKey: ['savedLinks'] });
                qc.invalidateQueries({ queryKey: ['savedLinksInboxCount'] });
                toast.success('Link saved to Inbox');
              })
              .catch((err) => toast.error(getApiErrorMessage(err, "Couldn't save link.")));
          },
        });
      } else if (onChronicleTrip && openTripId !== null) {
        const prefill = showCosts ? parsedCapture.prefill : withoutCost(parsedCapture.prefill, query);
        captureActions.push({
          id: 'quick-capture-item',
          label: describeParsedCapture({ kind: 'item', prefill }),
          hint: 'Quick capture',
          icon: 'sparkle',
          run: () =>
            postTripCommand({
              kind: 'compose',
              tripId: openTripId,
              day: prefill.dayNumber ?? 'today',
              prefill,
            }),
        });
      }
    } else if (onChronicleTrip && openTripId !== null && isOnline && isLlmQuickCaptureCandidate(query)) {
      const rawText = query.trim();
      captureActions.push({
        id: 'quick-capture-llm',
        label: `Quick log with AI: "${rawText}"`,
        hint: 'Uses configured LLM',
        icon: 'sparkle',
        run: () => {
          const toastId = toast.loading('Parsing with AI…');
          void quickCaptureService
            .parseWithLlm({ text: rawText, todayKey, defaultCurrency: entryCurrency })
            .then((res) => {
              toast.dismiss(toastId);
              const parsed = res.parsed ?? { type: 'activity' as const, title: rawText };
              const prefill = showCosts ? parsed : withoutCost(parsed, rawText);
              if (!res.llmConfigured) {
                toast('No AI model is set up. Opened the form with your text.');
              }
              postTripCommand({
                kind: 'compose',
                tripId: openTripId,
                day: prefill.dayNumber ?? 'today',
                prefill,
              });
            })
            .catch(() => {
              toast.dismiss(toastId);
              postTripCommand({
                kind: 'compose',
                tripId: openTripId,
                day: 'today',
                prefill: { type: 'activity', title: rawText },
              });
            });
        },
      });
    }

    if (!onChronicleTrip || openTripId === null) return [...captureActions, ...addActions, ...filtered];
    const tripActions: QuickAction[] = tripActionSpecs(openTripId, query).map((spec) => ({
      id: spec.id,
      label: spec.label,
      hint: spec.hint,
      icon: spec.icon,
      run: () => postTripCommand(spec.command),
    }));
    // A typed capture comes first, then actions for the open trip (what you want from the
    // page you are on), then Add anything.
    return [...captureActions, ...tripActions, ...addActions, ...filtered];
  }, [
    navigate,
    query,
    onChronicleTrip,
    openTripId,
    postTripCommand,
    openAddAnything,
    entryCurrency,
    showCosts,
    tripTimezone,
    isOnline,
  ]);

  const showOfflineView = isUsingOfflineSearch && query.trim().length >= 2;

  const offlineVisibleResults = useMemo<UnifiedSearchResult[]>(() => {
    if (!showOfflineView) return [];
    if (offlineGroupedResults && offlineGroupedResults.groups.length > 0) {
      return offlineGroupedResults.groups.flatMap((group) =>
        group.results.slice(0, OFFLINE_MAX_PER_GROUP).map((result) => ({
          id: `${result.entityType}:${result.entityId}`,
          type: result.entityType.toLowerCase() as UnifiedSearchResult['type'],
          title: result.title,
          subtitle: result.subtitle || result.snippet,
          url: result.url,
          score: result.score,
          isOfflineResult: true,
        }))
      );
    }
    return offlineResults;
  }, [showOfflineView, offlineGroupedResults, offlineResults]);

  // One keyboard-navigable list in the order it is drawn: results first while
  // searching (so Enter opens the top hit), quick actions first otherwise.
  // Grouped by type; the keyboard list follows the grouped order, not the API's.
  const resultGroups = useMemo(() => groupResults(query ? results : []), [query, results]);
  const visibleResults = useMemo(() => resultGroups.flatMap((g) => g.results), [resultGroups]);
  const activeResultCount = showOfflineView ? offlineVisibleResults.length : visibleResults.length;
  const resultsFirst = activeResultCount > 0;
  const navItems = useMemo<NavItem[]>(() => {
    const resultItems: NavItem[] = showOfflineView
      ? offlineVisibleResults.map((result) => ({ kind: 'offline-result', result }))
      : visibleResults.map((result) => ({ kind: 'result', result }));
    const actionItems: NavItem[] = quickActions.map((action) => ({ kind: 'action', action }));
    return resultsFirst ? [...resultItems, ...actionItems] : actionItems;
  }, [showOfflineView, offlineVisibleResults, visibleResults, quickActions, resultsFirst]);
  const resultsOffset = 0;
  const actionsOffset = resultsFirst ? activeResultCount : 0;

  // A new query or result set restarts at the top of the list.
  useEffect(() => {
    setSelectedIndex(0);
  }, [query, results, offlineResults, isUsingOfflineSearch]);

  const runQuickAction = (action: QuickAction) => {
    action.run();
    setShowResults(false);
    setQuery('');
    onClose?.();
  };

  // Handle result selection - uses ref for query to keep stable identity
  const handleSelectResult = useCallback((result: SearchResult) => {
    saveRecentSearch(queryRef.current);
    navigate(result.url);
    setShowResults(false);
    setQuery('');
    onClose?.();
  }, [navigate, saveRecentSearch, onClose]);

  const handleSelectOfflineResult = useCallback(
    (result: UnifiedSearchResult) => {
      saveRecentSearch(queryRef.current);
      navigate(result.url);
      setShowResults(false);
      setQuery('');
      setIsUsingOfflineSearch(false);
      clearOfflineResults();
      onClose?.();
    },
    [navigate, saveRecentSearch, clearOfflineResults, onClose]
  );

  // Handle keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(prev + 1, Math.max(navItems.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = navItems[selectedIndex];
      if (!item) return;
      if (item.kind === 'result') handleSelectResult(item.result);
      else if (item.kind === 'offline-result') handleSelectOfflineResult(item.result);
      else runQuickAction(item.action);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowResults(false);
      onClose?.();
    }
  };

  // Handle recent search selection
  const handleRecentSearch = (searchQuery: string) => {
    setQuery(searchQuery);
    setShowResults(true);
    inputRef.current?.focus();
  };

  // Clear recent searches
  const clearRecentSearches = () => {
    setRecentSearches([]);
    localStorage.removeItem('recentSearches');
  };

  // Register keyboard shortcut (Ctrl+K or Cmd+K)
  const { registerShortcut } = useKeyboardShortcuts();

  useEffect(() => {
    const cleanup = registerShortcut({
      key: 'k',
      ctrl: true,
      description: 'Search and commands: add to today, add to day N, go to day N',
      action: () => {
        inputRef.current?.focus();
        setShowResults(true);
      },
      category: 'Navigation',
    });
    return cleanup;
  }, [registerShortcut]);

  // Render grouped search results inline - the list is small enough that
  // memoization adds complexity without meaningful benefit
  let runningIndex = resultsOffset;
  const renderedResults = resultGroups.length > 0 ? (
    <div className="p-2">
      {resultGroups.map((group) => (
        <div key={group.type} role="group" aria-label={group.label}>
          <div className="px-3 py-1.5 flex items-center gap-2">
            <Icon name={group.icon} size={14} className="text-gray-400 dark:text-dusk-400" />
            <span className="text-gray-500 dark:text-dusk-400 eyebrow">{group.label}</span>
          </div>
          {group.results.map((result) => {
            const index = runningIndex++;
            const subtitle = resultSubtitle(result);
            return (
              <button
                key={`${result.type}-${result.id}`}
                type="button"
                onClick={() => handleSelectResult(result)}
                className={`
                  w-full text-left px-3 py-2.5 rounded-lg transition-colors duration-150
                  ${
                    index === selectedIndex
                      ? 'bg-primary-50 dark:bg-primary-900/20 border-l-4 border-primary-500 dark:border-gold'
                      : 'hover:bg-gray-100 dark:hover:bg-dusk-700'
                  }
                `}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`
                    flex-shrink-0 w-9 h-9 rounded-lg flex items-center justify-center
                    ${
                      index === selectedIndex
                        ? 'bg-primary-100 dark:bg-primary-800 text-primary-600 dark:text-gold'
                        : 'bg-gray-100 dark:bg-dusk-700 text-gray-600 dark:text-dusk-400'
                    }
                  `}
                  >
                    <Icon name={iconForType(result.type)} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-gray-900 dark:text-white truncate">
                      {result.title}
                    </div>
                    {subtitle && (
                      <div className="text-sm text-gray-500 dark:text-dusk-400 truncate">
                        {subtitle}
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  ) : null;

  const quickActionsNode =
    quickActions.length === 0 ? null : (
      <div className={`p-2 ${resultsFirst ? 'border-t' : 'border-b'} border-gray-100 dark:border-dusk-700`}>
        <div className="px-3 py-1.5">
          <span className="text-gray-500 dark:text-dusk-400 eyebrow">Quick actions</span>
        </div>
        {quickActions.map((action, actionIndex) => {
          const active = selectedIndex === actionsOffset + actionIndex;
          return (
            <button
              key={action.id}
              type="button"
              onClick={() => runQuickAction(action)}
              className={`w-full text-left px-3 py-2 rounded-lg transition-colors flex items-center justify-between gap-2 ${
                active
                  ? 'bg-primary-50 dark:bg-primary-900/20'
                  : 'hover:bg-gray-100 dark:hover:bg-dusk-700'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon name={action.icon} size={16} className="text-primary-600 dark:text-gold shrink-0" />
                <span className="text-sm font-medium text-gray-800 dark:text-dusk-200 truncate">
                  {action.label}
                </span>
              </span>
              <span className="text-xs text-gray-400 dark:text-dusk-400 shrink-0">{action.hint}</span>
            </button>
          );
        })}
      </div>
    );

  const isBusy = isLoading || (showOfflineView && isOfflineSearching);

  return (
    <div className={`relative ${compact ? 'w-full max-w-md' : 'w-full max-w-2xl mx-auto'}`}>
      {/* Search Input */}
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <Icon name="search" className="text-gray-400 dark:text-dusk-400" />
        </div>
        <input
          ref={inputRef}
          type="text"
          name="search"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShowResults(true);
          }}
          onFocus={() => setShowResults(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search trips, places, bookings, photos…"
          aria-label="Search trips, places, bookings, photos"
          className={`
            w-full pl-10 pr-12 ${compact ? 'py-2 text-base lg:text-sm' : 'py-3 text-base'}
            border border-charcoal/15 dark:border-dusk-600
            bg-cream/60 dark:bg-dusk-800
            text-gray-900 dark:text-white
            rounded-xl
            focus:outline-none focus:bg-white dark:focus:bg-dusk-800 focus:ring-2 focus:ring-primary-500/50 dark:focus:ring-gold/50
            focus:border-primary-500 dark:focus:border-gold
            transition-colors duration-150
          `}
        />
        <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
          {isBusy ? (
            <div className="w-5 h-5 border-2 border-primary-500 dark:border-gold border-t-transparent rounded-full animate-spin" />
          ) : query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setResults([]);
                setIsUsingOfflineSearch(false);
                clearOfflineResults();
              }}
              className="text-gray-400 hover:text-gray-600 dark:hover:text-dusk-300"
              aria-label="Clear search"
            >
              <Icon name="close" />
            </button>
          ) : (
            <kbd className="[@media(pointer:coarse)]:hidden px-2 py-0.5 text-[11px] font-semibold text-slate dark:text-dusk-300 bg-white dark:bg-dusk-700 border border-charcoal/15 dark:border-dusk-600 rounded-md">
              ⌘K
            </kbd>
          )}
        </div>
      </div>

      {/* Results & Quick Actions Dropdown */}
      {showResults && (
        <div
          ref={resultsRef}
          className={`${
            embedded ? 'relative' : 'absolute top-full left-0 right-0 max-h-96 overflow-y-auto z-[70]'
          } mt-2 bg-white dark:bg-dusk-800 border border-charcoal/10 dark:border-dusk-700 rounded-xl shadow-xl animate-slide-in`}
        >
          {/* Recent Searches */}
          {!query && recentSearches.length > 0 && (
            <div className="p-2">
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-gray-500 dark:text-dusk-400 eyebrow">
                  Recent searches
                </span>
                <button
                  type="button"
                  onClick={clearRecentSearches}
                  className="text-xs text-gray-500 hover:text-gray-700 dark:text-dusk-400 dark:hover:text-dusk-300"
                >
                  Clear
                </button>
              </div>
              {recentSearches.map((search) => (
                <button
                  type="button"
                  key={search}
                  onClick={() => handleRecentSearch(search)}
                  className="w-full text-left px-3 py-2 hover:bg-gray-100 dark:hover:bg-dusk-700 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Icon name="history" size={16} className="text-gray-400" />
                    <span className="text-sm text-gray-700 dark:text-dusk-300">{search}</span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Offline IndexedDB search fallback vs online search results */}
          {showOfflineView ? (
            <>
              <OfflineSearchResults
                results={offlineResults}
                groupedResults={offlineGroupedResults}
                query={query}
                isSearching={isOfflineSearching}
                isOfflineMode={true}
                lastIndexed={lastIndexed}
                error={offlineError}
                selectedIndex={selectedIndex}
                showGrouped={true}
                maxPerGroup={OFFLINE_MAX_PER_GROUP}
                onSelect={handleSelectOfflineResult}
              />
              {quickActionsNode}
            </>
          ) : (
            <>
              {/* Search results sit above quick actions while searching */}
              {resultsFirst && renderedResults}
              {quickActionsNode}
              {!resultsFirst && renderedResults}

              {/* No Results */}
              {query && !isLoading && results.length === 0 && quickActions.length === 0 && (
                <div className="p-6 text-center">
                  <Icon name="search" size={36} className="mx-auto mb-2 text-gray-400 dark:text-dusk-400" />
                  <p className="text-sm text-gray-600 dark:text-dusk-400 font-medium">Nothing matches &ldquo;{query}&rdquo;. Try a different spelling.</p>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Click outside to close */}
      {showResults && !embedded && (
        <div
          className="fixed inset-0 z-[60]"
          aria-hidden="true"
          onClick={() => {
            setShowResults(false);
            onClose?.();
          }}
        />
      )}
    </div>
  );
}
