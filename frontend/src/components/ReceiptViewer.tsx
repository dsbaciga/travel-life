import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useOverlayRoot } from "../hooks/useOverlayRoot";
import { pushModal, popModal, isTopModal } from "../utils/modalStack";
import { getFullAssetUrl } from "../lib/config";

interface ReceiptViewerProps {
  /** Stored receipt path from the expense. */
  path: string;
  title: string;
  onClose: () => void;
}

/**
 * Full-size view of an expense's receipt photo. The image is requested with the
 * user's session, so only people who can see the trip can load it. Render this
 * at the top level of a component, never inside a menu that unmounts on click.
 */
export default function ReceiptViewer({ path, title, onClose }: ReceiptViewerProps) {
  const overlayRoot = useOverlayRoot();

  const closeRef = useRef<HTMLButtonElement>(null);
  const modalStackIdRef = useRef<number | null>(null);

  // On top of the dialog it was opened from: that dialog leaves the keyboard alone meanwhile.
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const id = pushModal();
    modalStackIdRef.current = id;
    closeRef.current?.focus();
    return () => {
      popModal(id);
      modalStackIdRef.current = null;
      trigger?.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isTopModal(modalStackIdRef.current)) return;
      if (e.key === "Escape") {
        // Keep this Escape from also closing the dialog underneath.
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === "Tab") {
        // Close is the only control here.
        e.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Receipt for ${title}`}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black/80"
        onClick={onClose}
      />
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 z-10 rounded-lg bg-white/90 px-3 py-2 text-sm font-medium text-charcoal"
      >
        Close
      </button>
      <img
        src={getFullAssetUrl(path) ?? undefined}
        alt={`Receipt for ${title}`}
        className="relative z-10 max-h-full max-w-full object-contain"
      />
    </div>,
    overlayRoot
  );
}
