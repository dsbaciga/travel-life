import type { ReactNode } from "react";
import Icon from './ui/Icon';
import { useMemo } from "react";
import { MapContainer, Polyline, Marker, Popup, Tooltip } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Transportation, TransportationType } from "../types/transportation";
import AppTileLayer from "./AppTileLayer";
import MapUnmountGuard from "./map/MapUnmountGuard";
import { useUnits } from "../hooks/useUnits";
import { toPoint, type AgendaPoint } from "../utils/agendaPoints";
import { SINGLE_PLACE_ZOOM, isSinglePoint, pointsSignature } from "../utils/placesBounds";

interface TripMapProps {
  transportations: Transportation[];
  height?: string;
  /** Extra Leaflet layers drawn inside the map (the recorded route). */
  children?: ReactNode;
}

// Land and sea transportation types (excluding flights)
const GROUND_TRANSPORT_TYPES: TransportationType[] = [
  "train",
  "bus",
  "car",
  "ferry",
  "bicycle",
  "walk",
  "other",
];

// Get marker icon based on transportation type (colored circle matching route)
const getTransportationIcon = (type: TransportationType) => {
  const color = getRouteColor(type);

  return L.divIcon({
    html: `<div style="width: 12px; height: 12px; background-color: ${color}; border: 2px solid white; border-radius: 50%; box-shadow: 0 1px 3px rgba(0,0,0,0.3);"></div>`,
    className: "custom-div-icon",
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  });
};

// Get color for route line based on transportation type
const getRouteColor = (type: TransportationType): string => {
  const colorMap: Record<TransportationType, string> = {
    flight: "#3b82f6", // blue (not used but included for type safety)
    train: "#dc2626", // red
    bus: "#16a34a", // green
    car: "#f59e0b", // amber
    ferry: "#0891b2", // cyan
    bicycle: "#8b5cf6", // purple
    walk: "#ec4899", // pink
    other: "#6b7280", // gray
  };
  return colorMap[type];
};

interface LegEnd extends AgendaPoint {
  name: string;
}

interface MappedLeg {
  leg: Transportation;
  from: LegEnd | null;
  to: LegEnd | null;
}

/** One end of a leg, when it is linked to a place with coordinates. */
const legEnd = (
  place: { name: string; latitude?: number | null; longitude?: number | null } | null | undefined
): LegEnd | null => {
  const point = toPoint(place);
  return place && point ? { ...point, name: place.name } : null;
};

const toLatLng = (end: LegEnd): [number, number] => [end.latitude, end.longitude];

export default function TripMap({ transportations, height = "500px", children }: TripMapProps) {
  const { formatDistance } = useUnits();

  // Ground and sea legs with a place at either end. `route` only exists when both ends have one, so a
  // leg with a single place (a car picked up and returned at one spot) falls back to that place.
  const mappedLegs = useMemo<MappedLeg[]>(
    () =>
      transportations
        .filter((t) => GROUND_TRANSPORT_TYPES.includes(t.type))
        .map((leg) => ({
          leg,
          from: legEnd(leg.route?.from) ?? legEnd(leg.fromLocation),
          to: legEnd(leg.route?.to) ?? legEnd(leg.toLocation),
        }))
        .filter(({ from, to }) => from !== null || to !== null),
    [transportations]
  );

  const points = useMemo(
    () => mappedLegs.flatMap(({ from, to }) => [from, to].flatMap((end) => (end ? [toLatLng(end)] : []))),
    [mappedLegs]
  );

  // Default center if nothing is pinned
  const defaultCenter: [number, number] = [40, -95]; // Center of US
  const defaultZoom = 4;

  // Fitting bounds of no size would zoom all the way in, so a single spot gets a fixed zoom.
  const view =
    points.length === 0
      ? { center: defaultCenter, zoom: defaultZoom }
      : isSinglePoint(points)
        ? { center: points[0], zoom: SINGLE_PLACE_ZOOM }
        : { bounds: L.latLngBounds(points) };

  if (mappedLegs.length === 0 && !children) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-gray-500 dark:text-dusk-400">
        <Icon name="map" className="w-16 h-16 mb-4 text-gray-300 dark:text-dusk-600" />
        <p className="text-lg font-medium">No ground or sea transport to show</p>
        <p className="text-sm mt-1">
          Open a train, car, bus or ferry and choose a From place or a To place to see it here.
        </p>
      </div>
    );
  }

  // A percentage height has nothing to resolve against inside this auto-height
  // wrapper, so "100%" switches to a flex column that fills the parent instead.
  const fillParent = height === "100%";

  return (
    <div className={fillParent ? "flex flex-col gap-2 h-full" : "space-y-4"}>
      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm shrink-0">
        {GROUND_TRANSPORT_TYPES.filter((type) =>
          mappedLegs.some(({ leg }) => leg.type === type)
        ).map((type) => (
          <div key={type} className="flex items-center gap-2">
            <div
              className="w-4 h-1 rounded"
              style={{ backgroundColor: getRouteColor(type) }}
            />
            <span className="capitalize text-gray-700 dark:text-dusk-300">{type}</span>
          </div>
        ))}
      </div>

      {/* Map */}
      <div
        className={`${
          fillParent ? "flex-1 min-h-[200px]" : "map-container-dynamic"
        } rounded-lg overflow-hidden border border-gray-300 dark:border-dusk-600 w-full relative z-0`}
        style={fillParent ? undefined : { "--map-height": height }}
      >
        <MapContainer
          // Leaflet reads the view only on mount, so a new set of places starts a new map.
          key={pointsSignature(points)}
          {...view}
          scrollWheelZoom={true}
          className="h-full w-full z-0"
          zoomControl={true}
        >
          <MapUnmountGuard />
          <AppTileLayer />

          {mappedLegs.map(({ leg: transportation, from, to }) => {
            const geometry = transportation.route?.geometry;
            const routeColor = getRouteColor(transportation.type);
            const transportIcon = getTransportationIcon(transportation.type);

            // Use actual route geometry if available, otherwise straight line
            const routePath = geometry
              ? geometry.map(([lon, lat]) => [lat, lon] as [number, number])
              : from && to
                ? [toLatLng(from), toLatLng(to)]
                : null;

            return (
              <div key={transportation.id}>
                {/* Departure marker */}
                {from && (
                  <Marker position={toLatLng(from)} icon={transportIcon}>
                    <Tooltip direction="top" offset={[0, -6]}>
                      {from.name}
                    </Tooltip>
                    <Popup>
                      <div className="text-sm">
                        <strong>From:</strong> {from.name}
                        {transportation.departureTime && (
                          <div className="text-gray-600">
                            {new Date(transportation.departureTime).toLocaleString(undefined, { hour12: true })}
                          </div>
                        )}
                      </div>
                    </Popup>
                  </Marker>
                )}

                {/* Arrival marker */}
                {to && (
                  <Marker position={toLatLng(to)} icon={transportIcon}>
                    <Tooltip direction="top" offset={[0, -6]}>
                      {to.name}
                    </Tooltip>
                    <Popup>
                      <div className="text-sm">
                        <strong>To:</strong> {to.name}
                        {transportation.arrivalTime && (
                          <div className="text-gray-600">
                            {new Date(transportation.arrivalTime).toLocaleString(undefined, { hour12: true })}
                          </div>
                        )}
                      </div>
                    </Popup>
                  </Marker>
                )}

                {/* Route path */}
                {from && to && routePath && (
                  <Polyline
                    positions={routePath}
                    pathOptions={{
                      color: routeColor,
                      weight: 4,
                      opacity: 0.8,
                      dashArray: geometry ? undefined : "8, 8",
                    }}
                  >
                    <Popup>
                      <div className="text-sm">
                        <strong className="capitalize">{transportation.type}</strong>
                        <div>
                          {from.name} → {to.name}
                        </div>
                        {transportation.carrier && (
                          <div className="text-gray-600">{transportation.carrier}</div>
                        )}
                        {transportation.calculatedDistance && (
                          <div className="text-gray-600">
                            {formatDistance(transportation.calculatedDistance)}
                          </div>
                        )}
                      </div>
                    </Popup>
                  </Polyline>
                )}
              </div>
            );
          })}
          {children}
        </MapContainer>
      </div>

      {/* Route summary */}
      <div className="text-sm text-gray-600 dark:text-dusk-400">
        Showing {mappedLegs.length} transport {mappedLegs.length === 1 ? "leg" : "legs"} (flights not
        included)
      </div>
    </div>
  );
}
