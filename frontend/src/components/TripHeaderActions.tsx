import Icon from './ui/Icon';
import { lazy, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import tripService from '../services/trip.service';
import { EllipsisVerticalIcon } from './icons';
import { useAddAnythingStore } from '../store/addAnythingStore';
import { useTripEditAccess } from '../hooks/useTripEditAccess';
import LazyDialog from './shared/LazyDialog';
import OfflineDownloadButton from './pwa/OfflineDownloadButton';
import OfflineDownloadModal from './pwa/OfflineDownloadModal';

const importCsvWizard = () => import('./BulkImportModal');
const BulkImportModal = lazy(importCsvWizard);

interface TripHeaderActionsProps {
  tripId: number;
  tripTitle?: string;
  tagsCount: number;
  onManageTags: () => void;
  onShare?: () => void;
  onDuplicate: () => void;
  /** Current archived state; enables the Archive / Unarchive item in the phone menu. */
  archived?: boolean;
  /**
   * `overlay` styles the trigger for use on top of a cover photo. `compact` is the
   * Chronicle header: Share and Edit trip stay visible (icon-only on phones) and
   * everything else lives in one overflow menu at every width.
   */
  variant?: 'overlay' | 'plain' | 'compact';
  /** With `compact`: the header has a cover photo behind it, so the buttons go dark glass. */
  onPhoto?: boolean;
}

/**
 * Secondary actions for the trip header.
 *
 * On phones these collapse into a single overflow menu: rendered inline they
 * stacked vertically (four full-width buttons) and pushed the trip's own
 * content below the fold, while none of them is something a mid-trip user
 * reaches for often. From `sm` up they render inline as before.
 */
export default function TripHeaderActions({
  tripId,
  tripTitle,
  tagsCount,
  onManageTags,
  onShare,
  onDuplicate,
  archived,
  variant = 'plain',
  onPhoto = false,
}: TripHeaderActionsProps) {
  const compact = variant === 'compact';
  // Editing the trip's details is for people who can edit it; the server enforces the same.
  const { canEdit, isOwner } = useTripEditAccess(tripId);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // Which edge of the trigger the menu hangs from. The header wraps on
  // phones, so the trigger can sit at the left edge of the screen (below the
  // title) or at the right (beside it); a right-anchored menu opened from the
  // left edge ran off screen.
  const [menuAlign, setMenuAlign] = useState<'left' | 'right'>('right');
  const [isCsvImportOpen, setIsCsvImportOpen] = useState(false);
  const [isOfflineDownloadOpen, setIsOfflineDownloadOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const archiveMutation = useMutation({
    mutationFn: (nextArchived: boolean) => tripService.updateTrip(tripId, { archived: nextArchived }),
    onSuccess: (_data, nextArchived) => {
      toast.success(nextArchived ? 'Trip archived.' : 'Trip unarchived.');
    },
    onError: () => {
      toast.error("Couldn't update trip. Try again.");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
    },
  });

  useEffect(() => {
    if (!isMenuOpen) return;

    // Fetch the CSV wizard while the menu is open. A failure is reported when it is chosen.
    importCsvWizard().catch(() => {});

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMenuOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMenuOpen]);

  const triggerClasses =
    variant === 'overlay'
      ? 'bg-white/20 hover:bg-white/30 backdrop-blur-sm border border-white/40 text-white'
      : 'bg-white/80 hover:bg-white dark:bg-navy-800/80 dark:hover:bg-navy-700 border border-primary-100 dark:border-gold/20 text-charcoal dark:text-warm-gray';

  const menuItemClasses =
    'flex w-full items-center gap-3 px-4 py-3 text-sm font-medium text-left text-charcoal dark:text-warm-gray hover:bg-parchment dark:hover:bg-navy-700 transition-colors';

  const dialogs = (
    <>
      {/* Launched from the menu, but rendered outside it: the menu's contents unmount when it
          closes, and choosing an item closes it. A dialog owned by something inside the menu was
          unmounted by the same tap that opened it. */}
      {isCsvImportOpen && (
        <LazyDialog onError={() => setIsCsvImportOpen(false)}>
          <BulkImportModal isOpen={isCsvImportOpen} onClose={() => setIsCsvImportOpen(false)} tripId={tripId} />
        </LazyDialog>
      )}

      {/* Same reason: owned here, outside the menu, so choosing "Offline copy" keeps the modal open. */}
      {isOfflineDownloadOpen && (
        <OfflineDownloadModal
          isOpen={isOfflineDownloadOpen}
          onClose={() => setIsOfflineDownloadOpen(false)}
          tripId={tripId}
          tripTitle={tripTitle}
        />
      )}
    </>
  );

  /** The Add anything sheet is mounted once at the app root; this just opens it with the trip picked. */
  const importBooking = () => useAddAnythingStore.getState().open({ tripId });

  const openMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (!isMenuOpen) {
      const rect = event.currentTarget.getBoundingClientRect();
      setMenuAlign(rect.left + rect.width / 2 < window.innerWidth / 2 ? 'left' : 'right');
    }
    setIsMenuOpen((open) => !open);
  };

  if (compact) {
    const photoGlass = 'bg-navy-950/60 hover:bg-navy-950/80 backdrop-blur-sm border border-white/30 text-white';
    const compactButton = `${
      onPhoto
        ? `btn inline-flex items-center justify-center gap-2 ${photoGlass}`
        : 'btn btn-secondary'
    } !px-3 sm:!px-4 !py-2 text-sm min-h-[44px] min-w-[44px] [@media(pointer:fine)]:min-h-[40px]`;
    return (
      <>
        <div className="flex items-center gap-2 flex-none">
          {onShare && (
            <button type="button" onClick={onShare} className={compactButton} aria-label="Share trip">
              <Icon name="share" size={16} className="flex-shrink-0" />
              <span className="hidden sm:inline">Share</span>
            </button>
          )}
          {canEdit && (
            <Link to={`/trips/${tripId}/edit`} className={compactButton} aria-label="Edit trip">
              <Icon name="edit" size={16} className="flex-shrink-0 sm:hidden" />
              <span className="hidden sm:inline">Edit trip</span>
            </Link>
          )}
          <div className="relative flex-none" ref={menuRef}>
            <button
              type="button"
              onClick={openMenu}
              aria-haspopup="menu"
              aria-expanded={isMenuOpen}
              aria-label="More trip actions"
              className={`flex h-11 w-11 items-center justify-center rounded-lg transition-colors [@media(pointer:fine)]:h-10 [@media(pointer:fine)]:w-10 ${onPhoto ? photoGlass : triggerClasses}`}
            >
              <EllipsisVerticalIcon className="h-5 w-5" />
            </button>
            {isMenuOpen && (
              <div
                role="menu"
                className={`absolute ${menuAlign === 'left' ? 'left-0' : 'right-0'} top-12 z-40 w-56 overflow-hidden rounded-xl border border-primary-100 bg-white shadow-xl dark:border-gold/20 dark:bg-navy-800`}
              >
                <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); onManageTags(); }}>
                  Manage tags ({tagsCount})
                </button>
                {isOwner && (
                  <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); importBooking(); }}>
                    Import booking
                  </button>
                )}
                <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); setIsCsvImportOpen(true); }}>
                  Import CSV
                </button>
                <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); setIsOfflineDownloadOpen(true); }}>
                  Offline copy
                </button>
                <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); onDuplicate(); }}>
                  Duplicate trip
                </button>
                {archived !== undefined && (
                  <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); archiveMutation.mutate(!archived); }}>
                    {archived ? 'Unarchive trip' : 'Archive trip'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        {dialogs}
      </>
    );
  }

  const inlineButton =
    'btn btn-secondary flex items-center justify-center gap-2 text-sm sm:text-base px-3 sm:px-4 py-2 whitespace-nowrap';

  return (
    <>
      {/* Mobile: single overflow menu */}
      <div className="sm:hidden relative flex-none" ref={menuRef}>
        <button
          type="button"
          onClick={openMenu}
          aria-haspopup="menu"
          aria-expanded={isMenuOpen}
          aria-label="Trip actions"
          className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${triggerClasses}`}
        >
          <EllipsisVerticalIcon className="h-5 w-5" />
        </button>

        {isMenuOpen && (
          <div
            role="menu"
            className={`absolute ${menuAlign === 'left' ? 'left-0' : 'right-0'} top-12 z-40 w-56 overflow-hidden rounded-xl border border-primary-100 bg-white shadow-xl dark:border-gold/20 dark:bg-navy-800`}
          >
            {canEdit && (
              <Link role="menuitem" to={`/trips/${tripId}/edit`} className={menuItemClasses} onClick={() => setIsMenuOpen(false)}>
                Edit trip
              </Link>
            )}
            <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); onManageTags(); }}>
              Manage tags ({tagsCount})
            </button>
            {isOwner && (
              <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); importBooking(); }}>
                Import booking
              </button>
            )}
            <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); setIsCsvImportOpen(true); }}>
              Import CSV
            </button>
            {onShare && (
              <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); onShare(); }}>
                Share
              </button>
            )}
            <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); setIsOfflineDownloadOpen(true); }}>
              Offline copy
            </button>
            <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); onDuplicate(); }}>
              Duplicate trip
            </button>
            {archived !== undefined && (
              <button type="button" role="menuitem" className={menuItemClasses} onClick={() => { setIsMenuOpen(false); archiveMutation.mutate(!archived); }}>
                {archived ? 'Unarchive trip' : 'Archive trip'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tablet and up: inline buttons */}
      {/* Order: change the trip (edit, tags), bring things in (imports), send
          it out (share, offline copy; the page's export button follows this group). */}
      <div className="hidden sm:flex flex-row gap-2 flex-shrink-0">
        {canEdit && (
          <Link to={`/trips/${tripId}/edit`} className={inlineButton}>
            <Icon name="edit" className="w-4 h-4 flex-shrink-0" />
            Edit trip
          </Link>
        )}

        <button type="button" onClick={onManageTags} className={inlineButton}>
          <Icon name="tag" className="w-4 h-4 flex-shrink-0" />
          Manage tags ({tagsCount})
        </button>

        {isOwner && (
          <button type="button" onClick={importBooking} className={inlineButton}>
            <Icon name="upload" className="w-4 h-4 flex-shrink-0" />
            Import booking
          </button>
        )}

        <button type="button" onClick={() => setIsCsvImportOpen(true)} className={inlineButton}>
          <Icon name="upload" className="w-4 h-4 flex-shrink-0" />
          Import CSV
        </button>

        {onShare && (
          <button type="button" onClick={onShare} className={inlineButton} aria-label="Share trip">
            <Icon name="share" className="w-4 h-4 flex-shrink-0" />
            Share
          </button>
        )}

        <OfflineDownloadButton tripId={tripId} tripTitle={tripTitle} compact />
      </div>

      {dialogs}
    </>
  );
}
