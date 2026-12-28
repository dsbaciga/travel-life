import { useState, useEffect, useRef } from 'react';
import Icon from './ui/Icon';
import { useMutation } from '@tanstack/react-query';
import entityLinkService from '../services/entityLink.service';
import { useInvalidateEntityLinks } from '../hooks/useInvalidateEntityLinks';
import type { EnrichedEntityLink, LinkRelationship } from '../types/entityLink';
import {
  ENTITY_TYPE_CONFIG,
  RELATIONSHIP_CONFIG,
  ALL_RELATIONSHIP_TYPES,
  getRelationshipLabel,
} from '../lib/entityConfig';
import toast from 'react-hot-toast';
import { getApiErrorMessage } from '../lib/errors';
import { pushModal, popModal, isTopModal } from '../utils/modalStack';

/** Selector for all focusable elements within a modal */
const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface LinkEditModalProps {
  tripId: number;
  link: EnrichedEntityLink;
  onClose: () => void;
  onSuccess: () => void;
}

export default function LinkEditModal({
  tripId,
  link,
  onClose,
  onSuccess,
}: LinkEditModalProps) {
  const [relationship, setRelationship] = useState<LinkRelationship>(link.relationship);
  const [notes, setNotes] = useState(link.notes || '');
  const invalidateEntityLinks = useInvalidateEntityLinks();
  const modalRef = useRef<HTMLDivElement>(null);
  const triggerElementRef = useRef<HTMLElement | null>(null);
  const modalStackIdRef = useRef<number | null>(null);

  // Handle keyboard events including focus trap. Only the topmost dialog responds.
  const handleKeyDown = (e: KeyboardEvent) => {
    if (!isTopModal(modalStackIdRef.current)) return;

    // Escape to close
    if (e.key === 'Escape') {
      // Another listener on document may still run for this event; it must not also close
      e.stopImmediatePropagation();
      onClose();
      return;
    }

    // Focus trap - keep Tab navigation within the modal
    if (e.key === 'Tab' && modalRef.current) {
      const focusableElements = modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusableElements.length === 0) return;

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (e.shiftKey && document.activeElement === firstElement) {
        e.preventDefault();
        lastElement.focus();
      } else if (!e.shiftKey && document.activeElement === lastElement) {
        e.preventDefault();
        firstElement.focus();
      }
    }
  };
  const handleKeyDownRef = useRef(handleKeyDown);
  useEffect(() => {
    handleKeyDownRef.current = handleKeyDown;
  });

  // Register once per mount: the dialog is only rendered while open, and the stack owns the scroll lock.
  useEffect(() => {
    const modalId = pushModal();
    modalStackIdRef.current = modalId;

    // Store the currently focused element to restore later
    triggerElementRef.current = document.activeElement as HTMLElement;

    // Focus the first focusable input (the select dropdown)
    const focusTimer = setTimeout(() => {
      const firstInput = modalRef.current?.querySelector<HTMLElement>('select, input, textarea');
      firstInput?.focus();
    }, 0);

    const listener = (e: KeyboardEvent) => handleKeyDownRef.current(e);
    document.addEventListener('keydown', listener);

    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('keydown', listener);
      popModal(modalId);
      modalStackIdRef.current = null;
      // Return focus to the trigger element
      triggerElementRef.current?.focus();
    };
  }, []);

  const updateMutation = useMutation({
    mutationFn: () =>
      entityLinkService.updateLink(tripId, link.id, {
        relationship,
        notes: notes.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Link updated');
      // The relationship label is rendered on both linked entities.
      invalidateEntityLinks(tripId);
    },
    onError: (error: unknown) => {
      const message = getApiErrorMessage(error, "Couldn't update link. Try again.");
      toast.error(message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Passed to mutate() so it is skipped if this dialog has closed by the time a save paused
    // offline goes through; otherwise it would close whichever dialog is open then.
    updateMutation.mutate(undefined, { onSuccess: () => onSuccess() });
  };

  const sourceConfig = ENTITY_TYPE_CONFIG[link.sourceType];
  const targetConfig = ENTITY_TYPE_CONFIG[link.targetType];
  const sourceName = link.sourceEntity?.name || link.sourceEntity?.title || link.sourceEntity?.caption || `ID: ${link.sourceId}`;
  const targetName = link.targetEntity?.name || link.targetEntity?.title || link.targetEntity?.caption || `ID: ${link.targetId}`;

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-50 z-[90] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-edit-title"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="bg-white dark:bg-dusk-800 rounded-lg shadow-xl max-w-md w-full"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-dusk-700">
          <h3 id="link-edit-title" className="text-lg font-semibold text-gray-900 dark:text-white">
            Edit link
          </h3>
          <button
            onClick={onClose}
            type="button"
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] p-2 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-700 dark:text-dusk-400 dark:hover:text-dusk-200 hover:bg-gray-100 dark:hover:bg-dusk-700"
          >
            <Icon name="close" size={24} />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {/* Link visualization */}
          <div className="flex items-center justify-center gap-2 p-3 bg-gray-50 dark:bg-dusk-700/50 rounded-lg">
            <div className="text-center">
              <Icon name={sourceConfig.icon} />
              <div className="text-xs text-gray-600 dark:text-dusk-400 mt-1 max-w-[100px] truncate">
                {sourceName}
              </div>
            </div>
            <div className="flex items-center gap-1 text-gray-400">
              <Icon name="forward" size={16} />
            </div>
            <div className="text-center">
              <Icon name={targetConfig.icon} />
              <div className="text-xs text-gray-600 dark:text-dusk-400 mt-1 max-w-[100px] truncate">
                {targetName}
              </div>
            </div>
          </div>

          {/* Relationship type */}
          <div>
            <label htmlFor="link-edit-relationship" className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1">
              Relationship type
            </label>
            <select
              id="link-edit-relationship"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value as LinkRelationship)}
              className="input w-full"
            >
              {ALL_RELATIONSHIP_TYPES.map((type) => (
                <option key={type} value={type}>
                  {getRelationshipLabel(type)} - {RELATIONSHIP_CONFIG[type].description}
                </option>
              ))}
            </select>
          </div>

          {/* Notes */}
          <div>
            <label htmlFor="link-edit-notes" className="block text-sm font-medium text-gray-700 dark:text-dusk-300 mb-1">
              Notes (optional)
            </label>
            <textarea
              id="link-edit-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add a note about this link…"
              rows={3}
              maxLength={1000}
              className="input w-full resize-none"
            />
            <p className="text-xs text-gray-500 dark:text-dusk-400 mt-1">
              {notes.length}/1000 characters
            </p>
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary flex-1"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="btn btn-primary flex-1"
            >
              {updateMutation.isPending ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
