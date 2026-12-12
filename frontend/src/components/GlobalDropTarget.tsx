import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import Icon from './ui/Icon';
import { useAddAnythingStore } from '../store/addAnythingStore';
import { useIsAuthenticated } from '../store/authStore';
import {
  dragHasFiles,
  dragHasUrl,
  dragIsImagesOnly,
  isDialogOpen,
  isEditableElement,
  isImageFile,
  isTripPhotosView,
  urlFromUriList,
} from '../utils/addAnything';

/**
 * Lets a file or link dragged in from outside the app, or text pasted onto the
 * page, open the Add anything sheet. It only ever opens the sheet; the user
 * confirms there.
 *
 * It stays out of the way of everything else:
 * - drags that start inside the app (kanban cards, route stops, photos) are ignored;
 * - a drop zone that accepts the drag (it calls preventDefault on dragover/drop) wins,
 *   because this listens on `document`, after the zones but before `window`;
 * - nothing happens while a dialog is open, or when an editable field has focus (paste);
 * - on a trip's Photos view, images belong to the gallery.
 * Renders a dim overlay while a usable drag is over the page.
 */
export default function GlobalDropTarget() {
  const isAuthenticated = useIsAuthenticated();
  const open = useAddAnythingStore((state) => state.open);
  const { pathname, search } = useLocation();
  const [active, setActive] = useState(false);
  // True from a dragstart inside the page until it ends: not ours to take.
  const internalDrag = useRef(false);
  const photosView = isTripPhotosView(pathname, search);
  const photosRef = useRef(photosView);
  photosRef.current = photosView;

  useEffect(() => {
    if (!isAuthenticated) return;

    /** Whether this drag is one we should take. */
    const wanted = (e: DragEvent): boolean => {
      if (internalDrag.current || isDialogOpen()) return false;
      const transfer = e.dataTransfer;
      const files = dragHasFiles(transfer);
      if (files) return !(photosRef.current && dragIsImagesOnly(transfer));
      return dragHasUrl(transfer);
    };

    const onDragStart = () => {
      internalDrag.current = true;
    };
    const onDragEnd = () => {
      internalDrag.current = false;
      setActive(false);
    };
    const onDragOver = (e: DragEvent) => {
      // A nested drop zone already accepted this drag.
      if (e.defaultPrevented || !wanted(e)) {
        setActive(false);
        return;
      }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      setActive(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setActive(false);
    };
    const onDrop = (e: DragEvent) => {
      setActive(false);
      const wasInternal = internalDrag.current;
      internalDrag.current = false;
      if (e.defaultPrevented || wasInternal || isDialogOpen()) return;
      const transfer = e.dataTransfer;
      if (!transfer) return;
      const files = Array.from(transfer.files ?? []);
      if (files.length > 0) {
        if (photosRef.current && files.every(isImageFile)) return;
        e.preventDefault();
        open({ file: files[0], extraFiles: files.length - 1 });
        return;
      }
      const url = urlFromUriList(transfer.getData('text/uri-list') || '');
      if (url) {
        e.preventDefault();
        open({ url });
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || isDialogOpen()) return;
      const target = e.target instanceof Element ? e.target : null;
      if (isEditableElement(document.activeElement) || isEditableElement(target)) return;
      const clipboard = e.clipboardData;
      if (!clipboard) return;
      const files = Array.from(clipboard.files ?? []);
      if (files.length > 0) {
        if (photosRef.current && files.every(isImageFile)) return;
        e.preventDefault();
        open({ file: files[0], extraFiles: files.length - 1 });
        return;
      }
      const text = clipboard.getData('text/plain').trim();
      if (text) {
        e.preventDefault();
        open({ text });
      }
    };

    document.addEventListener('dragstart', onDragStart, true);
    document.addEventListener('dragend', onDragEnd, true);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('drop', onDrop);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('dragstart', onDragStart, true);
      document.removeEventListener('dragend', onDragEnd, true);
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('dragleave', onDragLeave);
      document.removeEventListener('drop', onDrop);
      document.removeEventListener('paste', onPaste);
    };
  }, [isAuthenticated, open]);

  if (!active) return null;
  return (
    <div
      aria-hidden="true"
      data-testid="global-drop-overlay"
      className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center bg-navy-900/60 backdrop-blur-sm"
    >
      <div className="rounded-2xl border-2 border-dashed border-gold bg-white/95 px-8 py-6 text-center shadow-xl dark:bg-navy-800/95">
        <Icon name="upload" size={32} className="mx-auto mb-2 text-primary-600 dark:text-gold" />
        <p className="font-display text-lg font-bold text-charcoal dark:text-warm-gray">Drop to add</p>
        <p className="text-sm text-slate dark:text-warm-gray/70">A booking, photo, CSV or link</p>
      </div>
    </div>
  );
}
