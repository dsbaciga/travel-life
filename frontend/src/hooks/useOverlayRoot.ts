import { createContext, useContext } from 'react';

/**
 * The element a full-screen overlay should be portaled into; null means `<body>`.
 *
 * An overlay that itself covers the page above the usual dialogs (the photo lightbox) provides
 * its own root element here, so the dialogs opened from it stack inside it, on top of the photo.
 */
export const OverlayRootContext = createContext<HTMLElement | null>(null);

/** Closes the overlay that provides the root above; null when there is none. */
export const CloseOverlayContext = createContext<(() => void) | null>(null);

/**
 * Closes the overlay this dialog was opened from, if any. Call it before navigating away:
 * otherwise the overlay stays open and hides the page that was navigated to.
 */
export function useCloseOverlay(): () => void {
  return useContext(CloseOverlayContext) ?? noop;
}

const noop = () => {};

/**
 * Where to `createPortal` a `fixed inset-0` overlay. Rendered in place, an overlay is trapped by
 * any ancestor with its own stacking context: a sticky column keeps it under the navbar, and a
 * blurred or transformed one (`.card-interactive` on hover) shrinks it to the size of the card.
 */
export function useOverlayRoot(): HTMLElement {
  return useContext(OverlayRootContext) ?? document.body;
}
