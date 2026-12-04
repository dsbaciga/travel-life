import { useMemo } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import Icon, { type IconName } from '../ui/Icon';
import locationService from '../../services/location.service';
import transportationService from '../../services/transportation.service';
import { useUnits } from '../../hooks/useUnits';
import { distanceValue, distanceUnitLabel } from '../../utils/units';
import { TripStatus, type Trip } from '../../types/trip';

interface HomeStatsStripProps {
  trips: Trip[];
}

interface StatTile {
  label: string;
  value: string;
  subtext?: string;
  icon: IconName;
  to: string;
}

/**
 * Compact, always-present travel stats strip.
 * Reuses the already-fetched trips list and the shared `['today-map', 'all-places']`
 * query cache so it adds no per-trip request waterfall.
 */
export default function HomeStatsStrip({ trips }: HomeStatsStripProps) {
  const { system } = useUnits();

  // Shares the exact cache key with TodayMap's "All trips" scope.
  const { data: allPlaces } = useQuery({
    queryKey: ['today-map', 'all-places'],
    queryFn: async () => {
      const [locations, transportation] = await Promise.all([
        locationService.getAllTripLocations(),
        transportationService.getAllTransportation(),
      ]);
      return { locations, transportation };
    },
    staleTime: 5 * 60 * 1000,
  });

  const stats = useMemo(() => {
    const activeTrips = trips.filter((t) => t.status !== TripStatus.CANCELLED);
    const completedCount = activeTrips.filter((t) => t.status === TripStatus.COMPLETED).length;
    const upcomingCount = activeTrips.filter(
      (t) =>
        t.status === TripStatus.IN_PROGRESS ||
        t.status === TripStatus.PLANNED ||
        t.status === TripStatus.PLANNING
    ).length;
    const dreamCount = activeTrips.filter((t) => t.status === TripStatus.DREAM).length;

    const totalPhotos = activeTrips.reduce((sum, t) => sum + (t._count?.photos ?? 0), 0);
    const totalPlaces = activeTrips.reduce((sum, t) => sum + (t._count?.locations ?? 0), 0);

    // /locations/visited only returns mappable places, so it feeds the countries count only.
    const locations = allPlaces?.locations ?? [];
    const uniqueCountries = new Set<string>();
    for (const loc of locations) {
      if (loc.address) {
        const parts = loc.address.split(',').map((p) => p.trim());
        const country = parts[parts.length - 1];
        if (country && country.length < 50) {
          uniqueCountries.add(country);
        }
      }
    }

    let totalDistanceKm = 0;
    for (const leg of allPlaces?.transportation ?? []) {
      if (leg.calculatedDistance) {
        const numeric = Number(leg.calculatedDistance);
        if (Number.isFinite(numeric)) {
          totalDistanceKm += numeric;
        }
      }
    }

    return {
      totalTrips: activeTrips.length,
      completedCount,
      upcomingCount,
      dreamCount,
      countries: uniqueCountries.size,
      totalPlaces,
      totalPhotos,
      totalDistanceKm,
    };
  }, [trips, allPlaces]);

  const formattedDistance = useMemo(() => {
    if (stats.totalDistanceKm <= 0) return `0 ${distanceUnitLabel(system)}`;
    const value = distanceValue(stats.totalDistanceKm, system);
    const label = distanceUnitLabel(system);
    return value < 1000
      ? `${Math.round(value).toLocaleString()} ${label}`
      : `${(value / 1000).toFixed(1)}K ${label}`;
  }, [stats.totalDistanceKm, system]);

  const tripSubtext =
    [
      stats.upcomingCount > 0 && `${stats.upcomingCount} upcoming`,
      stats.dreamCount > 0 && `${stats.dreamCount} ${stats.dreamCount === 1 ? 'idea' : 'ideas'}`,
    ]
      .filter(Boolean)
      .join(' · ') || (stats.completedCount > 0 ? `${stats.completedCount} completed` : undefined);

  const tiles: StatTile[] = [
    {
      label: 'Trips',
      value: stats.totalTrips.toLocaleString(),
      subtext: tripSubtext,
      icon: 'trip',
      to: '/trips',
    },
    {
      label: 'Countries',
      value: stats.countries.toLocaleString(),
      icon: 'globe',
      to: '/places-visited?scope=all',
    },
    {
      label: 'Places',
      value: stats.totalPlaces.toLocaleString(),
      icon: 'place',
      to: '/places-visited?scope=all',
    },
    {
      label: 'Distance',
      value: formattedDistance,
      icon: 'route',
      to: '/travel-stats',
    },
    {
      label: 'Photos',
      value: stats.totalPhotos.toLocaleString(),
      icon: 'photos',
      to: '/albums',
    },
  ];

  return (
    <section aria-labelledby="home-stats-heading" className="card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <div>
          <p className="eyebrow text-slate dark:text-dusk-400">Your travels</p>
          <h2
            id="home-stats-heading"
            className="text-lg font-display font-bold text-charcoal dark:text-white"
          >
            At a glance
          </h2>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <Link
            to="/trip-calendar"
            className="inline-flex items-center min-h-[44px] -my-2 text-slate dark:text-dusk-300 hover:text-primary-600 dark:hover:text-gold transition-colors"
          >
            Calendar
          </Link>
          <Link
            to="/travel-stats"
            className="inline-flex items-center min-h-[44px] -my-2 font-medium text-primary-600 dark:text-gold hover:underline"
          >
            Full stats →
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {tiles.map((tile) => (
          <Link
            key={tile.label}
            to={tile.to}
            className="group rounded-xl p-3.5 bg-cream/70 dark:bg-navy-900/50 border border-primary-500/10 dark:border-navy-700 hover:border-primary-300 dark:hover:border-gold/40 transition-colors"
          >
            <div className="flex items-center justify-between gap-2 text-slate dark:text-dusk-400 mb-1.5">
              <span className="text-xs font-medium">{tile.label}</span>
              <Icon
                name={tile.icon}
                size={16}
                className="text-primary-600/80 dark:text-gold/80 group-hover:text-primary-600 dark:group-hover:text-gold transition-colors"
              />
            </div>
            <p className="text-2xl font-display font-bold text-charcoal dark:text-white tabular-nums leading-tight">
              {tile.value}
            </p>
            {tile.subtext && (
              <p className="mt-0.5 text-xs text-slate dark:text-dusk-400 truncate tabular-nums">
                {tile.subtext}
              </p>
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}
