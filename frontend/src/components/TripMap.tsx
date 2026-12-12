import type { ReactNode } from "react";
import Icon from './ui/Icon';
import { useMemo } from "react";
import { MapContainer, TileLayer, Polyline, Marker, Popup, Tooltip } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Transportation, TransportationType } from "../types/transportation";
import { useMapTiles } from "../hooks/useMapTiles";
import MapUnmountGuard from "./map/MapUnmountGuard";
import { useUnits } from "../hooks/useUnits";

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

// Calculate bounds for all routes
const calculateBounds = (
  transportations: Transportation[]
): [[number, number], [number, number]] | null => {
  const points: [number, number][] = [];

  transportations.forEach((t) => {
    if (t.route) {
      points.push([t.route.from.latitude, t.route.from.longitude]);
      points.push([t.route.to.latitude, t.route.to.longitude]);
    }
  });

  if (points.length === 0) return null;

  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);

  return [
    [Math.min(...lats), Math.min(...lngs)],
    [Math.max(...lats), Math.max(...lngs)],
  ];
};

export default function TripMap({ transportations, height = "500px", children }: TripMapProps) {
  const tileConfig = useMapTiles();
  const { formatDistance } = useUnits();

  // Filter to only ground/sea transportation with valid routes
  const groundTransportations = useMemo(
    () =>
      transportations.filter(
        (t) =>
          GROUND_TRANSPORT_TYPES.includes(t.type) &&
          t.route &&
          t.route.from.latitude &&
          t.route.from.longitude &&
          t.route.to.latitude &&
          t.route.to.longitude
      ),
    [transportations]
  );

  // Calculate map bounds
  const bounds = useMemo(
    () => calculateBounds(groundTransportations),
    [groundTransportations]
  );

  // Default center if no routes
  const defaultCenter: [number, number] = [40, -95]; // Center of US
  const defaultZoom = 4;

  if (groundTransportations.length === 0 && !children) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-gray-500 dark:text-dusk-400">
        <Icon name="map" className="w-16 h-16 mb-4 text-gray-300 dark:text-dusk-600" />
        <p className="text-lg font-medium">No ground or sea routes to display</p>
        <p className="text-sm mt-1">
          Add transport legs (train, bus, car, ferry, etc.) with locations to see them on
          the map.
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
          groundTransportations.some((t) => t.type === type)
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
          bounds={bounds || undefined}
          center={bounds ? undefined : defaultCenter}
          zoom={bounds ? undefined : defaultZoom}
          scrollWheelZoom={true}
          className="h-full w-full z-0"
          zoomControl={true}
        >
          <MapUnmountGuard />
          <TileLayer
            key={tileConfig.url}
            url={tileConfig.url}
            attribution={tileConfig.attribution}
            maxZoom={tileConfig.maxZoom}
          />

          {groundTransportations.map((transportation) => {
            if (!transportation.route) return null;

            const { from, to, geometry } = transportation.route;
            const routeColor = getRouteColor(transportation.type);
            const transportIcon = getTransportationIcon(transportation.type);

            // Use actual route geometry if available, otherwise straight line
            const routePath = geometry
              ? geometry.map(([lon, lat]) => [lat, lon] as [number, number])
              : ([[from.latitude, from.longitude], [to.latitude, to.longitude]] as [number, number][]);

            return (
              <div key={transportation.id}>
                {/* Departure marker */}
                <Marker position={[from.latitude, from.longitude]} icon={transportIcon}>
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

                {/* Arrival marker */}
                <Marker position={[to.latitude, to.longitude]} icon={transportIcon}>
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

                {/* Route path */}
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
              </div>
            );
          })}
          {children}
        </MapContainer>
      </div>

      {/* Route summary */}
      <div className="text-sm text-gray-600 dark:text-dusk-400">
        Showing {groundTransportations.length} route
        {groundTransportations.length !== 1 ? "s" : ""} (excludes flights)
      </div>
    </div>
  );
}
