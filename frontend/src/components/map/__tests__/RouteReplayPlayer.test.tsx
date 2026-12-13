import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReplayKeyframe } from '../../../utils/routeReplay';

const fitBoundsSpy = vi.fn();
const seenPathOptions = vi.hoisted(() => new Set<object>());

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="replay-map">{children}</div>
  ),
  Polyline: ({
    positions,
    pathOptions,
  }: {
    positions?: [number, number][];
    pathOptions?: { dashArray?: string };
  }) => {
    if (pathOptions) seenPathOptions.add(pathOptions);
    return (
    <div
      data-testid={pathOptions?.dashArray ? 'polyline-remaining' : 'polyline-traveled'}
      data-positions={positions ? JSON.stringify(positions) : undefined}
    />
    );
  },
  CircleMarker: ({
    center,
    radius,
    pathOptions,
  }: {
    center?: [number, number];
    radius?: number;
    pathOptions?: object;
  }) => {
    if (pathOptions) seenPathOptions.add(pathOptions);
    return (
    <div
      data-testid="stop-dot"
      data-center={center ? JSON.stringify(center) : undefined}
      data-radius={radius}
    />
    );
  },
  Marker: ({
    position,
    interactive,
    keyboard,
  }: {
    position?: [number, number];
    interactive?: boolean;
    keyboard?: boolean;
  }) => (
    <div
      data-testid="cursor-marker"
      data-interactive={String(interactive)}
      data-keyboard={String(keyboard)}
      data-position={position ? JSON.stringify(position) : undefined}
    />
  ),
  useMap: () => ({
    fitBounds: fitBoundsSpy,
    getBounds: () => ({ pad: () => ({ contains: () => true }) }),
    panTo: vi.fn(),
    stop: vi.fn(),
  }),
}));

vi.mock('../../AppTileLayer', () => ({ default: () => null }));

import RouteReplayPlayer from '../RouteReplayPlayer';

const sampleFrames: ReplayKeyframe[] = [
  {
    index: 0,
    dayKey: '2026-10-14',
    dayLabel: 'Day 1',
    title: 'Tokyo Station',
    subtitle: 'Departure hub',
    entityType: 'activity',
    lat: 35.6812,
    lng: 139.7671,
    rating: 4,
  },
  {
    index: 1,
    dayKey: '2026-10-15',
    dayLabel: 'Day 2',
    title: 'Kyoto Shinkansen',
    subtitle: 'JR Nozomi',
    entityType: 'transportation',
    lat: 35.6812,
    lng: 139.7671,
    endLat: 34.9858,
    endLng: 135.7588,
    transportType: 'train',
    rating: 5,
  },
  {
    index: 2,
    dayKey: '2026-10-16',
    dayLabel: 'Day 3',
    title: 'Fushimi Inari',
    subtitle: 'Kyoto Shrine',
    entityType: 'activity',
    lat: 34.9671,
    lng: 135.7727,
    rating: 5,
  },
];

function mockMatchMedia(reducedMotion: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? reducedMotion : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

describe('RouteReplayPlayer', () => {
  beforeEach(() => {
    mockMatchMedia(false);
    fitBoundsSpy.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('toggles Play/Pause, cycles playback speed (1x -> 2x -> 5x -> 1x), and resets', async () => {
    const user = userEvent.setup();
    render(<RouteReplayPlayer keyframes={sampleFrames} />);

    const playBtn = screen.getByRole('button', { name: 'Play replay' });
    await user.click(playBtn);
    expect(screen.getByRole('button', { name: 'Pause replay' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Pause replay' }));
    expect(screen.getByRole('button', { name: 'Play replay' })).toBeInTheDocument();

    const speedBtn = screen.getByRole('button', { name: /Playback speed/ });
    expect(speedBtn).toHaveTextContent('1x');
    await user.click(speedBtn);
    expect(speedBtn).toHaveTextContent('2x');
    await user.click(speedBtn);
    expect(speedBtn).toHaveTextContent('5x');
    await user.click(speedBtn);
    expect(speedBtn).toHaveTextContent('1x');

    const slider = screen.getByRole('slider', { name: 'Journey progress' });
    fireEvent.change(slider, { target: { value: '2' } });
    expect(screen.getByText('Fushimi Inari')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reset replay' }));
    expect(screen.getByText('Tokyo Station')).toBeInTheDocument();
  });

  it('updates the floating stop card when scrubbing and hides private ratings when isPublic is set', () => {
    const { rerender } = render(<RouteReplayPlayer keyframes={sampleFrames} />);
    expect(screen.getByText('Tokyo Station')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '4 of 5 stars' })).toBeInTheDocument();

    const slider = screen.getByRole('slider', { name: 'Journey progress' });
    fireEvent.change(slider, { target: { value: '1' } });
    expect(screen.getByText('Kyoto Shinkansen')).toBeInTheDocument();
    expect(screen.getByText(/Day 2 · Stop 2 of 3/)).toBeInTheDocument();

    rerender(<RouteReplayPlayer keyframes={sampleFrames} isPublic />);
    expect(screen.queryByRole('img', { name: /stars/ })).not.toBeInTheDocument();
  });

  it('keeps the moving cursor out of the tab order', () => {
    render(<RouteReplayPlayer keyframes={sampleFrames} />);
    const marker = screen.getByTestId('cursor-marker');
    expect(marker).toHaveAttribute('data-interactive', 'false');
    expect(marker).toHaveAttribute('data-keyboard', 'false');
  });

  it('describes the slider position and announces the stop only when paused or scrubbed', async () => {
    const user = userEvent.setup();
    render(<RouteReplayPlayer keyframes={sampleFrames} />);
    const slider = screen.getByRole('slider', { name: 'Journey progress' });
    expect(slider).toHaveAttribute('aria-valuetext', 'Day 1, Tokyo Station, stop 1 of 3');

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Day 1, stop 1 of 3: Tokyo Station');

    // Silent while playing, so fast playback does not flood a screen reader.
    await user.click(screen.getByRole('button', { name: 'Play replay' }));
    expect(status).toBeEmptyDOMElement();

    fireEvent.change(slider, { target: { value: '2' } });
    expect(slider).toHaveAttribute('aria-valuetext', 'Day 3, Fushimi Inari, stop 3 of 3');
    expect(status).toHaveTextContent('Day 3, stop 3 of 3: Fushimi Inari');
  });

  it('reuses its path style objects across frames so react-leaflet does not restyle every line', () => {
    seenPathOptions.clear();
    render(<RouteReplayPlayer keyframes={sampleFrames} />);
    const slider = screen.getByRole('slider', { name: 'Journey progress' });
    for (const value of ['1', '2', '0', '1', '2']) {
      fireEvent.change(slider, { target: { value } });
    }
    // Remaining line, completed line, visited dot and pending dot: four styles in total.
    expect(seenPathOptions.size).toBeLessThanOrEqual(4);
  });

  it('jumps cleanly stop-to-stop when prefers-reduced-motion is enabled', () => {
    vi.useFakeTimers();
    mockMatchMedia(true);

    render(<RouteReplayPlayer keyframes={sampleFrames} />);
    expect(screen.getByText('Tokyo Station')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Play replay' }));

    act(() => {
      vi.advanceTimersByTime(1450);
    });
    expect(screen.getByText('Kyoto Shinkansen')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1450);
    });
    expect(screen.getByText('Fushimi Inari')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play replay' })).toBeInTheDocument();
  });

  it('advances smoothly via requestAnimationFrame and stops cleanly at the last stop without resetting on async photoUrl enrichment', () => {
    let nextRafId = 1;
    const rafCallbacks = new Map<number, FrameRequestCallback>();
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = nextRafId++;
      rafCallbacks.set(id, cb);
      return id;
    });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      rafCallbacks.delete(id);
    });

    try {
      const { rerender } = render(<RouteReplayPlayer keyframes={sampleFrames} />);

      // Scrub to Stop 2 first and verify async photoUrl enrichment preserves progress
      const slider = screen.getByRole('slider', { name: 'Journey progress' });
      fireEvent.change(slider, { target: { value: '1' } });
      expect(screen.getByText('Kyoto Shinkansen')).toBeInTheDocument();

      const enriched = sampleFrames.map((f, idx) =>
        idx === 1 ? { ...f, photoUrl: '/uploads/kyoto.jpg' } : f
      );
      rerender(<RouteReplayPlayer keyframes={enriched} />);
      expect(screen.getByText('Kyoto Shinkansen')).toBeInTheDocument();
      expect(screen.getByText(/Stop 2 of 3/)).toBeInTheDocument();

      // Reset to 0, switch to 5x, press Play, and step rAF frames until completion
      fireEvent.click(screen.getByRole('button', { name: 'Reset replay' }));
      fireEvent.click(screen.getByRole('button', { name: /Playback speed/ })); // 2x
      fireEvent.click(screen.getByRole('button', { name: /Playback speed/ })); // 5x
      fireEvent.click(screen.getByRole('button', { name: 'Play replay' }));

      let ts = 0;
      for (let i = 0; i < 30 && rafCallbacks.size > 0; i++) {
        const pending = Array.from(rafCallbacks.entries());
        rafCallbacks.clear();
        ts += 100;
        act(() => {
          for (const [, cb] of pending) cb(ts);
        });
      }

      expect(screen.getByText('Fushimi Inari')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Play replay' })).toBeInTheDocument();
      expect(rafCallbacks.size).toBe(0);
    } finally {
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
    }
  });

  it('animates Day 1 outbound flight from remaining to traveled and fits trans-Pacific bounds', () => {
    const leadingFlightFrames: ReplayKeyframe[] = [
      {
        index: 0,
        dayKey: '2026-10-13',
        dayLabel: 'Day 1',
        title: 'SFO → Tokyo',
        subtitle: 'ANA NH7',
        entityType: 'transportation',
        lat: 37.77,
        lng: -122.42,
        endLat: 35.68,
        endLng: 139.77,
        transportType: 'flight',
      },
      {
        index: 1,
        dayKey: '2026-10-14',
        dayLabel: 'Day 2',
        title: 'Senso-ji',
        subtitle: 'Asakusa',
        entityType: 'activity',
        lat: 35.7148,
        lng: 139.7967,
      },
      {
        index: 2,
        dayKey: '2026-10-15',
        dayLabel: 'Day 3',
        title: 'Fushimi Inari',
        subtitle: 'Kyoto',
        entityType: 'activity',
        lat: 34.9671,
        lng: 135.7727,
      },
    ];

    let nextRafId = 1;
    const rafCallbacks = new Map<number, FrameRequestCallback>();
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = nextRafId++;
      rafCallbacks.set(id, cb);
      return id;
    });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      rafCallbacks.delete(id);
    });

    try {
      render(<RouteReplayPlayer keyframes={leadingFlightFrames} />);

      // At progress = 0, Day 1 outbound flight is remaining (not pre-completed) and cursor starts at SFO
      expect(screen.queryAllByTestId('polyline-traveled')).toHaveLength(0);
      const initialRemaining = screen.getAllByTestId('polyline-remaining');
      expect(initialRemaining).toHaveLength(3);
      const flightPositions: [number, number][] = JSON.parse(
        initialRemaining[0].getAttribute('data-positions') || '[]'
      );
      expect(flightPositions.length).toBeGreaterThan(2);
      expect(flightPositions[0]).toEqual([37.77, -122.42]);
      expect(flightPositions[flightPositions.length - 1][1]).toBeCloseTo(-220.23, 2);

      // Fit bounds spans the Pacific unwrapped arc (< 180 deg wide), not backwards across Eurasia
      expect(fitBoundsSpy).toHaveBeenCalledTimes(1);
      const fittedBounds = fitBoundsSpy.mock.calls[0][0];
      expect(fittedBounds.getEast() - fittedBounds.getWest()).toBeLessThan(180);

      // Start playing and step partway through Segment 0 (progress ~ 0.5)
      fireEvent.click(screen.getByRole('button', { name: 'Play replay' }));
      const stepRaf = (ms: number, count = 1) => {
        for (let i = 0; i < count && rafCallbacks.size > 0; i++) {
          const pending = Array.from(rafCallbacks.entries());
          rafCallbacks.clear();
          ts += ms;
          act(() => {
            for (const [, cb] of pending) cb(ts);
          });
        }
      };

      let ts = 0;
      stepRaf(0, 1); // prime lastTime (progress = 0)
      stepRaf(100, 9); // 9 * 0.055 = 0.495 (mid-flight on Day 1 leg 0)

      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('SFO → Tokyo');
      expect(screen.getAllByTestId('polyline-traveled').length).toBeGreaterThanOrEqual(1);
      const midCursor: [number, number] = JSON.parse(
        screen.getByTestId('cursor-marker').getAttribute('data-position') || '[]'
      );
      expect(midCursor[1]).toBeLessThan(-122.42);
      expect(midCursor[1]).toBeGreaterThan(-220.23);

      // Step to completion (3 segments total -> ~55 steps at 1x)
      stepRaf(100, 60);
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('Fushimi Inari');
      expect(screen.getByText(/Day 3 · Stop 3 of 3/)).toBeInTheDocument();
      expect(screen.queryAllByTestId('polyline-remaining')).toHaveLength(0);
      expect(screen.getAllByTestId('polyline-traveled')).toHaveLength(3);
      expect(screen.getByRole('button', { name: 'Play replay' })).toBeInTheDocument();

      // Scrubbing with leading leg maps Stop 1 -> progress 2 (Senso-ji) and Stop 0 -> progress 0
      const slider = screen.getByRole('slider', { name: 'Journey progress' });
      fireEvent.change(slider, { target: { value: '1' } });
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('Senso-ji');
      expect(screen.getAllByTestId('polyline-traveled')).toHaveLength(2);
      expect(screen.getAllByTestId('polyline-remaining')).toHaveLength(1);

      fireEvent.change(slider, { target: { value: '0' } });
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('SFO → Tokyo');
      expect(screen.queryAllByTestId('polyline-traveled')).toHaveLength(0);
      expect(screen.getAllByTestId('polyline-remaining')).toHaveLength(3);
    } finally {
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
    }
  });

  it('displays the transport leg on the Stop Card immediately once mid-segment transit begins (segT > 0.05)', () => {
    let nextRafId = 1;
    const rafCallbacks = new Map<number, FrameRequestCallback>();
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = nextRafId++;
      rafCallbacks.set(id, cb);
      return id;
    });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      rafCallbacks.delete(id);
    });

    try {
      render(<RouteReplayPlayer keyframes={sampleFrames} />);
      fireEvent.click(screen.getByRole('button', { name: 'Play replay' }));

      let ts = 0;
      const stepTo = (nextTs: number) => {
        const pending = Array.from(rafCallbacks.entries());
        rafCallbacks.clear();
        ts = nextTs;
        act(() => {
          for (const [, cb] of pending) cb(ts);
        });
      };

      stepTo(0); // prime lastTime -> progress = 0
      stepTo(50); // dt = 0.05s -> progress = 0.0275 (<= 0.05): still Stop 1
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('Tokyo Station');
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('1/3');

      stepTo(110); // dt = 0.06s -> progress = 0.0605 (> 0.05, still < 0.5): immediately Stop 2 transport leg
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('Kyoto Shinkansen');
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('2/3');
    } finally {
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
    }
  });

  it('displays the transport leg on the Stop Card immediately inside segment 1 when a leading transport leg is present', () => {
    const twoTransportLegs: ReplayKeyframe[] = [
      {
        index: 0,
        dayKey: '2026-10-13',
        dayLabel: 'Day 1',
        title: 'SFO → Narita',
        subtitle: 'Flight',
        entityType: 'transportation',
        lat: 37.77,
        lng: -122.42,
        endLat: 35.77,
        endLng: 140.39,
        transportType: 'flight',
      },
      {
        index: 1,
        dayKey: '2026-10-14',
        dayLabel: 'Day 2',
        title: 'Narita → Kyoto',
        subtitle: 'Narita Express + Shinkansen',
        entityType: 'transportation',
        lat: 35.77,
        lng: 140.39,
        endLat: 34.9858,
        endLng: 135.7588,
        transportType: 'train',
      },
      {
        index: 2,
        dayKey: '2026-10-15',
        dayLabel: 'Day 3',
        title: 'Fushimi Inari',
        subtitle: 'Kyoto',
        entityType: 'activity',
        lat: 34.9671,
        lng: 135.7727,
      },
    ];

    let nextRafId = 1;
    const rafCallbacks = new Map<number, FrameRequestCallback>();
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = nextRafId++;
      rafCallbacks.set(id, cb);
      return id;
    });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      rafCallbacks.delete(id);
    });

    try {
      render(<RouteReplayPlayer keyframes={twoTransportLegs} />);
      fireEvent.click(screen.getByRole('button', { name: 'Play replay' }));

      let ts = 0;
      const stepBy = (deltaMs: number) => {
        const pending = Array.from(rafCallbacks.entries());
        rafCallbacks.clear();
        ts += deltaMs;
        act(() => {
          for (const [, cb] of pending) cb(ts);
        });
      };

      stepBy(0); // prime lastTime (progress = 0)
      // At 1x speed (0.55/sec): 19 * 100ms = 1.045 (just past Segment 0 into Segment 1 with segT = 0.045 <= 0.05)
      for (let i = 0; i < 19; i++) stepBy(100);
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('SFO → Narita');
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('1/3');

      // One 100ms step -> progress = 1.10 (segIndex = 1, segT = 0.10 > 0.05): immediately Stop 2 transport leg
      stepBy(100);
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('Narita → Kyoto');
      expect(screen.getByTestId('replay-stop-card')).toHaveTextContent('2/3');
    } finally {
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
    }
  });
});
