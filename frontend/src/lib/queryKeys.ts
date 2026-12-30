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
  tripPermission: 'trip-permission',
  storyPhotos: 'story-photos',
  expenseParticipants: 'expense-participants',
  settleUp: 'settle-up',
  dayTravelTimes: 'dayTravelTimes',
  trackSummary: 'trackSummary',
  trackRoute: 'trackRoute',
  wrapUp: 'wrapUp',
  pdfImport: 'pdfImport',
  companionDossier: 'companion-dossier',
  savedLinksInboxCount: 'savedLinksInboxCount',
  pendingCount: 'pendingCount',
  invitations: 'invitations',
  librarySummary: 'library-summary',
  tripComparison: 'trip-comparison',
  memories: 'memories',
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
    activeCandidates: () => [QUERY_KEY_ROOTS.trips, 'active-candidates'] as const,
    savedLinkPicker: () => [QUERY_KEY_ROOTS.trips, 'savedLinkPicker'] as const,
    permission: (tripId: number | null | undefined) =>
      [QUERY_KEY_ROOTS.tripPermission, tripId] as const,
    storyPhotos: (tripId: number) => [QUERY_KEY_ROOTS.storyPhotos, tripId] as const,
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
    expenseParticipants: (tripId: number) =>
      [QUERY_KEY_ROOTS.expenseParticipants, tripId] as const,
    settleUp: (tripId: number) => [QUERY_KEY_ROOTS.settleUp, tripId] as const,
    emergencyCard: (tripId: number) => [QUERY_KEY_ROOTS.emergencyCard, tripId] as const,
    openingChecks: (tripId: number) => [QUERY_KEY_ROOTS.openingChecks, tripId] as const,
    linkSummary: (tripId: number | undefined) => [QUERY_KEY_ROOTS.tripLinkSummary, tripId] as const,
    deadlines: (tripId: number) => [QUERY_KEY_ROOTS.deadlines, 'trip', tripId] as const,
    validation: (tripId: number) => [QUERY_KEY_ROOTS.tripValidation, tripId] as const,
    validationStatus: (tripId: number) => [QUERY_KEY_ROOTS.tripValidationStatus, tripId] as const,
    foodLog: (tripId: number) => [QUERY_KEY_ROOTS.foodLog, 'trip', tripId] as const,
    dayTravelTimes: (tripId: number | undefined, keys: string | string[]) =>
      [QUERY_KEY_ROOTS.dayTravelTimes, tripId, keys] as const,
    trackSummary: (tripId: number, timezone: string) =>
      [QUERY_KEY_ROOTS.trackSummary, tripId, timezone] as const,
    trackRoute: (tripId: number, scopeKey: string | null, timezone: string) =>
      [QUERY_KEY_ROOTS.trackRoute, tripId, scopeKey, timezone] as const,
  },

  deadlines: {
    all: [QUERY_KEY_ROOTS.deadlines] as const,
    byTrip: (tripId: number) => [QUERY_KEY_ROOTS.deadlines, 'trip', tripId] as const,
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

  checklists: {
    all: [QUERY_KEY_ROOTS.checklists] as const,
    defaultsStatus: () => [QUERY_KEY_ROOTS.checklists, 'defaults-status'] as const,
    detailAll: [QUERY_KEY_ROOTS.checklist] as const,
    detail: (checklistId: number) => [QUERY_KEY_ROOTS.checklist, checklistId] as const,
  },

  tags: {
    all: [QUERY_KEY_ROOTS.tags] as const,
  },

  companions: {
    all: [QUERY_KEY_ROOTS.companions] as const,
    dossierAll: [QUERY_KEY_ROOTS.companionDossier] as const,
    dossier: (companionId: number) => [QUERY_KEY_ROOTS.companionDossier, companionId] as const,
  },

  tripSeries: {
    all: [QUERY_KEY_ROOTS.tripSeries] as const,
    detail: (seriesId: number) => [QUERY_KEY_ROOTS.tripSeries, seriesId] as const,
  },

  savedLinks: {
    all: [QUERY_KEY_ROOTS.savedLinks] as const,
    inbox: () => [QUERY_KEY_ROOTS.savedLinks, 'inbox'] as const,
    inboxCount: () => [QUERY_KEY_ROOTS.savedLinksInboxCount] as const,
  },

  invitations: {
    all: [QUERY_KEY_ROOTS.invitations] as const,
    mine: () => [QUERY_KEY_ROOTS.invitations, 'mine'] as const,
  },

  wrapUp: {
    photoSuggestions: (tripId: number) =>
      [QUERY_KEY_ROOTS.wrapUp, 'photoSuggestions', tripId] as const,
    albumSuggestions: (tripId: number) =>
      [QUERY_KEY_ROOTS.wrapUp, 'albumSuggestions', tripId] as const,
    checklists: () => [QUERY_KEY_ROOTS.wrapUp, 'checklists'] as const,
  },

  pdfImport: {
    detail: (importId: number | null) => [QUERY_KEY_ROOTS.pdfImport, importId] as const,
    pendingCount: () => [QUERY_KEY_ROOTS.pendingCount] as const,
  },

  library: {
    summary: () => [QUERY_KEY_ROOTS.librarySummary] as const,
  },

  tripComparison: {
    picker: () => [QUERY_KEY_ROOTS.tripComparison, 'picker'] as const,
    selected: (selectedIds: number[]) => [QUERY_KEY_ROOTS.tripComparison, selectedIds] as const,
  },

  memories: {
    yearInReview: (year: number | null, includePlanning: boolean) =>
      [QUERY_KEY_ROOTS.memories, 'year-in-review', year, includePlanning] as const,
    yearInReviewMap: () => [QUERY_KEY_ROOTS.memories, 'year-in-review-map'] as const,
  },

  albums: {
    all: [QUERY_KEY_ROOTS.albums] as const,
    globalPage: (params: Record<string, unknown>) =>
      [QUERY_KEY_ROOTS.albums, 'global', params] as const,
    detailAll: [QUERY_KEY_ROOTS.album] as const,
    detail: (albumId: number, params?: Record<string, unknown>) =>
      params
        ? ([QUERY_KEY_ROOTS.album, albumId, params] as const)
        : ([QUERY_KEY_ROOTS.album, albumId] as const),
  },

  placesVisited: {
    locations: () => [QUERY_KEY_ROOTS.locations, 'visited'] as const,
    allTrips: () => [QUERY_KEY_ROOTS.locations, 'all-trips'] as const,
    favorites: () => [QUERY_KEY_ROOTS.locations, 'favorites'] as const,
    transportation: () => [QUERY_KEY_ROOTS.transportation, 'all'] as const,
  },

  settings: {
    all: [QUERY_KEY_ROOTS.settings] as const,
    googleDrive: () => [QUERY_KEY_ROOTS.settings, 'google-drive'] as const,
    googleDriveBackups: () => [QUERY_KEY_ROOTS.settings, 'google-drive', 'backups'] as const,
    googleAccount: () => [QUERY_KEY_ROOTS.settings, 'google-account'] as const,
    calendarFeed: () => [QUERY_KEY_ROOTS.settings, 'calendar-feed'] as const,
    openRouteService: () => [QUERY_KEY_ROOTS.settings, 'openrouteservice'] as const,
    browserExtensions: () => [QUERY_KEY_ROOTS.settings, 'browser-extensions'] as const,
    weather: () => [QUERY_KEY_ROOTS.settings, 'weather'] as const,
    immich: () => [QUERY_KEY_ROOTS.settings, 'immich'] as const,
    smtp: () => [QUERY_KEY_ROOTS.settings, 'smtp'] as const,
    googleMaps: () => [QUERY_KEY_ROOTS.settings, 'google-maps'] as const,
    travelPartner: () => [QUERY_KEY_ROOTS.settings, 'travel-partner'] as const,
    travelPartnerRequests: () => [QUERY_KEY_ROOTS.settings, 'travel-partner', 'requests'] as const,
    linkIngest: () => [QUERY_KEY_ROOTS.settings, 'link-ingest'] as const,
  },
} as const;
