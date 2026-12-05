# Feature Map: Where to Find Things

A lookup from "what the app does" to the code that does it. Names are file stems: backend
`<x>` means `routes/<x>.routes.ts`, `controllers/<x>.controller.ts` and
`services/<x>.service.ts` (not every feature has all three); frontend `<x>` means
`services/<x>.service.ts` plus the listed components/pages. Run `rg` on a stem to find the rest.
Mount points are in `backend/src/index.ts` (search `app.use('/api`).

For layering rules see [BACKEND_ARCHITECTURE.md](BACKEND_ARCHITECTURE.md) and
[FRONTEND_ARCHITECTURE.md](FRONTEND_ARCHITECTURE.md); for table structure see
[DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).

## Trip content

| Feature | Backend | Frontend |
| ------- | ------- | -------- |
| Trips (CRUD, status, duplicate, cover image) | `trip`, `tripCoverImage`, `tripValidator` | `TripsPage`, `TripFormPage`, `TripDetailPage`, `components/trip-detail/`, `TripCard`, `TripHealthCheck` |
| Trip series | `tripSeries` | `TripSeriesPage`, `TripSeriesListPage`, `TripSeriesNav` |
| Places view (the trip by city: places grouped by city with the items at each; every item has one place; a place nothing points at is a "saved place"). Reached from the Chronicle's Days / Places switch (Places surface on a phone); `?tab=places`, `?tab=locations`, `?tab=cities`, `?view=cities` and `#locations` are redirected to `?view=places` (`utils/legacyTabRedirect`). `?action=new` opens the add-place form once | `tripCities` (`GET /api/trips/:tripId/cities`), `cityBackfill`, `services/_shared/cityFromAddress`, `services/_shared/entityLocationLinks` | `components/cities/` (`TripCitiesView`, `PlaceFormModal`, `PlacePhotoStrip`), `useTripCities`, `tripCities.service`, `utils/tripCities` (item rows per place; `CITY_ITEM_TABS` is only read by the unreachable tab branch), `utils/countryDisplay`, `types/tripCities` |
| Places (locations, categories, geocoding). There is no Places list: a place is picked on the item it belongs to (`PlacePicker`) and managed in the Places view (`PlaceFormModal`) | `location`, `placeSearch`, Nominatim via `location.service` | `PlacePicker`, `cities/PlaceFormModal`, `LocationSearchMap`, `usePlaces`, `utils/placeFromGeocode`, `geocoding.service` (`cityFromGeocode`) |
| Activities | `activity` | `ActivityManager`, `components/forms/ActivityForm` |
| Transportation (flights, trains, …) and flight status | `transportation`, `aviationstack`, `airport`, `routing`, `travelTime` | `TransportationManager`, `FlightStatusBadge`, `FlightRouteMap`, `AirportSearchInput` |
| Lodging | `lodging` | `LodgingManager` |
| Route line (a day's itinerary drawn as a journey) and contour backdrops | none (client only). Shared: `packages/shared/src/brand/routeProgress.ts` and `contours.ts`, vendored to `frontend/src/lib/vendored/` by `npm run sync:vendored`. Mobile: `RouteRail`, `ContourBackdrop`, `domain/routeLine` | `components/brand/` (`ContourBackdrop`, `RouteSegment`), used by `timeline/TimelineEventCard`, `trip-dashboard/TodaysItinerary` and `EmptyState` |
| Custom items | `customItem` ([spec](../development/CUSTOM_ITEM_SPEC.md)) | `CustomItemsManager`, `CustomItemTypeManager` |
| Journal (+ AI drafting, per-day AI draft) | `journalEntry`, `journalEntryAi`, `journalDayDraft`, `services/_shared/dayDraft` | `JournalManager`, `MarkdownEditor` |
| Entity links (any entity to any entity) | `entityLink`, `services/_shared/entityLinkCleanup` | `LinkPanel`, `LinkedEntitiesDisplay`, `EntityPickerModal` |
| Timeline / agenda (the Timeline tab is retired in the Chronicle: its home time, print with maps and weather refresh live there now; `PrintMiniMap` moved to `components/chronicle/`) | (client-side, from trip data) | `Timeline`, `components/timeline/`, `components/agenda/` (`AgendaList`, `AgendaMap`), `useTripAgendaData`, `utils/dayAgenda` (`buildDayAgenda` is a thin layer over `buildDayChronicle`, so the dashboard Today list and the Overview's day-by-day card show what the Chronicle shows). The Day plan and Day by day tabs are retired; every old `?tab=` link, those two included, is redirected to its Chronicle equivalent by `utils/legacyTabRedirect` |
| Trip Chronicle (the only trip layout: one day stream with Plan / Go / Relive phases, lens filter, map/Inspector/budget/essentials side panel, a browse switch (Days, Places, Photos, Budget, Essentials) whose views replace the stream and side panel, Add to Day composer, bulk move and delete, day photo strip, mobile inline Inspector) | none (client-side, from trip data and the existing entity services) | `components/chronicle/` (`TripChronicleView`, `ChronicleInspector` (the Details panel) with `inspectorForm` (form state, which inputs a block offers) and `InspectorExtraFields`, `ChroniclePhasePanel` (Triage tray in Plan, a collapsible "No day yet (n)" list in Go and Relive, with a one-tap schedule on the day on screen, a day picker for any other day and "Add item with no day"; Pocket reference, Trip memories, upcoming deadlines; also the phone "phase" surface), `ChronicleLensFilter`, `DayPhotoStrip`, `TripItemComposerModal`, `views/ChroniclePhotosView` (the Photos tab's workspace via `useTripPhotosWorkspace`), `views/ChronicleBudgetView` (`BudgetManager`), `views/ChronicleEssentialsView` (checklists, deadlines, links, companions, emergency card and local norms, with a `?section=` jump list)), `utils/dayChronicle` (builds a day's blocks, custom items included; `buildUnscheduledChronicle` for activities, transport and custom items with no start, meals and expenses with no date, and trip-level journal entries (stays always have a day); `unscheduledTitle`), `utils/chronicleSchedule` (`planScheduleOnDay`: all-day for activities and custom items, start of day for transport, the date itself for meals, journal entries and expenses), `utils/chronicleDeadlines` (`upcomingDeadlines`, `deadlineLabel`), `utils/chronicleBulkMove` (whole-day shift planning, custom items included), `utils/chronicleSpend` (per-currency totals), `ChroniclePlaceChip` (a block's "name · city" chip), `ChronicleTripStream` + `ChronicleViewModeToggle` (Day / Whole trip: every day under sticky headers), `ChroniclePrintMenu` + `ChroniclePrintable` (`ChroniclePrintHost` mounts the paper version under `.print-itinerary-wrapper` only while printing; "with maps" adds a per-day `PrintMiniMap` and the host waits for the map images before `window.print()`), `ChronicleAttentionCard` (health-check issues in the Plan panel, dismiss via `tripService.dismissValidationIssue`) and `ChronicleOverlapChip`, `ChronicleWeatherChip` (a day's high/low chip in the day headers), `hooks/useTripWeather` (trip weather, persisted for offline), `utils/chronicleWeather` (`buildWeatherByDay`, `weatherForChronicleDays`, `weatherSummary`, `nextUpcomingFlight`), `FlightStatusBadge` on flight blocks, the Inspector flight panel and the Go Pocket reference (today's weather with `WeatherRefreshButton`, next flight, Refresh flights), `utils/chronicleOverlaps` (`findOverlappingBlocks`), `utils/chronicleAttention` (`attentionTarget` returns a block, day, lens, view, Settings travel-documents or no target; `categoryTarget`, `splitIssueId`, `activeIssues`), `hooks/useTripPhase`, the Overview's keepers as compact Chronicle blocks in `ChronicleTripSummary` (Plan: `TripCountdown`, `UpcomingBookingsList`, whose rows open the item via `handleOpenBooking`; Go: `LocalClock`) with their logic in `utils/tripCountdown`, `utils/localTime` and `utils/nextBookings`, "Show home time" (`useShowHomeTime`, `utils/chronicleHomeTime`; `homeTimezone` on `ChronicleBlockRow` and `ChronicleTripStream`), the `custom` lens (`filterChronicleBlocks`), and the Essentials Quick access entries that open the whole trip through a lens |
| Command palette quick actions (new trip, layout switch, inbox, checklists, stats; arrow keys and Enter). On a Chronicle trip page also "Add to today", and "Add to day N" / "Go to day N" when you type a day number: the palette posts a command to `store/tripCommandStore` and `TripChronicleView` handles it with `hooks/useTripCommands` | none | `GlobalSearch` (⌘K), `globalSearchModel` (grouping, trip actions), `store/tripCommandStore`, `hooks/useTripCommands` |
| Today view / Today mode (live next-up card, local + home clocks) | trip data (client-side) | `components/today/`, `trip-dashboard/TodayModeCard`, `utils/todayNextUp`, `useActiveTrip` |
| Multi-city route planner (ordered stops, route map, optimiser, road distances per leg via `routing`) | `tripStop`, `routing` | `components/route-planner/` (`RoutePlanner`, `RoutePlannerMap`) |
| Compare 2-8 trips (table, map, timeline, cost) | `tripComparison` | `TripComparisonPage`, `components/trip-comparison/` |
| CSV import of places, activities, lodging and transportation | `bulkImport`, `services/_shared/bulkImportRows`, `bulkImportEvaluators` | `BulkImportModal`, `BulkImportPreviewTable` |
| No day yet (items with no day: the Chronicle shows them in the Triage tray in every phase and creates them from the composer's "No day yet" choice; the old tab still exists until it is removed) and the trips Kanban | `activity` etc. | `UnscheduledItems`, `trip-detail/useUnscheduledBlocks` (the tab and its count), `ScheduleOnDay`, `chronicle/ChroniclePhasePanel`, `chronicle/TripItemComposerModal` (`initialNoDay`), `lib/applySchedulePlan`, `TripsKanbanView`, `KanbanCard` |
| Tags, companions | `tag`, `companion` | `TagsModal`, `settings/TagsAndCategoriesSection`, `CompanionManager`, `CompanionsPage` |

## Money, documents and logistics

| Feature | Backend | Frontend |
| ------- | ------- | -------- |
| Expenses, budget, multi-currency (a booking's cost is its expense row: read/write it through `services/_shared/bookingCost` — `costExpenseInclude` + `hydrateBookingCost` on reads, `buildBookingCostCreate` on create, `syncBookingCost` on update, `withLinkedEntity` for the expense list) | `expense`, `exchangeRate`, `receipt`, `services/_shared/bookingCost`, `services/_shared/expenseRescale` | `BudgetManager`, `CostCurrencyFields`, `CurrencySelect`, `utils/formatCurrency`, `constants/currencies` |
| Expense splitting and settle-up | `expenseSplit`, `tripSettlement` (recorded payments), `services/_shared/tripParticipants` (owner + companions, labels), `services/_shared/settleUp`, `expenseSplitFields`, `services/_shared/ownerCompanion` (the trip owner = their `isMyself` companion: `findOwnerCompanionId`, `ensureOwnerCompanionId`) | `ExpenseSplitFields`, `SettleUpPanel`, `SettlementFormModal` |
| Receipt scan (LLM) and receipt images | `receiptScan`, `expenseReceipt`, `llm` (`chatWithImage`) | `ReceiptScanButton`, `ReceiptViewer` |
| Loyalty programs / membership numbers | `loyaltyProgram` | `LoyaltyProgramManager`, `LoyaltyProgramField` |
| Booking deadlines | `bookingDeadline` | `DeadlinesManager`, `widgets/DeadlinesWidget` |
| Travel documents / visas | `travelDocument`, `visaRequirement`, `services/_shared/countryCodes` | `TravelDocumentManager`, `home/DocumentAlertsCard` |
| Emergency info / local norms | `emergencyInfo` | `EmergencyCard`, `components/emergency/`, `LocalNormsCard` |
| Checklists and packing | `checklist`, `packingSuggestion`, `data/checklist-defaults` | `ChecklistsPage`, `ChecklistDetailPage` |
| Weather | `weather` | `trip-dashboard/WeatherForecastWidget`, `chronicle/ChronicleWeatherChip`, `WeatherSettings` |
| Language phrases | `languagePhrase`, `tripLanguage`, `data/language-phrases*` | `TripLanguageSelector` |
| Food log / nearby food (an entry has an optional calendar `date`; `?edit=<id>` on the Food log tab opens that entry) | `foodLog`, `nearbyFood` | `FoodLogPage`, `FoodLogManager`, `DietaryTagSelector` |
| Saved links inbox (+ email ingest) | `savedLink`, `linkMetadata`, `emailIngest`, `emailLinkExtractor` | `SavedLinksInboxPage`, `SavedLinksManager`, `LinkIngestSettings` |

## Photos

| Feature | Backend | Frontend |
| ------- | ------- | -------- |
| Photos, albums, EXIF, thumbnails | `photo`, `photoAlbum`, `albumSuggestion` (uses `sharp`, `exifr`) | `PhotoGallery`, `PhotoUpload`, `PhotoLightbox`, `AlbumsPage`, `GlobalAlbumsPage`, `PhotosMapView` |
| Auto-link photos to activities by capture time (review, then apply) | `photoAutoLink`, `services/_shared/photoActivityMatch`; all-trips backfill with no review: `src/scripts/backfillPhotoActivityLinks.ts` (run as `node dist/scripts/backfillPhotoActivityLinks.js [--dry-run]`) | `PhotoActivityAutoLinkModal` (opened from `trip-detail/TripPhotosTab`) |
| Photo favorites and trip highlights | `photo` (`isFavorite`, `favoritesOnly`) | `FavoriteStarButton`, `trip-detail/TripHighlights`, `useTripEditAccess` |
| Immich integration (filters, smart search, bulk link, album sync, export) | `immich`, `immichSync` | `ImmichBrowser`, `ImmichBulkImportDialog`, `ImmichAlbumPanel`, `ImmichSettings`, `useImmichThumbnail` |

## Sharing, people and accounts

| Feature | Backend | Frontend |
| ------- | ------- | -------- |
| Auth (password, refresh, CSRF) | `auth`, `auth/`, `middleware/auth`, `security/csrf`, `tokenBlacklist` | `authStore`, `lib/tokenManager`, `lib/axios`, `LoginPage` |
| SSO / OIDC | `oidc.service`, `oidc.controller` (routes are in `auth.routes`), `http/mobileSignInPages` | `LoginPage` |
| Users, settings, invitations (incl. units setting; a user's integration secrets and display preferences live in `user_integrations` / `user_preferences`, read and written only through `services/_shared/userSettings`) | `user`, `userInvitation`, `services/_shared/userSettings` | `SettingsPage`, `components/settings/`, `InviteUserModal`, `AcceptInvitePage` |
| Collaboration (trip collaborators, permissions) | `collaboration`, `services/_shared/tripAccess`, `tripPermissions`, `travelPartnerRequest` | `CollaboratorsManager`, `TravelPartnerSettings` |
| Public share links | `share`, `validation/share` | `ShareTripModal`, `PublicTripPage` |
| Calendar feed (iCal subscription) | `calendarFeed`, `calendar.routes` | `CalendarFeedSettings`, `TripCalendarPage` |
| Backup / restore (signed, scheduled) | `backup`, `backupIntegrity`, `scheduledBackup`, `restore` | `components/settings/BackupRestoreSection` |

## AI and automation

| Feature | Backend | Frontend |
| ------- | ------- | -------- |
| LLM client + prompt safety | `llm`, `security/promptSafety` | `LlmSettings` |
| PDF import (itinerary/booking PDFs) | `pdfImport`, `pdfParser` | `PdfImportButton`, `PdfUploadModal`, `PdfReviewModal`, `PendingImportsPanel`, `ImportsInProgressPanel` (Inbox list of PDFs being read), `PdfImportWatcher`, `useCancelPdfImport`, `usePdfImportPolling` |
| AI suggestions (links, packing, albums) | `aiSuggestion`, `packingSuggestion` | `AlbumSuggestions` |
| Push notifications | `pushNotification`, `push.routes`, `config/cron` | `PushNotificationSettings`, `push.service`, `sw.ts` |
| On This Day / Year in Review | `memories` | `widgets/OnThisDayWidget`, `YearInReviewPage` |
| Global search (trips, places, journal, photo captions, series, plus every trip item: activities, transport, stays, custom items, meals, expenses; results are grouped by type and every `url` opens the item, photos via `?photo=` which `PhotoGallery` `openPhotoId` opens in the lightbox) | `search` | `GlobalSearch`, `globalSearchModel`, `OfflineSearchResults` |
| Recently viewed trips (localStorage, no backend) | none | `widgets/RecentlyViewedWidget` |

## Dashboards and stats

`DashboardPage`, `TravelStatsPage`, `YearInReviewPage`, `PlacesVisitedPage`, `components/home/`,
`components/today/`, `components/widgets/`, `TripStats`, `TransportationStats`, `PlacesVisitedMap`,
`JetLagCalculator`, `utils/jetlag`.

## Offline / PWA (web)

`sw.ts` (service worker), `lib/offlineDb`, `lib/queryPersister`, `services/offline*.service`,
`syncManager`, `mapTileCache.service`, `storageManager.service`, `components/pwa/`,
`hooks/useOfflineReady`, `useNetworkStatus`, `useSyncConflicts`. Plan: [PWA_IMPLEMENTATION_PLAN.md](../plans/PWA_IMPLEMENTATION_PLAN.md).

## Native companion app

See [MOBILE_AND_SHARED.md](MOBILE_AND_SHARED.md): `mobile/`, `packages/shared/`,
`mobilePairing`, `mobileSync`, `track`, `mobile.routes`.

Trip tint: `TripDto.coverColor` arrives with the trip list, shared trips and `mobile-sync`; `useTripTint` (`mobile/src/lib/tripTint.ts`) feeds `<Card tone="hero" tint={...}>`.

## Shared building blocks (reuse before writing new)

### Backend

| Need | Use | Where |
| ---- | --- | ----- |
| CRUD controller | `createCrudController` | `prisma/crudHelpers.ts` |
| Async error wrapping, ID parsing | `asyncHandler`, `parseId` | `http/` |
| Trip permission check | `tripAccess`, `tripPermissions` | `services/_shared/` |
| Partial-update data from nullable/optional Zod input | `buildConditionalUpdateData` | `services/_shared/prismaUpdateData.ts` |
| Decimal ⇄ number | `decimalConversion` | `services/_shared/` |
| City of a place: from the address text, from a Nominatim `address` object, and keeping it fresh on update | `deriveCityFromAddress`, `cityFromNominatimAddress`, `deriveLocationCity`, `resolveLocationCityUpdate`, `normalizeCity` (source in `packages/shared/src/constants/cityFromAddress.ts`, vendored) | `services/_shared/cityFromAddress.ts` |
| Mobile: group a trip's places by city offline, label a place "name · city" | `groupTripByCity`, `placeLabel`, `cityGroupKey` in `packages/shared/src/cities/tripCities.ts` | `mobile/src/domain/cities.ts`, `components/CitiesList.tsx` |
| Mobile: choose or add the place of an item (works offline) | `buildNewPlace`, `searchPlaces`, `placeLabelFor` in `mobile/src/domain/places.ts`; `attachPlace`, `OWN_PLACE_KINDS` in `domain/mutations.ts` | `mobile/src/components/PlacePicker.tsx` |
| An item's place as a synthetic link for older clients (activity, lodging, photo, journal entry) | `findSyntheticLocationLinks`, `syntheticLocationLinkId`, `decodeSyntheticLocationLinkId` | `services/_shared/entityLocationLinks.ts` |
| Country code (ISO alpha-2) of a location / passport / visa name; keeping it fresh on update | `deriveLocationCountryCode`, `deriveCountryCodeFromName`, `resolveLocationCountryCodeUpdate` (shared table: `resolveCountryCodeFromName`, `resolveLocationCountryCode`, `normalizeCountryCode` in `packages/shared/.../countryFacts.ts`, vendored to the backend, copied to `frontend/src/constants/countryFacts.ts`) | `services/_shared/countryCodes.ts` |
| Delete a row's entity links | `cleanupEntityLinks` (the database triggers do it too) | `services/_shared/entityLinkCleanup.ts` |
| Which activity a photo was taken at, from timestamps alone | `matchPhotosToActivities`, `PHOTO_MATCH_RULES` | `services/_shared/photoActivityMatch.ts` |
| Where an activity/lodging is (`locationId` FK) and how old clients see it as a link | `findSyntheticLocationLinks`, `syntheticLocationLinkId`, `claimEntityLocation` | `services/_shared/entityLocationLinks.ts`, `services/entityLink.service.ts` |
| An activity's/lodging's place ids, own FK first then loose links | `buildEntityLocationIdsMap` | `utils/entityLocations.ts` (frontend) |
| A user's integration settings (Immich/weather/LLM/SMTP keys, ciphertext) or preferences (categories, currency, units, partner permission): read, update, create the missing row; give a new user both rows | `getUserIntegrations`, `getUserPreferences`, `findUser*` (null for a missing user), `updateUserIntegrations`, `updateUserPreferences`, `defaultUserSettingsCreate` (nested create in `user.create`), `findUserIdBySender` | `services/_shared/userSettings.ts` |
| Timezone fallback chain | `resolveTimezone`, `getUserTimezone` | `services/_shared/timezoneResolution.ts` |
| Trip list ordering (open trips before Completed) | `tripListOrder` | `services/_shared/` |
| A trip's cover colour: sample a cover (upload, library photo, Immich), keep `Trip.coverColor` in step with the cover; one-off fill for old trips: `src/scripts/backfillTripCoverColor.ts` (production: `node dist/scripts/backfillTripCoverColor.js`) | `dominantColor`, `computeCoverColor`, `refreshCoverColor` | `services/tripCoverColor.service.ts` |
| Resolve a stored `/uploads/...` path safely inside the uploads root | `resolveUploadPath` | `services/_shared/uploadPaths.ts` |
| Turn a trip's `coverColor` into hero/soft/ring colours (clamped, contrast-safe; null for greys). Source `packages/shared/src/utils/tripTint.ts`, vendored to `backend/.../vendored/` and `frontend/src/lib/vendored/` by `npm run sync:vendored` | `tripTint(hex, scheme)` | `packages/shared` |
| Reusable Prisma `include`s, model delegates | `prismaIncludes`, `modelDelegates` | `prisma/` |
| Zod helpers (`nullableOptional`, ids, coords, currency, URLs) | `zodHelpers` | `validation/zodHelpers.ts` |
| Outbound URL safety (SSRF) | `urlValidation` | `security/` |
| Request-time SSRF guard for user-configured URLs (DNS rebinding) | `integrationRequestOptions` | `security/integrationRequestGuard.ts` |
| Untrusted text going into an LLM prompt | `promptSafety` | `security/` |
| Field encryption (stored API keys) | `encryption` | `security/` |
| Rate limiters | `rateLimit` | `middleware/` |
| Errors | `AppError` | `errors/errors.ts` |
| Scheduled jobs | `cron` | `config/cron.ts` |

### Frontend

| Need | Use | Where |
| ---- | --- | ----- |
| An icon (any entity type, transport mode, weather, status) | `Icon` (`name` is a semantic `IconName`; Material Symbols outlined; registry in `iconRegistry.ts`; `iconSvgString` for Leaflet) | `components/ui/Icon.tsx` |
| Manager component CRUD state | `useManagerCRUD`, `useManagerFormWrapper`, `useFormReset` | `hooks/` |
| Stop double-submit | `useSubmitLock` | `hooks/` |
| "Save & Add Another" | `useSaveAndAddAnother` | `hooks/` |
| Create a Place with a matching activity/lodging (or reverse) | `useLinkedCreate` | `hooks/` |
| Choose the one place an item is at (search the trip's places by name or city, or add one from the geocoder with its city). Use it in every form that sets an item's place, never a plain `<select>` | `PlacePicker` | `components/` |
| A trip's places, and refreshing everything that shows them (the picker's list and the Places view) after a place or an item's place changes | `usePlaces`, `useInvalidatePlaces`, `useAddPlaceToCache`, `placesQueryKey`, `tripCitiesQueryKey` | `hooks/usePlaces.ts` |
| City of a geocoder result (city, town, village, municipality, hamlet) and a place's "name · city" label | `cityFromGeocode`, `locationInputFromGeocode`, `placeLabel` | `services/geocoding.service.ts`, `utils/placeFromGeocode.ts` |
| Unsaved-changes guard / drafts | `useUnsavedChangesWarning`, `useAutoSaveDraft`, `useDraftRestore` | `hooks/` |
| Per-field server validation errors | `useFieldErrors` | `hooks/` |
| Time zone display | `useTimezoneResolver`, `utils/timezone` | see CLAUDE.md |
| Date-only values | `formatDateOnly`, `dayKeyInTimezone` | `utils/timezone.ts` |
| Currency input / formatting | `CurrencySelect`, `formatCurrency` | `components/`, `utils/` |
| Distance/temperature display in the user's units | `useUnits`, `utils/units` | `hooks/`, `utils/` |
| Modals and form footers | `Modal`, `FormModal`, `shared/FormModalFooter`, `ConfirmDialog`, `useConfirmDialog` | `components/` |
| Bulk select / actions | `useBulkSelection`, `useBulkOperations`, `BulkActionBar` | `hooks/`, `components/` |
| Toasts | `react-hot-toast`, `components/AppToaster` (the app's Toaster: tap to dismiss, no touch pause) | `components/AppToaster.tsx` |
| Error message extraction | `lib/errors` | `lib/` |
| Map tiles / config | `useMapTiles`, `utils/mapConfig`, `AppTileLayer` | `hooks/`, `utils/`, `components/` |
| Stop a map trapping page scroll on touch screens | `map/MapTouchGuard` (child of `MapContainer`) | `components/` |
| Fit a map to its pins | `utils/placesBounds` | `utils/` |
| List the calendar days of a trip (date-only, device-zone safe) | `timeline/tripDays` | `components/` |
| Clamped text with "Show more" | `shared/ExpandableText` | `components/` |
| Trip row actions menu (edit, archive, delete) | `TripActionsMenu` | `components/` |
| Per-trip tint for hero surfaces and photo overlays (used by `TripHeroHeader`, `TripCompactHeader`, `TripCard`) | `useTripTint`, `tintOverlay`, `withAlpha` | `hooks/useTripTint.ts` |
| Safe post-login redirect / auth-page checks | `lib/authRedirect` | `lib/` |
| Safe external link URLs (blocks unsafe schemes like `javascript:` / `data:`) | `safeHref` | `utils/safeUrl.ts` |
| Photo viewer touch gestures (swipe, pinch, double-tap) | `utils/lightboxGestures` | `utils/` |
| Chronicle overlap warnings: blocks on one day whose times overlap, with the titles they clash with | `findOverlappingBlocks` | `utils/chronicleOverlaps.ts` |
| Chronicle attention list: where a trip health-check issue links to (block, day or tab), splitting an issue id for the dismiss API | `attentionTarget`, `splitIssueId`, `activeIssues` | `utils/chronicleAttention.ts` |
| Chronicle bulk move: day difference between two `YYYY-MM-DD` days, shift a date-only value (meals, which have an optional day) | `dayDelta`, `shiftDateOnly` | `utils/chronicleBulkMove.ts` |
| Pre-fill a new transport leg or stay from the one before it (from-place, zone, departure after the layover; check-in at the last check-out, check-out the next day at 11:00). The Transport and Stays tabs and the Chronicle composer share it; `onOrBeforeDay` limits it to what comes before the day being added to | `chainedTransportDefaults`, `chainedStayDefaults`, `dayOfLocal` (built on `chainedLegTimes`) | `utils/itemChaining.ts`, `utils/transportChaining.ts` |
| Authenticated Immich thumbnails for a list of photos (a plain `<img src>` gets a 401) | `useImmichThumbnailCache`, `useImmichThumbnail` | `hooks/useImmichThumbnail.ts` |
| Entity type metadata (labels, icons, colors), and the stay and transport type label maps (`LODGING_TYPE_LABELS`, `TRANSPORTATION_TYPE_LABELS`) the full forms, the Details panel and the composer all read | `lib/entityConfig` | `lib/` |
| Build any link into a trip (item, day, view, lens, place). Components and pure code call the builders `buildTripItemUrl`, `buildTripDayUrl`, `buildTripViewUrl`, `buildTripLensUrl`, `buildTripPlaceUrl`, or use the `tripLinks` object (`itemUrl`, `dayUrl`, `viewUrl`, `lensUrl`, `placeUrl`). Never hand-write `/trips/:id?...` | `tripLinks`, `TripItemType` | `utils/tripLinks.ts` |
| Trip-based day numbers: "Day 4", "Before the trip", "After the trip", and the Add button's "Add to Day 4" | `createTripDayResolver`, `getTripDayInfo`, `tripDayLabel`, `tripDayCountLabel`, `tripDayShortLabel`, `tripDayAddLabel` | `utils/tripDayNumber.ts` |
| Chronicle URL state (`day`, `item`, `view` = `places\|photos\|budget\|essentials`, `place`, `section` (Essentials only), `lens` (the whole-trip filter), `phase`; `?photo=`, `?album=` and `?action=upload` are the Photos view's own one-shot links, `?action=new` the Places view's): parse, write, find an item's block or day | `parseChronicleUrlState`, `applyChronicleUrlState`, `removeChronicleParams`, `resolveItemBlockKey`, `findItemDay`, `blockKeyToItem`, `CHRONICLE_VIEWS`, `ESSENTIALS_SECTIONS`, `CHRONICLE_LENS_PARAMS` | `utils/chronicleUrlState.ts` |
| Redirect an old `?tab=` / `?edit=` / `?highlight=` link (and the `#locations` hash) to the Chronicle's params; `TripDetailPage` applies it before it renders | `legacyTabRedirect` | `utils/legacyTabRedirect.ts` |
| A trip's photo state shared by the Chronicle's Photos view and the Photos tab: selected album, three paged lists (trip, "No album yet", one album), sort, Immich asset ids already in the trip, the `?photo=` deep link | `useTripPhotosWorkspace` | `hooks/useTripPhotosWorkspace.ts` |
| The trip cover photo's URL (blob URL bookkeeping for Immich and local covers), for the hero header and the Chronicle's compact header | `useTripCoverPhotoUrl` | `hooks/useTripCoverPhotoUrl.ts` |
| Which block of a day is "next up" (same rule as the route line) | `findChronicleNextUp` | `utils/chronicleNextUp.ts` |
| Map pins for items: coordinates, and the lookup that gives an activity, leg or stay a pin (its own place first, then loose links) | `toPoint`, `createLinkedPointResolver`, `AgendaPoint` | `utils/agendaPoints.ts` |
| Save a `planScheduleOnDay` plan (put an item with no day on a day) with the service for its type | `applySchedulePlan` | `lib/applySchedulePlan.ts` |
| Refresh everything that shows a trip's items after adding, editing, moving or deleting one. Call it after any mutation made outside the Chronicle's own queries | `invalidateTripItems` | `lib/invalidateTripItems.ts` |
| True from the `lg` breakpoint up (desktop side panel vs inline panel on a phone); reads as desktop where `matchMedia` is missing | `useIsDesktop` | `components/chronicle/useIsDesktop.ts` |
| A switch between a few views or modes (toggle) or panels (tabs). The only way to build one | `SegmentedControl`, `segmentedTabId`, `segmentedPanelId` | `components/ui/SegmentedControl.tsx`, `components/ui/segmentedIds.ts` |
| Ask before leaving a page with unsaved edits (links, `navigate()`, back and forward). The Chronicle wrapper ignores its own URL params | `useNavigationBlock` (`ownedSearchParams`), `installNavigationBlockListener`, `useChronicleLeaveGuard` | `hooks/useNavigationBlock.ts`, `components/chronicle/useChronicleLeaveGuard.ts`, `main.tsx` |
| Register a keyboard shortcut so it also shows in the `?` help. One shared registry and one listener; bare keys never fire in a field, with a modifier, or behind a dialog | `useRegisterShortcuts`, `useKeyboardShortcuts` | `hooks/useKeyboardShortcuts.ts`, `components/KeyboardShortcutsHelp.tsx` |
| Stop a Leaflet map from throwing when it unmounts mid-zoom. Render it inside any `MapContainer` that fits bounds on mount | `MapUnmountGuard` | `components/map/MapUnmountGuard.tsx` |
| Star rating input (radio-group semantics, arrow keys) and a read-only star display | `StarRating`, `StarRatingDisplay` | `components/chronicle/StarRating.tsx` |
| Validation text under a field and the matching `aria-invalid` / `aria-describedby` / border props for the input | `FieldError`, `fieldErrorProps` | `components/chronicle/FieldError.tsx`, `fieldErrorProps.ts` |
| Option lists and labels shared by the Details panel and the composer (transport and stay types, expense categories, `itemNoun` for "Delete stay?", `friendlyZoneLabel`) | `chronicleOptions` | `components/chronicle/chronicleOptions.ts` |
| What each kind of Chronicle item is called and how it looks (label, icon, badge colours), the row subtitle, and the split into timed items and "Also today" | `CHRONICLE_TYPES`, `chronicleTypeLabel`, `chronicleSubtitle`, `splitAlsoToday` | `components/chronicle/chronicleTypes.ts` |
| One block of a day as a row, and a day's list of rows with the "Also today" group | `ChronicleBlockRow`, `ChronicleBlockList` | `components/chronicle/ChronicleBlockRow.tsx` |
| The trip's days as a list (outline beside the stream on desktop, day picker on a phone) | `ChronicleDayList` | `components/chronicle/ChronicleDayList.tsx` |
| A block's time on the viewer's home clock, and whether a trip has any time away from home (the "Show home time" toggle) | `homeTimeFor`, `tripHasTimesAwayFromHome`, `useShowHomeTime` | `utils/chronicleHomeTime.ts`, `components/chronicle/useShowHomeTime.ts` |
| Refresh a trip's weather (the call the Timeline's button made) and update the cached forecast | `WeatherRefreshButton` | `components/chronicle/WeatherRefreshButton.tsx` |
| A static map image for print (one pin or many) and a route map | `PrintMiniMap`, `PrintRouteMap` | `components/chronicle/PrintMiniMap.tsx` (used by the Chronicle's print and `timeline/PrintableItinerary`) |
| Trip countdown maths (time remaining, "about 2 months", a date-only start as an instant on the home clock) | `calculateTimeRemaining`, `formatApproximateDuration`, `tripDateToInstant` | `utils/tripCountdown.ts` |
| Clock helpers for two zones (time, short zone name, hours apart, "different day" weekday) | `formatClockTime`, `zoneAbbreviation`, `hoursBetweenZones`, `formatHourDifference`, `dayIndicatorFromHome` | `utils/localTime.ts` |
| Put an item that has no day on one of the trip's days (same rules as the Triage tray) | `ScheduleOnDay` | `components/ScheduleOnDay.tsx` |
| Items with no day yet, as blocks, with the queries the trip page already shares | `useUnscheduledBlocks` | `components/trip-detail/useUnscheduledBlocks.ts` |
| The compact trip header for the Chronicle (title, status, dates, a "Trip details" disclosure, a "More trip actions" menu); `TripHeroHeader` (cover photo as background) is only used by the unreachable tab branch | `TripCompactHeader` | `components/trip-detail/TripCompactHeader.tsx` |
| The day key a timeline item belongs under, in the resolved zone (matches the Chronicle; date-only journal entries and stay nights keep their calendar day) | `timelineItemDayKey` | `components/timeline/utils.ts` |
| Maps-app deep links | `lib/mapsDeepLinks`, `useMapsPreferences` | `lib/`, `hooks/` |
| Loading / empty states | `LoadingSpinner`, `Skeleton`, `SkeletonLoader`, `EmptyState` | `components/` |
| Pagination | `usePagedPagination`, `Pagination` | `hooks/`, `components/` |
| Fetch every page of a paginated list (service methods that need the whole set) | `fetchAllPages` | `frontend/src/lib/fetchAllPages.ts` |
