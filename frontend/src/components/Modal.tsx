import { useEffect, useCallback, useRef, useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './icons';
import Icon, { type IconName } from './ui/Icon';
import { pushModal, popModal, isTopModal } from '../utils/modalStack';

export interface ModalProps {
  /** Whether the modal is open */
  isOpen: boolean;
  /** Callback when modal should close */
  onClose: () => void;
  /** Modal title */
  title: string;
  /** Optional icon name (see `ui/Icon`) to show next to the title */
  icon?: IconName;
  /** Modal content */
  children: ReactNode;
  /** Optional footer content (buttons, etc.) */
  footer?: ReactNode;
  /** Maximum width of the modal */
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl' | '6xl';
  /** Whether to show the close button in header */
  showCloseButton?: boolean;
  /** Additional class names for the modal container */
  className?: string;
  /** Whether clicking the backdrop closes the modal */
  closeOnBackdropClick?: boolean;
  /** Whether pressing Escape closes the modal */
  closeOnEscape?: boolean;
  /** Z-index for the modal (default: 80) */
  zIndex?: number;
  // Form-specific props (for form modals)
  /** Form ID for Ctrl+S keyboard shortcut to submit */
  formId?: string;
  /** Whether to focus the first input element instead of the modal container */
  focusFirstInput?: boolean;
  /** Whether to show entrance animation */
  animate?: boolean;
}

/** Selector for all focusable elements within a modal */
const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const maxWidthClasses = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '4xl': 'max-w-4xl',
  '6xl': 'max-w-6xl',
};

/**
 * Reusable modal component with consistent styling, keyboard handling, and accessibility
 * 
 * @example
 * ```tsx
 * <Modal
 *   isOpen={showModal}
 *   onClose={() => setShowModal(false)}
 *   title="Edit Item"
 *   icon="edit"
 *   footer={
 *     <div className="flex gap-2">
 *       <button onClick={handleSave} className="btn btn-primary">Save</button>
 *       <button onClick={() => setShowModal(false)} className="btn btn-secondary">Cancel</button>
 *     </div>
 *   }
 * >
 *   <form>...</form>
 * </Modal>
 * ```
 */
export default function Modal({
  isOpen,
  onClose,
  title,
  icon,
  children,
  footer,
  maxWidth = '4xl',
  showCloseButton = true,
  className = '',
  closeOnBackdropClick = true,
  closeOnEscape = true,
  zIndex = 80,
  formId,
  focusFirstInput = false,
  animate = true,
}: ModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const hasFocusedRef = useRef(false);
  const triggerElementRef = useRef<HTMLElement | null>(null);
  const modalStackIdRef = useRef<number | null>(null);
  const generatedId = useId();
  const titleId = `modal-title-${generatedId}`;

  // Handle keyboard events including focus trap
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // Ignore keyboard events while another modal is stacked above this one
      if (!isTopModal(modalStackIdRef.current)) return;

      // Escape to close
      if (e.key === 'Escape' && closeOnEscape) {
        onClose();
        return;
      }

      // Ctrl+S or Cmd+S to save form (only if formId is provided)
      if (formId && (e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault(); // Prevent browser's save dialog
        const form = document.getElementById(formId) as HTMLFormElement;
        if (form) {
          form.requestSubmit(); // Use requestSubmit to trigger validation
        }
        return;
      }

      // Focus trap - keep Tab navigation within the modal
      if (e.key === 'Tab' && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey && document.activeElement === firstElement) {
          // Shift+Tab from first element - go to last
          e.preventDefault();
          lastElement.focus();
        } else if (!e.shiftKey && document.activeElement === lastElement) {
          // Tab from last element - go to first
          e.preventDefault();
          firstElement.focus();
        }
      }
    },
    [onClose, closeOnEscape, formId]
  );

  // Focus management: save trigger element and set initial focus
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;

    if (isOpen) {
      // Store the currently focused element to restore later
      triggerElementRef.current = document.activeElement as HTMLElement;

      if (focusFirstInput && !hasFocusedRef.current) {
        // Focus the first focusable input element (better UX for forms)
        timeoutId = setTimeout(() => {
          const firstInput = modalRef.current?.querySelector<HTMLElement>(
            'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled])'
          );
          if (firstInput) {
            firstInput.focus();
          } else {
            // Fallback to first focusable element or modal itself
            const firstFocusable = modalRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
            (firstFocusable || modalRef.current)?.focus();
          }
          hasFocusedRef.current = true;
        }, 0);
      } else if (!focusFirstInput) {
        // Focus the first focusable element or the modal container itself
        timeoutId = setTimeout(() => {
          const firstFocusable = modalRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
          (firstFocusable || modalRef.current)?.focus();
        }, 0);
      }
    } else {
      // Reset the flag when modal closes
      hasFocusedRef.current = false;
    }

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isOpen, focusFirstInput]);

  // Restore focus to the trigger element when modal closes
  const prevIsOpenRef = useRef(isOpen);
  useEffect(() => {
    // Detect transition from open -> closed
    if (prevIsOpenRef.current && !isOpen) {
      const el = triggerElementRef.current;
      if (el && typeof el.focus === 'function') {
        setTimeout(() => el.focus(), 0);
      }
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen]);

  // Restore focus on unmount (empty deps = only runs cleanup on unmount)
  useEffect(() => {
    return () => {
      const el = triggerElementRef.current;
      if (el && typeof el.focus === 'function') {
        el.focus();
      }
    };
  }, []);

  // Register in the shared modal stack: ref-counts the body scroll lock and
  // tracks which modal is topmost. Deps are intentionally only `isOpen` so the
  // stack order is not churned by unrelated re-renders.
  useEffect(() => {
    if (!isOpen) return;

    const id = pushModal();
    modalStackIdRef.current = id;

    return () => {
      popModal(id);
      modalStackIdRef.current = null;
    };
  }, [isOpen]);

  // Handle keyboard events
  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);

      return () => {
        document.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, handleKeyDown]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className={`fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4 [@media(max-height:480px)]:p-2 [@media(max-height:480px)]:sm:p-2`}
      style={{ zIndex }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black bg-opacity-50 backdrop-blur-sm transition-opacity"
        onClick={closeOnBackdropClick ? onClose : undefined}
        aria-hidden="true"
      />

      {/* Modal — full-width bottom sheet on phones, centered dialog on larger screens */}
      <div
        ref={modalRef}
        tabIndex={-1}
        className={`modal-panel relative bg-white dark:bg-navy-800 rounded-t-2xl sm:rounded-2xl shadow-xl border-t sm:border border-charcoal/10 dark:border-dusk-700 ${maxWidthClasses[maxWidth]} w-full overflow-hidden flex flex-col ${animate ? 'modal-panel-animate' : ''} ${className}`}
      >
        {/* Drag-handle affordance (phones only) — signals the bottom-sheet gesture */}
        <div className="sm:hidden flex justify-center pt-3 pb-1 flex-shrink-0" aria-hidden="true">
          <div className="h-1.5 w-10 rounded-full bg-slate/25 dark:bg-warm-gray/25" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 sm:p-6 [@media(max-height:480px)]:sm:px-4 [@media(max-height:480px)]:sm:py-1 border-b border-charcoal/10 dark:border-dusk-700 flex-shrink-0">
          <h2
            id={titleId}
            className="text-lg sm:text-xl font-bold text-charcoal dark:text-warm-gray flex items-center gap-2 min-w-0 break-words"
          >
            {icon && <Icon name={icon} size={24} className="text-primary-600 dark:text-gold" />}
            {title}
          </h2>
          {showCloseButton && (
            <button
              onClick={onClose}
              type="button"
              aria-label="Close modal"
              className="text-slate hover:text-charcoal dark:text-dusk-400 dark:hover:text-gold transition-colors p-2 rounded-lg hover:bg-parchment dark:hover:bg-navy-700 min-w-[44px] min-h-[44px] flex items-center justify-center flex-shrink-0"
            >
              <CloseIcon className="w-6 h-6" />
            </button>
          )}
        </div>

        {/* Content */}
        <div
          className={`flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:p-6 [@media(max-height:480px)]:sm:p-4 ${
            footer ? '' : 'pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-6 [@media(max-height:480px)]:sm:pb-4'
          }`}
        >
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="flex flex-wrap justify-center sm:justify-end gap-2 sm:gap-3 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6 [@media(max-height:480px)]:sm:px-4 [@media(max-height:480px)]:sm:py-2 border-t border-charcoal/10 dark:border-dusk-700 flex-shrink-0 bg-parchment/70 dark:bg-navy-800/50">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

/**
 * Simple modal for displaying content without header/footer
 */
Modal.Simple = function SimpleModal({
  isOpen,
  onClose,
  children,
  maxWidth = 'md',
  className = '',
  zIndex = 80,
  ariaLabel = 'Dialog',
  animate = true,
}: Pick<ModalProps, 'isOpen' | 'onClose' | 'children' | 'maxWidth' | 'className' | 'zIndex' | 'animate'> & { ariaLabel?: string }) {
  const modalRef = useRef<HTMLDivElement>(null);
  const triggerElementRef = useRef<HTMLElement | null>(null);
  const modalStackIdRef = useRef<number | null>(null);
  const prevIsOpenRef = useRef(isOpen);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // Ignore keyboard events while another modal is stacked above this one
      if (!isTopModal(modalStackIdRef.current)) return;

      // Escape to close
      if (e.key === 'Escape') {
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
    },
    [onClose]
  );

  // Focus management: save trigger and set initial focus
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;

    if (isOpen) {
      // Store the currently focused element to restore later
      triggerElementRef.current = document.activeElement as HTMLElement;

      // Focus the first focusable element or the modal container
      timeoutId = setTimeout(() => {
        const firstFocusable = modalRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
        (firstFocusable || modalRef.current)?.focus();
      }, 0);
    }

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isOpen]);

  // Restore focus to trigger element when modal closes or unmounts
  useEffect(() => {
    if (prevIsOpenRef.current && !isOpen) {
      const el = triggerElementRef.current;
      if (el && typeof el.focus === 'function') {
        setTimeout(() => el.focus(), 0);
      }
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen]);

  // Restore focus on unmount (empty deps = only runs cleanup on unmount)
  useEffect(() => {
    return () => {
      const el = triggerElementRef.current;
      if (el && typeof el.focus === 'function') {
        el.focus();
      }
    };
  }, []);

  // Register in the shared modal stack (ref-counted body scroll lock + topmost
  // tracking). Deps are intentionally only `isOpen`.
  useEffect(() => {
    if (!isOpen) return;

    const id = pushModal();
    modalStackIdRef.current = id;

    return () => {
      popModal(id);
      modalStackIdRef.current = null;
    };
  }, [isOpen]);

  // Handle keyboard events
  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);

      return () => {
        document.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, handleKeyDown]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-2 sm:p-4"
      style={{ zIndex }}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div
        className="absolute inset-0 bg-black bg-opacity-50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={modalRef}
        tabIndex={-1}
        className={`modal-panel ${animate ? 'animate-scale-in' : ''} relative bg-white dark:bg-navy-800 rounded-2xl shadow-xl border border-charcoal/10 dark:border-dusk-700 ${maxWidthClasses[maxWidth]} w-full overflow-auto overscroll-contain ${className}`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};

