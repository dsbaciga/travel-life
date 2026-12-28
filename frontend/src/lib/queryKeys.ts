/**
 * Centralized TanStack Query key factory.
 *
 * Keeping key roots and builders in one module ensures that:
 * - Queries, invalidations, and IndexedDB persistence (PERSISTABLE_QUERY_KEYS)
 *   stay in sync without casing or spelling drift.
 * - Scoped invalidation (e.g., `queryKeys.entityLinks.byTrip(tripId)`) matches
 *   every child query under that prefix.
 */

export const QUERY_KEY_ROOTS = {
  trips: 'trips',
  trip: 'trip',
  locations: 'locations',
  location: 'location',
  locationLinks: 'locationLinks',
  tripCities: 'tripCities',
  activities: 'activities',
  activity: 'activity',
  lodging: 'lodging',
  transportation: 'transportation',
  photos: 'photos',
  photo: 'photo',
  albums: 'albums',
  album: 'album',
  journals: 'journals',
  journal: 'journal',
  companions: 'companions',
  tags: 'tags',
  checklists: 'checklists',
  checklist: 'checklist',
  savedLinks: 'savedLinks',
  customItems: 'customItems',
  budgetSummary: 'budget-summary',
  expenses: 'expenses',
  emergencyCard: 'emergency-card',
  weather: 'weather',
  tripSeries: 'tripSeries',
  user: 'user',
  settings: 'settings',
  openingChecks: 'openingChecks',
  tripLinkSummary: 'tripLinkSummary',
  entityLinks: 'entityLinks',
  deadlines: 'deadlines',
  tripValidation: 'tripValidation',
  tripValidationStatus: 'trip-validation-status',
  foodLog: 'food-log',
} as const;

export const queryKeys = {
  user: {
    all: [QUERY_KEY_ROOTS.user] as const,
    me: () => [QUERY_KEY_ROOTS.user, 'me'] as const,
  },

  trips: {
    all: [QUERY_KEY_ROOTS.trips] as const,
    list: (params?: Record<string, unknown>) =>
      params ? ([QUERY_KEY_ROOTS.trips, params] as const) : ([QUERY_KEY_ROOTS.trips] as const),
    detail: (tripId: number) => [QUERY_KEY_ROOTS.trip, tripId] as const,
  },

  tripItems: {
    locations: (tripId: number) => [QUERY_KEY_ROOTS.locations, tripId] as const,
    locationLinks: (tripId: number) => [QUERY_KEY_ROOTS.locationLinks, tripId] as const,
    activities: (tripId: number) => [QUERY_KEY_ROOTS.activities, tripId] as const,
    transportation: (tripId: number) => [QUERY_KEY_ROOTS.transportation, tripId] as const,
    lodging: (tripId: number) => [QUERY_KEY_ROOTS.lodging, tripId] as const,
    journal: (tripId: number) => [QUERY_KEY_ROOTS.journal, tripId] as const,
    customItems: (tripId: number) => [QUERY_KEY_ROOTS.customItems, tripId] as const,
    tags: (tripId: number) => [QUERY_KEY_ROOTS.tags, tripId] as const,
    checklists: (tripId: number) => [QUERY_KEY_ROOTS.checklists, tripId] as const,
    companions: (tripId: number) => [QUERY_KEY_ROOTS.companions, tripId] as const,
    albums: (tripId: number) => [QUERY_KEY_ROOTS.albums, tripId] as const,
    budgetSummary: (tripId: number) => [QUERY_KEY_ROOTS.budgetSummary, tripId] as const,
    expenses: (tripId: number) => [QUERY_KEY_ROOTS.expenses, tripId] as const,
    openingChecks: (tripId: number) => [QUERY_KEY_ROOTS.openingChecks, tripId] as const,
    linkSummary: (tripId: number) => [QUERY_KEY_ROOTS.tripLinkSummary, tripId] as const,
    deadlines: (tripId: number) => [QUERY_KEY_ROOTS.deadlines, 'trip', tripId] as const,
    validation: (tripId: number) => [QUERY_KEY_ROOTS.tripValidation, tripId] as const,
    validationStatus: (tripId: number) => [QUERY_KEY_ROOTS.tripValidationStatus, tripId] as const,
    foodLog: (tripId: number) => [QUERY_KEY_ROOTS.foodLog, 'trip', tripId] as const,
  },

  entityLinks: {
    byTrip: (tripId: number) => [QUERY_KEY_ROOTS.entityLinks, tripId] as const,
    byTargetType: (tripId: number, targetType: string) =>
      [QUERY_KEY_ROOTS.entityLinks, tripId, targetType] as const,
    byEntity: (tripId: number, entityType: string, entityId: number) =>
      [QUERY_KEY_ROOTS.entityLinks, tripId, entityType, entityId] as const,
  },

  foodLog: {
    all: [QUERY_KEY_ROOTS.foodLog] as const,
    byTrip: (tripId: number) => [QUERY_KEY_ROOTS.foodLog, 'trip', tripId] as const,
    search: (filters: Record<string, unknown>) =>
      [QUERY_KEY_ROOTS.foodLog, 'search', filters] as const,
  },
} as const;
