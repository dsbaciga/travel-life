/**
 * TravelStatsWidget - Lifetime travel statistics at a glance.
 * Reuses cached trips, visited-places, and transportation queries instead of
 * issuing per-trip requests, and matches the editorial Home stats aesthetic.
 */

import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Icon, { type IconName } from '../ui/Icon';
import { Skeleton } from '../Skeleton';
import tripService from '../../services/trip.service';
import locationService from '../../services/location.service';
import transportationService from '../../services/transportation.service';
import { useUnits } from '../../hooks/useUnits';
import { distanceValue, distanceUnitLabel, otherMeasurementSystem } from '../../utils/units';
import { TripStatus } from '../../types/trip';

interface StatTile {
  label: string;
  valueDisplay: string;
  subtext?: string;
  icon: IconName;
  to: string;
}

export default function TravelStatsWidget() {
  const { system } = useUnits();
  const queryClient = useQueryClient();
  const [isRecalculating, setIsRecalculating] = useState(false);

  const { data: trips = [], isLoading: tripsLoading } = useQuery({
    queryKey: ['trips', 'stats-all'],
    queryFn: async () => {
      const response = await tripService.getTrips({ limit: 1000 });
      return response.trips;
    },
    staleTime: 5 * 60 * 1000,
  });

  // Shares the exact cache key with HomeStatsStrip and TodayMap.
  const { data: allPlaces, isLoading: placesLoading } = useQuery({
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
    const totalPhotos = activeTrips.reduce((sum, t) => sum + (t._count?.photos ?? 0), 0);
    const totalLocations = activeTrips.reduce((sum, t) => sum + (t._count?.locations ?? 0), 0);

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
      completedTrips: activeTrips.filter((t) => t.status === TripStatus.COMPLETED).length,
      inProgressTrips: activeTrips.filter((t) => t.status === TripStatus.IN_PROGRESS).length,
      plannedTrips: activeTrips.filter(
        (t) => t.status === TripStatus.PLANNED || t.status === TripStatus.PLANNING
      ).length,
      dreamTrips: activeTrips.filter((t) => t.status === TripStatus.DREAM).length,
      totalPhotos,
      totalLocations,
      countriesVisited: uniqueCountries.size,
      totalDistanceKm,
    };
  }, [trips, allPlaces]);

  const compactDistance = (km: number, forSystem: typeof system): string => {
    const value = distanceValue(km, forSystem);
    const label = distanceUnitLabel(forSystem);
    return value < 1000 ? `${Math.round(value).toLocaleString()} ${label}` : `${(value / 1000).toFixed(1)}K ${label}`;
  };

  const handleRecalculateDistances = async () => {
    setIsRecalculating(true);
    try {
      let totalRecalculated = 0;
      for (const trip of trips) {
        try {
          const result = await transportationService.recalculateDistancesForTrip(trip.id);
          totalRecalculated += result.count;
        } catch (error) {
          console.error(`Failed to recalculate distances for trip ${trip.id}:`, error);
        }
      }

      toast.success(`Recalculated distances for ${totalRecalculated} transport entries`);
      await queryClient.invalidateQueries({ queryKey: ['today-map', 'all-places'] });
    } catch {
      toast.error("Couldn't recalculate distances. Try again.");
    } finally {
      setIsRecalculating(false);
    }
  };

  const statItems: StatTile[] = [
    {
      label: 'Trips',
      valueDisplay: stats.totalTrips.toLocaleString(),
      subtext:
        stats.completedTrips > 0 ? `${stats.completedTrips} completed` : undefined,
      icon: 'trip',
      to: '/trips',
    },
    {
      label: 'Countries',
      valueDisplay: stats.countriesVisited.toLocaleString(),
      icon: 'globe',
      to: '/places-visited?scope=all',
    },
    {
      label: 'Places',
      valueDisplay: stats.totalLocations.toLocaleString(),
      icon: 'place',
      to: '/places-visited?scope=all',
    },
    {
      label: 'Distance',
      valueDisplay: compactDistance(stats.totalDistanceKm, system),
      subtext:
        stats.totalDistanceKm > 0
          ? compactDistance(stats.totalDistanceKm, otherMeasurementSystem(system))
          : undefined,
      icon: 'route',
      to: '/places-visited?scope=all',
    },
    {
      label: 'Photos',
      valueDisplay: stats.totalPhotos.toLocaleString(),
      icon: 'photos',
      to: '/albums',
    },
  ];

  const isLoading = tripsLoading || placesLoading;

  if (isLoading) {
    return (
      <div className="card">
        <div className="flex items-center justify-between gap-3 mb-5">
          <Skeleton className="h-6 w-36 rounded" />
          <Skeleton className="h-9 w-40 rounded-lg" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section aria-labelledby="lifetime-stats-heading" className="card space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow text-slate dark:text-dusk-400">Lifetime totals</p>
          <h2
            id="lifetime-stats-heading"
            className="text-xl font-display font-bold text-charcoal dark:text-white"
          >
            Across every trip
          </h2>
        </div>

        <button
          type="button"
          onClick={handleRecalculateDistances}
          disabled={isRecalculating || trips.length === 0}
          className="btn btn-secondary inline-flex items-center gap-2 text-sm disabled:opacity-50"
        >
          <Icon
            name={isRecalculating ? 'spinner' : 'refresh'}
            size={16}
            className={isRecalculating ? 'animate-spin' : undefined}
          />
          {isRecalculating ? 'Recalculating…' : 'Recalculate distances'}
        </button>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {statItems.map((stat) => (
          <Link
            key={stat.label}
            to={stat.to}
            className="group rounded-xl p-4 bg-cream/70 dark:bg-navy-900/50 border border-primary-500/10 dark:border-navy-700 hover:border-primary-300 dark:hover:border-gold/40 transition-colors"
          >
            <div className="flex items-center justify-between gap-2 text-slate dark:text-dusk-400 mb-2">
              <span className="text-xs font-medium">{stat.label}</span>
              <Icon
                name={stat.icon}
                size={18}
                className="text-primary-600/80 dark:text-gold/80 group-hover:text-primary-600 dark:group-hover:text-gold transition-colors"
              />
            </div>
            <div className="text-2xl sm:text-3xl font-display font-bold text-charcoal dark:text-white tabular-nums leading-tight">
              {stat.valueDisplay}
            </div>
            {stat.subtext && (
              <div className="mt-1 text-xs text-slate dark:text-dusk-400 tabular-nums">
                {stat.subtext}
              </div>
            )}
          </Link>
        ))}
      </div>

      {/* Trip status breakdown */}
      {(stats.inProgressTrips > 0 || stats.plannedTrips > 0 || stats.dreamTrips > 0) && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-4 border-t border-primary-500/10 dark:border-navy-700 text-sm text-slate dark:text-dusk-300 tabular-nums">
          {stats.inProgressTrips > 0 && (
            <span className="inline-flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
              <span className="font-semibold text-charcoal dark:text-white">
                {stats.inProgressTrips}
              </span>{' '}
              in progress
            </span>
          )}
          {stats.plannedTrips > 0 && (
            <span className="inline-flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-sky-500" aria-hidden="true" />
              <span className="font-semibold text-charcoal dark:text-white">
                {stats.plannedTrips}
              </span>{' '}
              upcoming or planning
            </span>
          )}
          {stats.dreamTrips > 0 && (
            <span className="inline-flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-purple-500" aria-hidden="true" />
              <span className="font-semibold text-charcoal dark:text-white">
                {stats.dreamTrips}
              </span>{' '}
              {stats.dreamTrips === 1 ? 'dream idea' : 'dream ideas'}
            </span>
          )}
        </div>
      )}
    </section>
  );
}
