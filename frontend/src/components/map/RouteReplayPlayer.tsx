import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, MapContainer, Marker, Polyline, useMap } from 'react-leaflet';
import L, { LatLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../../utils/mapUtils';
import AppTileLayer from '../AppTileLayer';
import MapUnmountGuard from './MapUnmountGuard';
import Icon from '../ui/Icon';
import { StarRatingDisplay } from '../ui/StarRating';
import { useImmichThumbnail } from '../../hooks/useImmichThumbnail';
import {
  buildSegmentPolyline,
  interpolateReplayPoint,
  isFlightTransport,
  shortestEndLng,
  type ReplayKeyframe,
} from '../../utils/routeReplay';

export interface RouteReplayPlayerProps {
  keyframes: readonly ReplayKeyframe[];
  /** Applied when embedded outside a fixed-height parent (defaults to filling parent). */
  heightClassName?: string;
  /** Shows a return/close button inside the overlay when provided. */
  onClose?: () => void;
  /** Starts playing immediately on mount (useful when toggled open explicitly). */
  autoPlay?: boolean;
  /** Strip private ratings regardless of payload content (enforced on PublicTripPage). */
  isPublic?: boolean;
  className?: string;
}

// Style objects are module constants: react-leaflet restyles a path whenever its pathOptions
// identity changes, and the layer re-renders every animation frame.
const REMAINING_LINE_STYLE = { color: '#64748B', weight: 2.5, opacity: 0.45, dashArray: '6 6' };
const COMPLETED_LINE_STYLE = { color: '#C5962B', weight: 3.5, opacity: 0.95 };
const VISITED_DOT_STYLE = { color: '#9A6E12', fillColor: '#F3D27A', fillOpacity: 0.95, weight: 1.5 };
const PENDING_DOT_STYLE = { color: '#64748B', fillColor: '#CBD5E1', fillOpacity: 0.7, weight: 1.5 };

const SPEEDS = [1, 2, 5] as const;
type PlaybackSpeed = (typeof SPEEDS)[number];

interface SegmentGeom {
  from: [number, number];
  to: [number, number];
  curved: boolean;
  approach?: [[number, number], [number, number]];
  points: [number, number][];
  keyframeIndex: number;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = (event: MediaQueryListEvent) => setReduced(event.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    return undefined;
  }, []);

  return reduced;
}

function approxSameCoord(a: [number, number], b: [number, number]): boolean {
  return Math.abs(a[0] - b[0]) < 0.00045 && Math.abs(a[1] - b[1]) < 0.00045;
}

function samplePartialSegment(
  from: [number, number],
  to: [number, number],
  tStart: number,
  tEnd: number,
  curved: boolean
): [number, number][] {
  if (!curved) {
    return [
      interpolateReplayPoint(from, to, tStart, false),
      interpolateReplayPoint(from, to, tEnd, false),
    ];
  }
  const span = Math.max(0, tEnd - tStart);
  const steps = Math.max(1, Math.ceil(span * 24));
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = tStart + (i / steps) * span;
    pts.push(interpolateReplayPoint(from, to, t, true));
  }
  return pts;
}

function ReplayStopThumbnail({ photoUrl }: { photoUrl: string }) {
  const src = useImmichThumbnail(photoUrl, undefined);
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      className="h-12 w-12 shrink-0 rounded-lg object-cover border border-gray-200 dark:border-dusk-700"
    />
  );
}

function RouteReplayMapLayer({
  keyframes,
  segments,
  stopPositions,
  routePoints,
  coordSignature,
  progress,
  activeIndex,
  playing,
  reducedMotion,
}: {
  keyframes: readonly ReplayKeyframe[];
  segments: readonly SegmentGeom[];
  stopPositions: readonly [number, number][];
  routePoints: readonly [number, number][];
  coordSignature: string;
  progress: number;
  activeIndex: number;
  playing: boolean;
  reducedMotion: boolean;
}) {
  const map = useMap();
  const fittedSigRef = useRef('');

  const cursorIcon = useMemo(() => {
    if (typeof L.divIcon !== 'function') return undefined;
    return L.divIcon({
      className: 'route-replay-cursor-icon',
      html: '<div style="width:18px;height:18px;border-radius:9999px;background:#D4AF37;border:3px solid #ffffff;box-shadow:0 0 0 4px rgba(212,175,55,0.35),0 2px 6px rgba(0,0,0,0.35);"></div>',
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
  }, []);

  const segIndex = Math.min(Math.max(0, Math.floor(progress)), Math.max(0, segments.length - 1));
  const segT = segments.length === 0 ? 0 : Math.min(1, Math.max(0, progress - segIndex));

  const cursorPos: [number, number] = useMemo(() => {
    if (keyframes.length === 0) return [0, 0];
    if (segments.length === 0) {
      const k0 = keyframes[0];
      return [k0.endLat ?? k0.lat, k0.endLng ?? k0.lng];
    }
    if (progress >= segments.length) {
      return segments[segments.length - 1].to;
    }
    const seg = segments[segIndex];
    if (segT <= 0.001 && seg.approach) {
      return seg.approach[0];
    }
    return interpolateReplayPoint(seg.from, seg.to, segT, seg.curved);
  }, [keyframes, segments, progress, segIndex, segT]);

  // Fit route bounds only when route geometry changes (ignores async photoUrl enrichment).
  useEffect(() => {
    if (keyframes.length === 0 || fittedSigRef.current === coordSignature) return;
    if (routePoints.length > 0 && typeof map.fitBounds === 'function') {
      map.fitBounds(new LatLngBounds([...routePoints]), { padding: [36, 36], maxZoom: 13, animate: false });
      fittedSigRef.current = coordSignature;
    }
  }, [keyframes.length, routePoints, coordSignature, map]);

  // Gentle edge-only pan: keeps the user's chosen zoom untouched unless cursor nears edge.
  useEffect(() => {
    if (!playing || segments.length === 0) return;
    if (typeof map.getBounds !== 'function' || typeof map.panTo !== 'function') return;
    const bounds = map.getBounds();
    if (!bounds || typeof bounds.pad !== 'function') return;
    const safeZone = bounds.pad(-0.15);
    if (!safeZone.contains(cursorPos)) {
      map.panTo(cursorPos, { animate: !reducedMotion, duration: 0.45 });
    }
  }, [cursorPos, playing, reducedMotion, segments.length, map]);

  const completedSegments = useMemo(() => {
    const out: [number, number][][] = [];
    if (segments.length === 0) return out;
    const fullCount = progress >= segments.length ? segments.length : segIndex;
    for (let i = 0; i < fullCount; i++) {
      if (segments[i].approach) out.push(segments[i].approach!);
      out.push(segments[i].points);
    }
    if (progress < segments.length && segments[segIndex] && segT > 0.001) {
      if (segments[segIndex].approach) out.push(segments[segIndex].approach!);
      out.push(
        samplePartialSegment(
          segments[segIndex].from,
          segments[segIndex].to,
          0,
          segT,
          segments[segIndex].curved
        )
      );
    }
    return out;
  }, [segments, progress, segIndex, segT]);

  const remainingSegments = useMemo(() => {
    const out: [number, number][][] = [];
    if (progress >= segments.length || segments.length === 0) return out;
    if (segments[segIndex]) {
      if (segT <= 0.001 && segments[segIndex].approach) {
        out.push(segments[segIndex].approach!);
      }
      if (segT < 0.999) {
        out.push(
          samplePartialSegment(
            segments[segIndex].from,
            segments[segIndex].to,
            segT,
            1,
            segments[segIndex].curved
          )
        );
      }
    }
    for (let i = segIndex + 1; i < segments.length; i++) {
      if (segments[i].approach) out.push(segments[i].approach!);
      out.push(segments[i].points);
    }
    return out;
  }, [segments, progress, segIndex, segT]);

  return (
    <>
      {remainingSegments.map((pts, idx) => (
        <Polyline
          key={`rem-${idx}`}
          positions={pts}
          pathOptions={REMAINING_LINE_STYLE}
        />
      ))}
      {completedSegments.map((pts, idx) => (
        <Polyline
          key={`done-${idx}`}
          positions={pts}
          pathOptions={COMPLETED_LINE_STYLE}
        />
      ))}
      {keyframes.map((kf) => {
        const pos: [number, number] =
          stopPositions[kf.index] ?? [kf.endLat ?? kf.lat, kf.endLng ?? kf.lng];
        const visited = kf.index <= activeIndex;
        return (
          <CircleMarker
            key={`stop-dot-${kf.index}`}
            center={pos}
            radius={kf.index === activeIndex ? 6 : 4}
            pathOptions={visited ? VISITED_DOT_STYLE : PENDING_DOT_STYLE}
          />
        );
      })}
      {keyframes.length > 0 && (
        <Marker
          position={cursorPos}
          {...(cursorIcon ? { icon: cursorIcon } : {})}
          zIndexOffset={1000}
          interactive={false}
          keyboard={false}
        />
      )}
    </>
  );
}

/**
 * Interactive Leaflet time-lapse journey player with curved flight arcs, progressive trail,
 * edge-aware panning, floating active stop card, speed cycle (1x/2x/5x), and scrubber bar.
 */
export default function RouteReplayPlayer({
  keyframes,
  heightClassName = 'h-full',
  onClose,
  autoPlay = false,
  isPublic = false,
  className = '',
}: RouteReplayPlayerProps) {
  const reducedMotion = usePrefersReducedMotion();
  const hasLeadingLeg =
    keyframes.length > 0 &&
    keyframes[0].endLat !== undefined &&
    keyframes[0].endLng !== undefined;

  const { segments, stopPositions } = useMemo<{
    segments: SegmentGeom[];
    stopPositions: [number, number][];
  }>(() => {
    if (keyframes.length === 0) return { segments: [], stopPositions: [] };
    const segs: SegmentGeom[] = [];
    const positions: [number, number][] = [];

    const k0 = keyframes[0];
    let prevEnd: [number, number];
    if (hasLeadingLeg) {
      const from0: [number, number] = [k0.lat, k0.lng];
      const to0: [number, number] = [k0.endLat!, shortestEndLng(from0[1], k0.endLng!)];
      const curved0 = isFlightTransport(k0.transportType);
      segs.push({
        from: from0,
        to: to0,
        curved: curved0,
        points: buildSegmentPolyline(from0, to0, curved0),
        keyframeIndex: 0,
      });
      prevEnd = to0;
    } else {
      prevEnd = [k0.lat, k0.lng];
    }
    positions.push(prevEnd);

    for (let i = 1; i < keyframes.length; i++) {
      const curr = keyframes[i];
      const hasLeg = curr.endLat !== undefined && curr.endLng !== undefined;
      const from: [number, number] = hasLeg
        ? [curr.lat, shortestEndLng(prevEnd[1], curr.lng)]
        : prevEnd;
      const to: [number, number] = hasLeg
        ? [curr.endLat!, shortestEndLng(from[1], curr.endLng!)]
        : [curr.lat, shortestEndLng(prevEnd[1], curr.lng)];
      const curved = isFlightTransport(curr.transportType);
      const approach =
        hasLeg && !approxSameCoord(prevEnd, from)
          ? ([prevEnd, from] as [[number, number], [number, number]])
          : undefined;
      segs.push({
        from,
        to,
        curved,
        approach,
        points: buildSegmentPolyline(from, to, curved),
        keyframeIndex: i,
      });
      prevEnd = to;
      positions.push(prevEnd);
    }

    return { segments: segs, stopPositions: positions };
  }, [keyframes, hasLeadingLeg]);

  const maxProgress = segments.length;
  const maxStopIndex = Math.max(0, keyframes.length - 1);
  const [playing, setPlaying] = useState(autoPlay && maxProgress > 0);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);

  const updateProgress = useCallback((next: number) => {
    progressRef.current = next;
    setProgress(next);
  }, []);

  const coordSignature = useMemo(
    () =>
      keyframes
        .map((k) => `${k.lat},${k.lng},${k.endLat ?? ''},${k.endLng ?? ''}`)
        .join('|'),
    [keyframes]
  );
  const prevCoordSigRef = useRef(coordSignature);

  // Reset only when route geometry changes; async photoUrl enrichment preserves playback progress.
  useEffect(() => {
    if (coordSignature !== prevCoordSigRef.current) {
      prevCoordSigRef.current = coordSignature;
      updateProgress(0);
      setPlaying(autoPlay && maxProgress > 0);
    } else if (progressRef.current > maxProgress) {
      updateProgress(maxProgress);
    }
  }, [coordSignature, maxProgress, autoPlay, updateProgress]);

  useEffect(() => {
    if (!playing || maxProgress <= 0) return;

    if (reducedMotion) {
      const intervalMs = Math.max(250, Math.round(1400 / speed));
      const timer = window.setInterval(() => {
        const next = Math.floor(progressRef.current) + 1;
        if (next >= maxProgress) {
          updateProgress(maxProgress);
          setPlaying(false);
        } else {
          updateProgress(next);
        }
      }, intervalMs);
      return () => window.clearInterval(timer);
    }

    let rafId = 0;
    let lastTime: number | null = null;
    const stepRatePerSec = 0.55 * speed; // ~1.8s per stop at 1x

    const tick = (now: number) => {
      if (lastTime === null) lastTime = now;
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const next = progressRef.current + dt * stepRatePerSec;
      if (next >= maxProgress) {
        updateProgress(maxProgress);
        setPlaying(false);
        return;
      }

      updateProgress(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, reducedMotion, maxProgress, updateProgress]);

  const activeIndex = useMemo(() => {
    if (keyframes.length === 0 || segments.length === 0) return 0;
    if (progress >= maxProgress) return keyframes.length - 1;
    if (hasLeadingLeg) {
      if (progress <= 1) return 0;
      const segIdx = Math.min(segments.length - 1, Math.floor(progress));
      const segT = progress - segIdx;
      const kfIdx = segments[segIdx].keyframeIndex;
      if (keyframes[kfIdx].endLat !== undefined && segT > 0.05) {
        return kfIdx;
      }
      return segT >= 0.5 ? kfIdx : Math.max(0, kfIdx - 1);
    }
    if (progress <= 0) return 0;
    const segIdx = Math.min(segments.length - 1, Math.floor(progress));
    const segT = progress - segIdx;
    const kfIdx = segments[segIdx].keyframeIndex;
    if (keyframes[kfIdx].endLat !== undefined && segT > 0.05) {
      return kfIdx;
    }
    return segT >= 0.5 ? kfIdx : Math.max(0, kfIdx - 1);
  }, [keyframes, segments, progress, maxProgress, hasLeadingLeg]);

  const activeKeyframe = keyframes[activeIndex];

  const routePoints = useMemo<[number, number][]>(() => {
    if (segments.length === 0) {
      return keyframes.map((k) => [k.lat, k.lng]);
    }
    const pts: [number, number][] = [];
    for (const seg of segments) {
      if (seg.approach) pts.push(...seg.approach);
      pts.push(...seg.points);
    }
    return pts;
  }, [keyframes, segments]);

  const initialBounds = useMemo(() => {
    if (routePoints.length === 0) return null;
    return new LatLngBounds(routePoints).pad(0.18);
  }, [routePoints]);

  // Announced only when playback is paused or scrubbed, so fast playback never floods a screen reader.
  const announcement =
    !playing && activeKeyframe
      ? `${activeKeyframe.dayLabel}, stop ${activeIndex + 1} of ${keyframes.length}: ${activeKeyframe.title}`
      : '';

  const handlePlayPause = () => {
    if (maxProgress <= 0) return;
    if (!playing && progressRef.current >= maxProgress - 0.001) {
      updateProgress(0);
    }
    setPlaying((p) => !p);
  };

  const handleReset = () => {
    setPlaying(false);
    updateProgress(0);
  };

  const handleCycleSpeed = () => {
    setSpeed((curr) => {
      const idx = SPEEDS.indexOf(curr);
      return SPEEDS[(idx + 1) % SPEEDS.length];
    });
  };

  if (keyframes.length === 0 || !initialBounds || !activeKeyframe) {
    return (
      <div className={`flex flex-col items-center justify-center p-6 text-sm text-slate dark:text-dusk-400 ${heightClassName} ${className}`}>
        Add coordinates to at least two stops to replay your route.
      </div>
    );
  }

  return (
    <div className={`flex flex-col overflow-hidden bg-white dark:bg-navy-900 ${heightClassName} ${className}`}>
      <div className="relative min-h-0 flex-1 z-0">
        <MapContainer
          bounds={initialBounds}
          scrollWheelZoom
          style={{ height: '100%', width: '100%' }}
          className="z-0"
        >
          <AppTileLayer forceOpenStreetMap={isPublic} />
          <MapUnmountGuard />
          <RouteReplayMapLayer
            keyframes={keyframes}
            segments={segments}
            stopPositions={stopPositions}
            routePoints={routePoints}
            coordSignature={coordSignature}
            progress={progress}
            activeIndex={activeIndex}
            playing={playing}
            reducedMotion={reducedMotion}
          />
        </MapContainer>

        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </div>

        {/* Floating Active Stop Card */}
        <div
          data-testid="replay-stop-card"
          className="pointer-events-auto absolute left-3 top-3 z-[450] max-w-[calc(100%-5rem)] sm:max-w-xs rounded-xl border border-gray-200/90 bg-white/95 p-2.5 shadow-md backdrop-blur-sm dark:border-dusk-700 dark:bg-navy-800/95"
        >
          <div className="flex items-start gap-2.5">
            {activeKeyframe.photoUrl && <ReplayStopThumbnail photoUrl={activeKeyframe.photoUrl} />}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary-700 dark:text-gold">
                <span>{activeKeyframe.dayLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate dark:text-dusk-400 font-medium">
                  {activeIndex + 1}/{keyframes.length}
                </span>
              </div>
              <div className="truncate font-display text-sm font-semibold text-charcoal dark:text-white">
                {activeKeyframe.title}
              </div>
              {activeKeyframe.subtitle && (
                <div className="truncate text-xs text-slate dark:text-dusk-300">
                  {activeKeyframe.subtitle}
                </div>
              )}
              {!isPublic && activeKeyframe.rating != null && activeKeyframe.rating > 0 && (
                <div className="mt-1">
                  <StarRatingDisplay value={activeKeyframe.rating} />
                </div>
              )}
            </div>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit route replay"
            className="pointer-events-auto absolute right-3 top-3 z-[450] inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-charcoal shadow-sm backdrop-blur-sm hover:bg-gray-50 dark:border-dusk-700 dark:bg-navy-800/95 dark:text-white dark:hover:bg-dusk-800"
          >
            <Icon name="close" size={14} />
            <span className="hidden sm:inline">Exit replay</span>
          </button>
        )}
      </div>

      {/* Bottom Scrubber & Playback Control Bar */}
      <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 bg-white px-3 py-2 dark:border-dusk-700 dark:bg-navy-900">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handlePlayPause}
            aria-label={playing ? 'Pause replay' : 'Play replay'}
            disabled={maxProgress <= 0}
            className="inline-flex items-center gap-1 rounded-lg bg-primary-600 px-2.5 py-1 text-xs font-semibold text-white shadow-sm hover:bg-primary-700 disabled:opacity-50 dark:bg-gold dark:text-navy-950 dark:hover:bg-gold/90"
          >
            <Icon name={playing ? 'pause' : 'play'} size={14} />
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset replay"
            title="Reset to start"
            className="inline-flex items-center justify-center rounded-lg border border-gray-200 p-1.5 text-slate hover:bg-gray-50 hover:text-charcoal dark:border-dusk-700 dark:text-dusk-300 dark:hover:bg-dusk-800 dark:hover:text-white"
          >
            <Icon name="sync" size={14} />
          </button>

          <button
            type="button"
            onClick={handleCycleSpeed}
            aria-label={`Playback speed ${speed}x`}
            title="Cycle playback speed"
            className="inline-flex min-w-[2.4rem] items-center justify-center rounded-lg border border-gray-200 px-2 py-1 text-xs font-semibold text-charcoal hover:bg-gray-50 dark:border-dusk-700 dark:text-white dark:hover:bg-dusk-800"
          >
            {speed}x
          </button>
        </div>

        <input
          type="range"
          min={0}
          max={maxStopIndex}
          step={1}
          value={activeIndex}
          aria-label="Journey progress"
          aria-valuetext={`${activeKeyframe.dayLabel}, ${activeKeyframe.title}, stop ${activeIndex + 1} of ${keyframes.length}`}
          onChange={(event) => {
            const targetIdx = Number(event.target.value);
            setPlaying(false);
            updateProgress(
              hasLeadingLeg
                ? targetIdx === 0
                  ? 0
                  : Math.min(maxProgress, targetIdx + 1)
                : Math.min(maxProgress, targetIdx)
            );
          }}
          className="min-w-[100px] flex-1 accent-primary-600 dark:accent-gold cursor-pointer"
        />

        <span className="shrink-0 text-xs font-medium text-slate dark:text-dusk-300">
          {activeKeyframe.dayLabel} · Stop {activeIndex + 1} of {keyframes.length}
        </span>
      </div>
    </div>
  );
}
