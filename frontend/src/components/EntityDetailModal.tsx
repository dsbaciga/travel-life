import { useState, useEffect, useCallback, useRef } from 'react';
import Icon from './ui/Icon';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { tripLinks } from '../utils/tripLinks';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { EntityType } from '../types/entityLink';
import { ENTITY_TYPE_CONFIG, TRIP_ITEM_TYPE_FOR_ENTITY } from '../lib/entityConfig';
import { useCloseOverlay, useOverlayRoot } from '../hooks/useOverlayRoot';
import { pushModal, popModal, isTopModal } from '../utils/modalStack';
import type { PdfImport } from '../types/pdfImport';
import type { CustomItem } from '../types/customItem';
import type { SavedLink } from '../types/savedLink';
import type { Location } from '../types/location';
import type { Activity } from '../types/activity';
import type { Lodging } from '../types/lodging';
import type { Transportation } from '../types/transportation';
import type { JournalEntry } from '../types/journalEntry';
import type { Photo, AlbumWithPhotos } from '../types/photo';
import { isAxiosError } from 'axios';
import { fetchEntityData, TripTimezoneContext } from './entity-detail/entityDetailHelpers';
import {
  ActivityDetails,
  CustomItemDetails,
  JournalDetails,
  LocationDetails,
  LodgingDetails,
  PdfImportDetails,
  SavedLinkDetails,
  TransportationDetails,
} from './entity-detail/EntityDetailViews';
import { AlbumDetails, PhotoDetails } from './entity-detail/EntityPhotoDetailViews';

interface EntityDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  tripId: number;
  entityType: EntityType;
  entityId: number;
}

export default function EntityDetailModal({
  isOpen,
  onClose,
  tripId,
  entityType,
  entityId,
}: EntityDetailModalProps) {
  const navigate = useNavigate();
  const overlayRoot = useOverlayRoot();
  const closeOverlay = useCloseOverlay();
  const modalRef = useRef<HTMLDivElement>(null);
  const modalStackIdRef = useRef<number | null>(null);
  const triggerElementRef = useRef<HTMLElement | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);

  const config = ENTITY_TYPE_CONFIG[entityType];
  const queryClient = useQueryClient();
  const tripTimezone = queryClient.getQueryData<{ timezone?: string | null }>(['trip', tripId])?.timezone ?? null;

  // Fetch entity data
  const {
    data: entity,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['entity', entityType, entityId],
    queryFn: () => fetchEntityData(entityType, entityId),
    enabled: isOpen,
  });

  // Handle keyboard events including focus trap
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // Another dialog opened above this one owns the keyboard.
      if (!isTopModal(modalStackIdRef.current)) return;

      if (e.key === 'Escape') {
        // Keep this Escape from also closing what the modal was opened from.
        e.stopImmediatePropagation();
        onClose();
        return;
      }

      // Focus trap - Tab key handling
      if (e.key === 'Tab' && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          // Shift + Tab: if on first element, go to last
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement?.focus();
          }
        } else {
          // Tab: if on last element, go to first
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement?.focus();
          }
        }
      }
    },
    [onClose]
  );

  // Shared modal stack: ref-counted scroll lock, and Escape closes only the topmost dialog.
  useEffect(() => {
    if (!isOpen) return;
    const id = pushModal();
    modalStackIdRef.current = id;
    return () => {
      popModal(id);
      modalStackIdRef.current = null;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      // Store the currently focused element to restore later
      triggerElementRef.current = document.activeElement as HTMLElement;

      document.addEventListener('keydown', handleKeyDown);

      // Focus the modal when it opens
      setTimeout(() => {
        const closeButton = modalRef.current?.querySelector<HTMLElement>('button[aria-label="Close"]');
        closeButton?.focus();
      }, 0);

      return () => {
        document.removeEventListener('keydown', handleKeyDown);
        // Return focus to the trigger element
        triggerElementRef.current?.focus();
      };
    }
  }, [isOpen, handleKeyDown]);

  // Handle edit button - open the entity where the trip page shows it
  const handleEdit = () => {
    setIsNavigating(true);
    onClose();
    closeOverlay();
    // Albums have their own detail page
    if (entityType === 'PHOTO_ALBUM') {
      navigate(`/trips/${tripId}/albums/${entityId}?edit=true`);
    } else {
      const itemType = TRIP_ITEM_TYPE_FOR_ENTITY[entityType];
      if (itemType) {
        // The Chronicle opens the item, or the view that holds it.
        navigate(tripLinks.itemUrl(tripId, { type: itemType, id: entityId }));
      } else if (entityType === 'LOCATION') {
        navigate(tripLinks.placeUrl(tripId, entityId));
      }
    }
  };

  // Render entity details based on type
  const renderDetails = () => {
    if (!entity) return null;

    switch (entityType) {
      case 'LOCATION':
        return <LocationDetails entity={entity as Location} />;
      case 'ACTIVITY':
        return <ActivityDetails entity={entity as Activity} />;
      case 'LODGING':
        return <LodgingDetails entity={entity as Lodging} />;
      case 'TRANSPORTATION':
        return <TransportationDetails entity={entity as Transportation} />;
      case 'JOURNAL_ENTRY':
        return <JournalDetails entity={entity as JournalEntry} />;
      case 'PHOTO':
        return <PhotoDetails entity={entity as Photo} />;
      case 'PHOTO_ALBUM':
        return <AlbumDetails entity={entity as AlbumWithPhotos} />;
      case 'SAVED_LINK':
        return <SavedLinkDetails entity={entity as SavedLink} />;
      case 'CUSTOM_ITEM':
        return <CustomItemDetails entity={entity as CustomItem} />;
      case 'PDF_IMPORT':
        return <PdfImportDetails entity={entity as PdfImport} />;
      default:
        return <p>Unknown entity type</p>;
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entity-detail-modal-title"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal */}
      <div
        ref={modalRef}
        className="relative bg-white dark:bg-dusk-800 rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-gray-200 dark:border-dusk-700 flex-shrink-0">
          <h2
            id="entity-detail-modal-title"
            className="text-lg sm:text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2"
          >
            <Icon name={config.icon} />
            <span>{config.label} Details</span>
          </h2>
          <button
            onClick={onClose}
            type="button"
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] p-2 flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-dusk-200 transition-colors rounded-lg hover:bg-gray-100 dark:hover:bg-dusk-700"
          >
            <Icon name="close" size={24} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            </div>
          ) : error ? (
            <div className="text-center py-8 text-red-500 dark:text-red-400">
              {/* An import belongs to whoever uploaded it, so others on the trip get a 404. */}
              {entityType === 'PDF_IMPORT' && isAxiosError(error) && error.response?.status === 404
                ? 'Only the person who imported this file can open it.'
                : "Couldn't load details. Try again."}
            </div>
          ) : (
            <TripTimezoneContext.Provider value={tripTimezone}>{renderDetails()}</TripTimezoneContext.Provider>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 p-4 sm:p-6 border-t border-gray-200 dark:border-dusk-700 flex-shrink-0 bg-gray-50 dark:bg-dusk-800/50">
          {/* An import has nothing to edit and no page of its own on the trip. */}
          {entityType !== 'PDF_IMPORT' && <button
            type="button"
            onClick={handleEdit}
            disabled={isNavigating}
            className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-dusk-300 bg-white dark:bg-dusk-700 border border-gray-300 dark:border-dusk-600 rounded-lg hover:bg-gray-50 dark:hover:bg-dusk-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isNavigating ? 'Loading' : 'Edit'}
          </button>}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    overlayRoot
  );
}
