import { lazy, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Icon, { type IconName } from './ui/Icon';
import { useActiveTrip, getDayOfTrip } from '../hooks/useActiveTrip';
import { useTimezoneResolver } from '../hooks/useTimezoneResolver';
import { useAuthStore } from '../store/authStore';
import { dayKeyInTimezone } from '../utils/timezone';
import { tripLinks } from '../utils/tripLinks';
import { useAddAnythingStore } from '../store/addAnythingStore';
import {
  describeParsedCapture,
  parseQuickCapture,
  withoutCost,
  type QuickCapturePrefill,
} from '../utils/quickCaptureParser';
import { useShowBudget } from '../hooks/useShowBudget';
import quickCaptureService from '../services/quickCapture.service';
import savedLinkService from '../services/savedLink.service';
import { getApiErrorMessage } from '../lib/errors';
import LazyDialog from './shared/LazyDialog';
import type { ComposerItemType } from './chronicle/TripItemComposerModal';

// This sheet is part of the navbar, so a static import would put the whole composer (Markdown,
// Immich browser, every item form) in the bundle each page loads, the sign-in page included.
const importComposer = () => import('./chronicle/TripItemComposerModal');
const TripItemComposerModal = lazy(importComposer);

interface CaptureSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

interface CaptureOption {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
  /** If set, opens the unified TripItemComposerModal in-place instead of navigating away. */
  composerType?: ComposerItemType;
  /** The Chronicle view to open instead, with its add form or dialog already open. */
  view?: 'places' | 'photos';
}

const CAPTURE_OPTIONS: CaptureOption[] = [
  {
    id: 'activity',
    label: 'Activity',
    hint: 'Sightseeing, tour, or stop',
    icon: 'activity',
    composerType: 'activity',
  },
  {
    id: 'food',
    label: 'Food & Drink',
    hint: 'Log a meal or restaurant',
    icon: 'foodLog',
    composerType: 'food',
  },
  {
    id: 'expense',
    label: 'Expense',
    hint: 'Log spending on the go',
    icon: 'wallet',
    composerType: 'expense',
  },
  {
    id: 'journal',
    label: 'Journal note',
    hint: 'Write about today',
    icon: 'journal',
    composerType: 'journal',
  },
  {
    id: 'lodging',
    label: 'Stay',
    hint: 'Where you stayed',
    icon: 'lodging',
    composerType: 'lodging',
  },
  {
    id: 'transportation',
    label: 'Transport',
    hint: 'Flights, trains, drives',
    icon: 'transportation',
    composerType: 'transportation',
  },
  {
    id: 'location',
    label: 'Place',
    hint: 'A place you visited',
    icon: 'place',
    view: 'places',
  },
  {
    id: 'photos',
    label: 'Photos',
    hint: 'Upload from camera roll',
    icon: 'photo',
    view: 'photos',
  },
];

/**
 * Quick-capture sheet (bottom sheet on phones/tablets, centered dialog on desktop)
 * filed against the trip the traveller is in or their active trip.
 *
 * Includes a natural-language quick-entry bar with instant offline parsing and an
 * optional configured-LLM fallback, opening TripItemComposerModal in-place.
 */
export default function CaptureSheet({ isOpen, onClose }: CaptureSheetProps) {
  const navigate = useNavigate();
  const openAddAnything = useAddAnythingStore((state) => state.open);
  const queryClient = useQueryClient();
  const resolveTz = useTimezoneResolver();
  const baseCurrency = useAuthStore((state) => state.user?.baseCurrency) || 'USD';
  const showCosts = useShowBudget();
  const [inlineComposerType, setInlineComposerType] = useState<ComposerItemType | null>(null);
  const [inlinePrefill, setInlinePrefill] = useState<QuickCapturePrefill | null>(null);
  const [quickInput, setQuickInput] = useState('');
  const [isParsingQuick, setIsParsingQuick] = useState(false);

  // Keep active trip query enabled while either the sheet or inline composer is open.
  const { trip, isLoading } = useActiveTrip({ enabled: isOpen || inlineComposerType !== null });
  const entryCurrency = trip?.defaultCurrency || baseCurrency;
  const sheetRef = useRef<HTMLDivElement>(null);
  const quickInputRef = useRef<HTMLInputElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  // Set when the sheet closes to hand off to the composer, which takes focus itself.
  const openingComposer = useRef(false);

  const dayOfTrip = useMemo(() => getDayOfTrip(trip), [trip]);
  const tripTimezone = resolveTz(trip?.timezone);
  const todayKey = useMemo(
    () => dayKeyInTimezone(new Date().toISOString(), tripTimezone) ?? new Date().toISOString().slice(0, 10),
    [tripTimezone]
  );

  const parsedQuick = useMemo(
    () => {
      const parsed = parseQuickCapture(quickInput, { todayKey, defaultCurrency: entryCurrency });
      return parsed?.kind === 'item' && !showCosts
        ? { ...parsed, prefill: withoutCost(parsed.prefill, quickInput) }
        : parsed;
    },
    [quickInput, todayKey, entryCurrency, showCosts]
  );

  // Fetch the composer while the traveller is choosing, so picking an item opens it at once.
  // A failure here is not reported: opening the composer asks again and reports its own.
  useEffect(() => {
    if (isOpen) importComposer().catch(() => {});
  }, [isOpen]);

  // Reset quick input on close
  useEffect(() => {
    if (!isOpen) {
      setQuickInput('');
      setIsParsingQuick(false);
    }
  }, [isOpen]);

  // Close on Escape and hold focus inside the sheet while it is open.
  useEffect(() => {
    if (!isOpen) return;

    previouslyFocused.current = document.activeElement as HTMLElement | null;
    if (quickInputRef.current) {
      quickInputRef.current.focus();
    } else {
      const firstButton = sheetRef.current?.querySelector<HTMLElement>('button, a, input');
      firstButton?.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !sheetRef.current) return;

      const focusable = sheetRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled])'
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (openingComposer.current) {
        openingComposer.current = false;
        return;
      }
      previouslyFocused.current?.focus();
    };
  }, [isOpen, onClose]);

  const openInlineComposer = (type: ComposerItemType, prefill: QuickCapturePrefill | null = null) => {
    openingComposer.current = true;
    setInlinePrefill(prefill);
    setInlineComposerType(type);
    onClose();
  };

  const closeComposer = () => {
    setInlineComposerType(null);
    setInlinePrefill(null);
  };

  const handleCapture = (option: CaptureOption) => {
    if (!trip) return;
    if (option.composerType) {
      openInlineComposer(option.composerType, null);
      return;
    }
    if (option.view) {
      // Places opens with the add-place form, Photos with the Add photos dialog.
      navigate(
        tripLinks.viewUrl(trip.id, option.view, { action: option.view === 'places' ? 'new' : 'upload' })
      );
      onClose();
    }
  };

  const handleQuickSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickInput.trim();
    if (!trimmed || !trip || isParsingQuick) return;

    // 1. Instant local parse hit
    if (parsedQuick) {
      if (parsedQuick.kind === 'saved-link') {
        setIsParsingQuick(true);
        try {
          await savedLinkService.createSavedLink({
            url: parsedQuick.url,
            notes: parsedQuick.notes,
            tripId: trip.id,
          });
          queryClient.invalidateQueries({ queryKey: ['savedLinks'] });
          queryClient.invalidateQueries({ queryKey: ['savedLinksInboxCount'] });
          toast.success(`Link saved to ${trip.title}`);
          onClose();
        } catch (err) {
          toast.error(getApiErrorMessage(err, "Couldn't save link."));
        } finally {
          setIsParsingQuick(false);
        }
        return;
      }

      openInlineComposer(parsedQuick.prefill.type, parsedQuick.prefill);
      return;
    }

    // 2. Fallback to configured LLM when online
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      setIsParsingQuick(true);
      try {
        const res = await quickCaptureService.parseWithLlm({
          text: trimmed,
          todayKey,
          defaultCurrency: entryCurrency,
        });
        if (res.parsed) {
          const prefill = showCosts ? res.parsed : withoutCost(res.parsed, trimmed);
          openInlineComposer(prefill.type, prefill);
          return;
        }
      } catch {
        // Fall through to opening the composer with the raw title
      } finally {
        setIsParsingQuick(false);
      }
    }

    // 3. Always succeed gracefully: open Activity composer with the typed text as title
    openInlineComposer('activity', { type: 'activity', title: trimmed });
  };

  const subtitle = [
    dayOfTrip ? `Day ${dayOfTrip}` : null,
    trip?.status && !dayOfTrip ? trip.status : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
    {isOpen && (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label="Add to trip">
      <button
        type="button"
        className="absolute inset-0 h-full w-full cursor-default bg-black/50 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
        aria-label="Close capture menu"
        tabIndex={-1}
      />

      <div
        ref={sheetRef}
        className="absolute inset-x-0 bottom-0 max-h-[90vh] overflow-y-auto rounded-t-3xl bg-white shadow-xl border-t lg:border border-charcoal/10 dark:border-dusk-700 dark:bg-navy-800 safe-area-inset-bottom lg:inset-auto lg:left-1/2 lg:top-1/2 lg:w-full lg:max-w-md lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-2xl"
      >
        {/* Drag handle — mobile only */}
        <div className="flex justify-center pt-3 lg:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-gray-300 dark:bg-navy-600" />
        </div>

        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-3">
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-bold text-charcoal dark:text-warm-gray">
              {isLoading
                ? 'Loading…'
                : trip
                  ? `Add to ${trip.title}`
                  : 'Start a trip first'}
            </h2>
            {trip && subtitle && (
              <p className="truncate text-sm text-slate dark:text-warm-gray/70">{subtitle}</p>
            )}
            {!trip && !isLoading && (
              <p className="text-sm text-slate dark:text-warm-gray/70">
                Captures are filed against a trip.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-slate hover:bg-parchment dark:text-warm-gray dark:hover:bg-navy-700"
          >
            <Icon name="close" />
          </button>
        </div>

        {trip && (
          <form onSubmit={handleQuickSubmit} className="px-4 pb-3">
            <label htmlFor="capture-quick-entry" className="sr-only">
              Quick entry
            </label>
            <div className="flex items-center gap-2">
              <input
                ref={quickInputRef}
                id="capture-quick-entry"
                type="text"
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                disabled={isParsingQuick}
                placeholder={`Type e.g. "${showCosts ? 'ramen ¥1400 today' : 'gallery 10:15 today'}" or paste a link…`}
                className="input flex-1 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={!quickInput.trim() || isParsingQuick}
                className="btn btn-primary btn-sm shrink-0"
              >
                {isParsingQuick ? 'Parsing…' : 'Go'}
              </button>
            </div>
            {parsedQuick && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-primary-700 dark:text-gold">
                <Icon name="sparkle" size={14} />
                <span className="truncate">{describeParsedCapture(parsedQuick)}</span>
              </p>
            )}
          </form>
        )}

        <div className="px-3 pb-4">
          {/* Not tied to a trip: files, links and pasted bookings from anywhere. */}
          <button
            type="button"
            onClick={() => {
              openAddAnything();
              onClose();
            }}
            className="mb-1 flex w-full items-center gap-4 rounded-xl px-3 py-3 text-left transition-colors hover:bg-parchment active:bg-parchment dark:hover:bg-navy-700 dark:active:bg-navy-700"
          >
            <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-primary-600 text-white dark:bg-gold dark:text-navy-900">
              <Icon name="upload" size={24} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-body font-semibold text-charcoal dark:text-warm-gray">Add anything</span>
              <span className="block truncate text-sm text-slate dark:text-warm-gray/60">
                A booking, photo, link or pasted text
              </span>
            </span>
          </button>
          {trip ? (
            <ul className="flex flex-col">
              {CAPTURE_OPTIONS.filter((option) => showCosts || option.id !== 'expense').map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    onClick={() => handleCapture(option)}
                    className="flex w-full items-center gap-4 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-parchment active:bg-parchment dark:hover:bg-navy-700 dark:active:bg-navy-700"
                  >
                    <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-parchment text-primary-600 dark:bg-navy-900 dark:text-gold">
                      <Icon name={option.icon} size={22} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-body font-semibold text-charcoal dark:text-warm-gray">
                        {option.label}
                      </span>
                      <span className="block truncate text-sm text-slate dark:text-warm-gray/60">
                        {option.hint}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            !isLoading && (
              <button
                type="button"
                onClick={() => {
                  navigate('/trips/new');
                  onClose();
                }}
                className="btn btn-primary flex w-full items-center justify-center gap-2"
              >
                <Icon name="add" />
                New trip
              </button>
            )
          )}
        </div>
      </div>
    </div>
    )}
    {trip && inlineComposerType !== null && (
      <LazyDialog onError={closeComposer}>
        <TripItemComposerModal
          isOpen
          onClose={closeComposer}
          tripId={trip.id}
          tripTimezone={tripTimezone}
          dayKey={inlinePrefill?.dayKey ?? todayKey}
          initialType={inlineComposerType}
          initialTitle={inlinePrefill?.title ?? ''}
          initialNotes={inlinePrefill?.notes ?? ''}
          initialCost={inlinePrefill?.cost}
          initialCurrency={inlinePrefill?.currency}
          defaultCurrency={entryCurrency}
          initialTime={inlinePrefill?.time}
          initialTransportType={inlinePrefill?.transportType}
        />
      </LazyDialog>
    )}
    </>
  );
}
