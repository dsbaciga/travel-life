import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import Icon, { type IconName } from './ui/Icon';
import { useActiveTrip, getDayOfTrip } from '../hooks/useActiveTrip';
import { useTimezoneResolver } from '../hooks/useTimezoneResolver';
import { dayKeyInTimezone } from '../utils/timezone';
import { tripLinks } from '../utils/tripLinks';
import { useAddAnythingStore } from '../store/addAnythingStore';
import TripItemComposerModal, { type ComposerItemType } from './chronicle/TripItemComposerModal';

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
 * Bottom sheet listing what a traveller can capture, filed against the trip
 * they are in (or their active trip when opened from elsewhere).
 *
 * Structured items open the unified TripItemComposerModal in-place so capture
 * never navigates the user away from what they are doing.
 */
export default function CaptureSheet({ isOpen, onClose }: CaptureSheetProps) {
  const navigate = useNavigate();
  const openAddAnything = useAddAnythingStore((state) => state.open);
  const resolveTz = useTimezoneResolver();
  const [inlineComposerType, setInlineComposerType] = useState<ComposerItemType | null>(null);
  // Keep active trip query enabled while either the sheet or inline composer is open.
  const { trip, isLoading } = useActiveTrip({ enabled: isOpen || inlineComposerType !== null });
  const sheetRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  // Set when the sheet closes to hand off to the composer, which takes focus itself.
  const openingComposer = useRef(false);

  const dayOfTrip = useMemo(() => getDayOfTrip(trip), [trip]);
  const tripTimezone = resolveTz(trip?.timezone);
  const todayKey = useMemo(
    () => dayKeyInTimezone(new Date().toISOString(), tripTimezone),
    [tripTimezone]
  );

  // Close on Escape and hold focus inside the sheet while it is open.
  useEffect(() => {
    if (!isOpen) return;

    previouslyFocused.current = document.activeElement as HTMLElement | null;
    const firstButton = sheetRef.current?.querySelector<HTMLElement>('button, a');
    firstButton?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !sheetRef.current) return;

      const focusable = sheetRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href]'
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

  const handleCapture = (option: CaptureOption) => {
    if (!trip) return;
    if (option.composerType) {
      openingComposer.current = true;
      setInlineComposerType(option.composerType);
      onClose();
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

  const subtitle = [
    dayOfTrip ? `Day ${dayOfTrip}` : null,
    trip?.status && !dayOfTrip ? trip.status : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
    {isOpen && (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Add to trip">
      <button
        type="button"
        className="absolute inset-0 h-full w-full cursor-default bg-black/50 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
        aria-label="Close capture menu"
        tabIndex={-1}
      />

      <div
        ref={sheetRef}
        className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-white shadow-2xl dark:bg-navy-800 safe-area-inset-bottom lg:bottom-auto lg:top-20 lg:right-6 lg:left-auto lg:w-96 lg:rounded-2xl"
      >
        {/* Drag handle — visual affordance only; the sheet closes via the
            backdrop, the close button or Escape. */}
        <div className="flex justify-center pt-3" aria-hidden="true">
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
              {CAPTURE_OPTIONS.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    onClick={() => handleCapture(option)}
                    className="flex w-full items-center gap-4 rounded-xl px-3 py-3 text-left transition-colors hover:bg-parchment active:bg-parchment dark:hover:bg-navy-700 dark:active:bg-navy-700"
                  >
                    <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-parchment text-primary-600 dark:bg-navy-900 dark:text-gold">
                      <Icon name={option.icon} size={24} />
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
      <TripItemComposerModal
        isOpen
        onClose={() => setInlineComposerType(null)}
        tripId={trip.id}
        tripTimezone={tripTimezone}
        dayKey={todayKey}
        initialType={inlineComposerType}
      />
    )}
    </>
  );
}
