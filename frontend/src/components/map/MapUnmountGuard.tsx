import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import type { Map as LeafletMap } from 'leaflet';

/** The Leaflet 1.9 internals the guard touches. They are not in the public typings. */
interface LeafletMapInternals extends LeafletMap {
  _animatingZoom?: boolean;
  /** Deleted by `map.remove()`. */
  _mapPane?: HTMLElement;
}

/**
 * Stops a map's animations from running after the map is removed.
 *
 * Render it as a child of a react-leaflet `MapContainer`. Leaflet starts a zoom animation (a
 * `fitBounds` or `setView` that changes the zoom) and schedules its end with a 250 ms
 * `setTimeout` it never cancels. If the page navigates away inside that window, react-leaflet
 * calls `map.remove()`, which deletes the map pane, and the timer then fires
 * `_onZoomTransitionEnd`, which reads `_leaflet_pos` of the missing pane:
 * `TypeError: Cannot read properties of undefined (reading '_leaflet_pos')`.
 *
 * On unmount this stops pan and fly animations and clears Leaflet's "zoom animation running"
 * flag, which makes the pending timer return at once. It does not matter whether this cleanup
 * runs before or after `map.remove()`.
 */
function stopMapAnimations(map: LeafletMap): void {
  const internals = map as LeafletMapInternals;
  internals._animatingZoom = false;
  // React runs this cleanup after react-leaflet's own `map.remove()`; `map.stop()` reads the
  // deleted pane too, so only call it while the map still exists.
  if (internals._mapPane) map.stop();
}

export default function MapUnmountGuard() {
  const map = useMap();
  useEffect(() => () => stopMapAnimations(map), [map]);
  return null;
}
