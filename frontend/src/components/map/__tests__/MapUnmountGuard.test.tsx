import { render } from '@testing-library/react';
import { MapContainer } from 'react-leaflet';
import type { Map as LeafletMap } from 'leaflet';
import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MapUnmountGuard from '../MapUnmountGuard';

interface ZoomInternals {
  _animatingZoom: boolean;
  _animateToCenter: unknown;
  _animateToZoom: number;
  _onZoomTransitionEnd: () => void;
}

/** Puts the map in the state Leaflet is in 250 ms after an animated zoom starts. */
function StartZoomAnimation() {
  const map = useMap();
  useEffect(() => {
    const m = map as unknown as LeafletMap & ZoomInternals;
    m._animatingZoom = true;
    m._animateToCenter = map.getCenter();
    m._animateToZoom = 5;
    // This is the timer Leaflet's `_animateZoom` schedules and never cancels.
    setTimeout(() => m._onZoomTransitionEnd(), 250);
  }, [map]);
  return null;
}

function renderMap(withGuard: boolean) {
  return render(
    <MapContainer center={[10, 10]} zoom={8} style={{ height: 200, width: 200 }}>
      <StartZoomAnimation />
      {withGuard && <MapUnmountGuard />}
    </MapContainer>
  );
}

describe('MapUnmountGuard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reproduces the Leaflet error without the guard (zoom timer fires after the map is removed)', () => {
    const view = renderMap(false);
    view.unmount();
    expect(() => vi.advanceTimersByTime(300)).toThrow(/_leaflet_pos/);
  });

  it('lets the pending zoom timer run harmlessly after unmount', () => {
    const view = renderMap(true);
    view.unmount();
    expect(() => vi.advanceTimersByTime(300)).not.toThrow();
  });
});
