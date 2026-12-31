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
| Trips (CRUD, status, duplicate, cover image) | `trip`, `tripCoverImage`, `tripValidator` | `TripsPage`, `TripFormPage`, `TripDetailPage`, `components/trip-detail/`, `TripCard`, `chronicle/ChronicleAttentionCard` (the trip health check) |
| Trip series | `tripSeries` | `TripSeriesPage`, `TripSeriesListPage`, `TripSeriesNav` |
| Places view (the trip by city: places grouped by city with the items at each; every item has one place; a place nothing points at is a "saved place"). Reached from the Chronicle's Days / Places switch (Places surface on a phone); `?tab=places`, `?tab=locations`, `?tab=cities`, `?view=cities` and `#locations` are redirected to `?view=places` (`utils/legacyTabRedirect`). `?action=new` opens the add-place form once | `tripCities` (`GET /api/trips/:tripId/cities`), `cityBackfill`, `services/_shared/cityFromAddress`, `services/_shared/entityLocationLinks` | `components/cities/` (`TripCitiesView`, `PlaceFormModal`, `PlacePhotoStrip`), `useTripCities`, `tripCities.service`, `utils/tripCities` (item rows per place), `utils/countryDisplay`, `types/tripCities` |
| Places (locations, categories, geocoding). There is no Places list: a place is picked on the item it belongs to (`PlacePicker`) and managed in the Places view (`PlaceFormModal`) | `location`, `placeSearch`, Nominatim via `location.service` | `PlacePicker`, `cities/PlaceFormModal`, `LocationSearchMap`, `usePlaces`, `utils/placeFromGeocode`, `geocoding.service` (`cityFromGeocode`) |
| Activities | `activity` | `chronicle/ChronicleInspector` (the Details panel), `chronicle/TripItemComposerModal` (Add to Day) |
| Transportation (flights, trains, …) and flight status | `transportation`, `aviationstack`, `airport`, `routing`, `travelTime` | `chronicle/ChronicleInspector`, `chronicle/TripItemComposerModal`, `FlightStatusBadge`, `AirportSearchInput`, `utils/transportChaining` |
| Lodging | `lodging` | `chronicle/ChronicleInspector`, `chronicle/TripItemComposerModal`, `utils/itemChaining` |
| Route line (a day's itinerary drawn as a journey) and contour backdrops | none (client only). Shared: `packages/shared/src/brand/routeProgress.ts` and `contours.ts`, vendored to `frontend/src/lib/vendored/` by `npm run sync:vendored`. Mobile: `RouteRail`, `ContourBackdrop`, `domain/routeLine` | `components/brand/ContourBackdrop` (used by `EmptyState`), `utils/chronicleNextUp` (reads the vendored `routeProgress`) |
| Custom items | `customItem` ([spec](../development/CUSTOM_ITEM_SPEC.md)) | `chronicle/ChronicleInspector`, `chronicle/TripItemComposerModal`, `CustomItemTypeManager` |
| Journal (+ AI drafting, per-day AI draft) | `journalEntry`, `journalEntryAi`, `journalDayDraft`, `services/_shared/dayDraft` | `chronicle/ChronicleInspector`, `chronicle/TripItemComposerModal`, `MarkdownEditor`; the whole trip through the Journal lens |
| Entity links (any entity to any entity) | `entityLink`, `services/_shared/entityLinkCleanup` | `LinkPanel`, `LinkedEntitiesDisplay`, `EntityPickerModal` |
| Agenda (a day as numbered rows with a map; the Timeline tab is gone: its home time, print with maps and weather refresh live in the Chronicle, and `PrintMiniMap` is in `components/chronicle/`) | (client-side, from trip data) | `components/agenda/` (`AgendaList`, `AgendaMap`), `useTripAgendaData`, `utils/dayAgenda` (`buildDayAgenda` is a thin layer over `buildDayChronicle`, so the Home page's Today list shows what the Chronicle shows), `utils/dayKeys` (`dayKeyForDateOnly`). Every old `?tab=` link is redirected to its place in the trip page by `utils/legacyTabRedirect` |
| Trip Chronicle (the trip page: one day stream with Plan / Go / Relive phases, lens filter, a side panel with the tabs Map, Details, Spend and Checklists, and a view switch in the toolbar (Days, Places, Photos, Budget, Essentials; the Photos label carries the photo count). Places replaces the stream and side panel and keeps the day list; Photos, Budget and Essentials use the full width and have no day list or Add to Day. Add to Day composer, bulk move and delete, day photo strip, mobile inline Inspector) | none (client-side, from trip data and the existing entity services) | `components/chronicle/` (`TripChronicleView`, `ChronicleInspector` (the Details panel) with `inspectorForm` (form state, which inputs a block offers) and `InspectorExtraFields`, `ChroniclePhasePanel` (Triage tray in Plan, a collapsible "No day yet (n)" list in Go and Relive, with a one-tap schedule on the day on screen, a day picker for any other day and "Add item with no day"; Pocket reference, Trip memories, upcoming deadlines; also the phone "phase" surface), `ChronicleLensFilter`, `DayPhotoStrip`, `TripItemComposerModal`, `components/chronicle/views/ChroniclePhotosView` (the photo workspace via `useTripPhotosWorkspace` and `trip-detail/TripPhotosTab`), `components/chronicle/views/ChronicleBudgetView` (`BudgetManager`), `components/chronicle/views/ChronicleEssentialsView` (checklists, deadlines, links, companions, emergency card and local norms, one tab each, named by `?section=`)), `ChroniclePhaseMenu` (overrides the automatic phase), `utils/dayChronicle` (builds a day's blocks, custom items included; `buildUnscheduledChronicle` for activities, transport and custom items with no start, meals and expenses with no date, and trip-level journal entries (stays always have a day); `unscheduledTitle`), `utils/chronicleSchedule` (`planScheduleOnDay`: all-day for activities and custom items, start of day for transport, the date itself for meals, journal entries and expenses; `canUnschedule` and `planUnschedule` take an activity, custom item or travel leg off its day and return the patch plus its undo, for `applyBulkMovePatches`), `utils/chronicleDeadlines` (`upcomingDeadlines`, `deadlineLabel`), `utils/chronicleBulkMove` (whole-day shift planning, custom items included), `utils/chronicleSpend` (per-currency totals), `ChroniclePlaceChip` (a block's "name · city" chip), `ChronicleTripStream` + `ChronicleViewModeToggle` (Day / Board / Whole trip; Board is offered at desktop width only via `showBoard`; Whole trip puts every day under sticky headers), `ChronicleBoardView` (the Board: a pinned "No day yet" column plus one column per day with date, city, weather, overlaps and fullness; editors drag items (in any phase) between days or onto "No day yet" with Undo; cards open in a dialog over the board; `data-board-day` marks each column for the day shortcuts and "Go to day"), `chronicle/boardCollision.ts` (`boardCollisionDetection`, the pointer-based drop target for the Board), `ChroniclePrintMenu` + `ChroniclePrintable` (`ChroniclePrintHost` mounts the paper version under `.print-itinerary-wrapper` only while printing; "with maps" adds a per-day `PrintMiniMap` and the host waits for the map images before `window.print()`), `ChronicleAttentionCard` (health-check issues in the Plan panel, dismiss via `tripService.dismissValidationIssue`) and `ChronicleOverlapChip`, `ChronicleWeatherChip` (a day's high/low chip in the day headers), `hooks/useTripWeather` (trip weather, persisted for offline), `utils/chronicleWeather` (`buildWeatherByDay`, `weatherForChronicleDays`, `weatherSummary`, `nextUpcomingFlight`), `FlightStatusBadge` on flight blocks, the Inspector flight panel and the Go Pocket reference (today's weather with `WeatherRefreshButton`, next flight, Refresh flights), `utils/chronicleOverlaps` (`findOverlappingBlocks`), `utils/chronicleAttention` (`attentionTarget` returns a block, day, lens, view, Settings travel-documents or no target; `categoryTarget`, `splitIssueId`, `activeIssues`), `hooks/useTripPhase`, the countdown, next bookings and local time as compact blocks in `ChronicleTripSummary` (Plan: `TripCountdown`, `UpcomingBookingsList`, whose rows open the item via `handleOpenBooking`; Go: `LocalClock`) with their logic in `utils/tripCountdown`, `utils/localTime` and `utils/nextBookings`, "Show home time" (`useShowHomeTime`, `utils/chronicleHomeTime`; `homeTimezone` on `ChronicleBlockRow` and `ChronicleTripStream`), the `custom` lens (`filterChronicleBlocks`), and the Essentials Quick access entries that open the whole trip through a lens |
| Daylight in the Chronicle: sunrise, golden hour and sunset lines between a day's items, and the "After sunset" chip and note on outdoor stops. A stored sun time that is not on the day shown is ignored | `weather` (stores sunrise and sunset only from a forecast for that date) | `utils/chronicleDaylight`, `chronicle/ChronicleDaylightLine`, `ChronicleBlockRow`, `ChronicleInspector` |
| Route replay (the trip played stop by stop on a map, with a photo per day) | `share` (place ids on the public payload's items) | `map/RouteReplayPlayer`, `utils/routeReplay` (`buildReplayKeyframes` for the Chronicle, `buildPublicReplayKeyframes` for `PublicTripPage`, which reads only public fields) |
| Between-item notes on a day: one gap line per gap (travel and spare time, with a one-tap `DirectionsButton` when both ends have coordinates and are not the same place, hidden in print), closing-time chips, and "Ideas nearby" for a free gap (editors only, Plan and Go; skipped when the earlier item has no end time or travel leaves under an hour). Rain has two surfaces and one owner per day: the Plan B swap banner wins (and stays gone for that day once dismissed), otherwise `ChronicleRainNotice` may show; the rule is `daySwapSuggestions` in `TripChronicleView` and `skipDays` on the notice | `dayTravelTime` (`POST /api/trips/:tripId/travel-times`, via `routing`), `openingChecks` (`GET .../opening-checks`, `openingHours`) | `chronicle/ChronicleGapConnector`, `chronicle/useGapRenderer`, `chronicle/useGapExtras`, `chronicle/GapSuggestions`, `chronicle/ChronicleHoursChip`, `useDayTravelTimes`, `useOpeningChecks`; pure helpers in the Shared building blocks table |
| Recorded route and "From your route" (the caller's own GPS track only: never another user's, never public) | `trackInsights` (`GET /api/trips/:tripId/tracks/summary`, `/route`, `/visits` in `mobile.routes`), `services/_shared/trackRoute`, `trackVisits` | `chronicle/FromYourRouteCard`, `useRecordedRoute`, `tripTrack.service`, `utils/routeHints` |
| Trip story (editable day drafts, trip introduction, story page, public story at `/share/:token/story`) | `journalEntryAi` (introduction; edit access), `journalDayDraft`, `share` | `TripStoryPage`, `PublicTripStoryPage`, `components/story/` (`StoryView`, `TripIntroEditor`), `store/dayDraftStore`, `utils/tripStory`, `utils/publicTripStory` |
| Wrap up this trip (photos, albums, place ratings, settle up, checklists, finish; skippable and resumable) and place ratings (1-5, shared with the trip, never public) | `location` (`rating`, migration `20261211000000_add_location_rating`), `tripSettlement`, `checklist` | `components/trip-wrap-up/` (`TripWrapUpModal`, `TripWrapUpDashboardCard`, `TripWrapUpPanelEntry`, `WrapUpSteps`), `useWrapUpPlan`, `utils/tripWrapUp`, `cities/PlaceFormModal` |
| Command palette quick actions (new trip, inbox, checklists, stats; arrow keys and Enter). On a Chronicle trip page also "Add to today", and "Add to day N" / "Go to day N" when you type a day number: the palette posts a command to `store/tripCommandStore` and `TripChronicleView` handles it with `hooks/useTripCommands`. A typed note such as "ramen 1400 yen tonight" or a link also offers a quick capture (offline parser first, the configured LLM as a fallback) | `quickCapture` (`POST /api/quick-capture/parse`, LLM fallback only) | `GlobalSearch` (⌘K), `globalSearchModel` (grouping, trip actions), `store/tripCommandStore`, `hooks/useTripCommands` |
| Today view / Today mode (live next-up card, local + home clocks) | trip data (client-side) | `components/today/`, `useActiveTrip` |
| Multi-city route planner (ordered stops, route map, optimiser, road distances per leg via `routing`) | `tripStop`, `routing` | `components/route-planner/` (`RoutePlanner`, `RoutePlannerMap`) |
| Compare 2-8 trips (table, map, timeline, cost) | `tripComparison` | `TripComparisonPage`, `components/trip-comparison/` |
| CSV import of places, activities, lodging and transportation | `bulkImport`, `services/_shared/bulkImportRows`, `bulkImportEvaluators` | `BulkImportModal`, `BulkImportPreviewTable` |
| No day yet (items with no day: the Chronicle shows them in the Triage tray in every phase and creates them from the composer's "No day yet" choice) and the trips Kanban | `activity` etc. | `chronicle/ChroniclePhasePanel`, `chronicle/TripItemComposerModal` (`initialNoDay`), `lib/applySchedulePlan`, `TripsKanbanView`, `KanbanCard` |
| Tags, companions | `tag`, `companion` | `TagsModal`, `settings/TagsAndCategoriesSection`, `CompanionManager`, `CompanionsPage` |
| Companion dossier (`/companions/:id`: shared trips, map, top places and meals, photos; the days, countries, cities and places figures count only Completed and In Progress trips) and "Plan a trip together" (`/trips/new?companionId=`) | `companion` (`getCompanionDossier`, `GET /api/companions/:id/dossier`) | `CompanionDossierPage`, `TripFormPage`; query key prefix `['companion-dossier']`, invalidated by every companion change |

## Money, documents and logistics

| Feature | Backend | Frontend |
| ------- | ------- | -------- |
| Expenses, budget, multi-currency (a booking's cost is its expense row: read/write it through `services/_shared/bookingCost` — `costExpenseInclude` + `hydrateBookingCost` on reads, `buildBookingCostCreate` on create, `syncBookingCost` on update, `withLinkedEntity` for the expense list) | `expense`, `exchangeRate`, `receipt`, `services/_shared/bookingCost`, `services/_shared/expenseRescale` | `BudgetManager`, `CurrencySelect`, `utils/formatCurrency`, `constants/currencies` |
| Expense splitting and settle-up | `expenseSplit`, `tripSettlement` (recorded payments), `services/_shared/tripParticipants` (owner + companions, labels), `services/_shared/settleUp`, `expenseSplitFields`, `services/_shared/ownerCompanion` (the trip owner = their `isMyself` companion: `findOwnerCompanionId`, `ensureOwnerCompanionId`) | `ExpenseSplitFields`, `SettleUpPanel`, `SettlementFormModal` |
| Receipt scan (LLM) and receipt images | `receiptScan`, `expenseReceipt`, `llm` (`chatWithImage`) | `ReceiptScanButton`, `ReceiptViewer` |
| Loyalty programs / membership numbers | `loyaltyProgram` | `LoyaltyProgramManager`, `LoyaltyProgramField` |
| Booking deadlines | `bookingDeadline` | `DeadlinesManager`, `widgets/DeadlinesWidget` |
| Travel documents / visas | `travelDocument`, `visaRequirement`, `services/_shared/countryCodes` | `TravelDocumentManager`, `home/DocumentAlertsCard` |
| Emergency info / local norms | `emergencyInfo` | `EmergencyCard`, `components/emergency/`, `LocalNormsCard` |
| Checklists and packing | `checklist`, `packingSuggestion`, `data/checklist-defaults` | `ChecklistsPage`, `ChecklistDetailPage` |
| Weather (forecasts from OpenWeatherMap; past days from Open-Meteo's archive, no key, with OpenWeatherMap's timemachine as the fallback) | `weather` | `chronicle/ChronicleWeatherChip`, `WeatherSettings` |
| Language phrases | `languagePhrase`, `tripLanguage`, `data/language-phrases*` | `TripLanguageSelector` |
| Food log / nearby food (an entry has an optional calendar `date`; the whole trip through the Meals lens lists them, and the Details panel edits one) | `foodLog`, `nearbyFood` | `FoodLogPage`, `chronicle/ChronicleInspector`, `DietaryTagSelector` |
| Saved links inbox (+ email ingest) | `savedLink`, `linkMetadata`, `emailIngest`, `emailLinkExtractor` | `SavedLinksInboxPage`, `SavedLinksManager`, `LinkIngestSettings` |
| Add anything (one sheet for a file, photo, link or pasted text; global drop and paste, phone share target, command palette, the Log sheet (the top bar's Log button on desktop, the bottom bar on a phone); bulk Assign to trip in the Inbox) | `savedLink`, `pdfImport` (`POST .../upload`, `.../text`) | `AddAnythingSheet`, `GlobalDropTarget`, `ShareTargetPage`, `CaptureSheet`, `store/addAnythingStore`, `utils/addAnything`, `utils/shareStash` + `shareStashClient`, `utils/savedLinkBulk`, `SavedLinksInboxPage` |

## Photos

| Feature | Backend | Frontend |
| ------- | ------- | -------- |
| Photos, albums, EXIF, thumbnails | `photo`, `photoAlbum`, `albumSuggestion` (uses `sharp`, `exifr`) | `PhotoGallery`, `PhotoUpload`, `PhotoLightbox`, `GlobalAlbumsPage`, `PhotosMapView` |
| Auto-link photos to activities by capture time (review, then apply) | `photoAutoLink`, `services/_shared/photoActivityMatch`; all-trips backfill with no review: `src/scripts/backfillPhotoActivityLinks.ts` (run as `node dist/scripts/backfillPhotoActivityLinks.js [--dry-run]`) | `PhotoActivityAutoLinkModal` (opened from `trip-detail/TripPhotosTab`) |
| Photo favorites and trip highlights | `photo` (`isFavorite`, `favoritesOnly`) | `FavoriteStarButton`, `trip-detail/TripHighlights`, `useTripEditAccess` |
| Immich integration (filters, smart search, bulk link, album sync, export) | `immich`, `immichSync` | `ImmichBrowser`, `ImmichBulkImportDialog`, `ImmichAlbumPanel`, `ImmichSettings`, `useImmichThumbnail` |
| Google account (per-user OAuth + PKCE, one sign-in shared by Photos and Drive) | `googleAuth` (`getValidAccessToken(userId, feature)`) | `GoogleAccountSettings` |
| Google Photos integration (Picker API, local download import) | `googlePhotos`, `photo` (`importGooglePhotoFromFile`) | `GooglePhotosBrowser`, `PhotoUpload` |
| Google Maps integration (per-user API key, Map Tiles API proxy, Places/Geocoding, Routes API v2, Takeout & URL import) | `googleMapTiles`, `googleRoutes`, `geocoding`, `googleMapsImport`, `routing` | `GoogleMapsSettings`, `GoogleMapsImportModal`, `useMapTiles`, `AppTileLayer`, `TripCitiesView` |

## Sharing, people and accounts

| Feature | Backend | Frontend |
| ------- | ------- | -------- |
| Auth (password, refresh, CSRF) | `auth`, `auth/`, `middleware/auth`, `security/csrf`, `tokenBlacklist` | `authStore`, `lib/tokenManager`, `lib/axios`, `LoginPage` |
| SSO / OIDC | `oidc.service`, `oidc.controller` (routes are in `auth.routes`), `http/mobileSignInPages` | `LoginPage` |
| Users, settings, invitations (incl. units setting; a user's integration secrets and display preferences live in `user_integrations` / `user_preferences`, read and written only through `services/_shared/userSettings`) | `user`, `userInvitation`, `services/_shared/userSettings` | `SettingsPage`, `components/settings/`, `InviteUserModal`, `AcceptInvitePage` |
| Collaboration (trip collaborators, permissions) | `collaboration`, `services/_shared/tripAccess`, `tripPermissions`, `travelPartnerRequest`; invitation emails `emailService.sendTripInvitation` (throttled by `tripInvitationLimiter` and a per-address cooldown) | `CollaboratorsManager`, `TravelPartnerSettings`, `TripInvitePage` (`/trip-invite?token=`), `lib/inviteRedirect` |
| Public share links, and link previews for chat apps (nginx sends preview crawlers to `GET /api/public/share-preview/:token`) | `share`, `validation/share`, `http/sharePreviewPage` | `ShareTripModal` (people and public link), `trip-detail/PublicLinkManager`, `PublicTripPage` |
| First-run checklist on Home | none (reads trips, imports and links) | `home/GettingStartedCard`, `utils/gettingStarted` |
| Calendar feed (iCal subscription) | `calendarFeed`, `calendar.routes` | `CalendarFeedSettings`, `TripCalendarPage` |
| Browser extension: save a page or link to the inbox or a trip. Its own revocable `tlx_` token (lists trips and saves links, nothing else; never `req.user`), deleted on password change. The bare server origin in the connection code is `getServerOrigin` (`lib/config`) | `browserExtension`, `browserExtension.routes`, `middleware/browserExtensionAuth` | `BrowserExtensionSettings`, `utils/browserName`, `extension/` |
| Backup / restore (signed, scheduled) | `backup`, `backupIntegrity` (`signBackup`, `verifyAndParseBackup`), `scheduledBackup`, `restore` | `components/settings/BackupRestoreSection` |
| Google Drive backups (manual, per-user schedule, retention, restore) | `googleDrive`, `googleDriveScheduledBackup`, `_shared/backupLock` (one backup or restore per user) | `GoogleDriveBackupPanel` |

## AI and automation

| Feature | Backend | Frontend |
| ------- | ------- | -------- |
| LLM client + prompt safety | `llm`, `security/promptSafety` | `LlmSettings` |
| Booking import (PDFs, JPEG/PNG/WebP/HEIC screenshots, pasted text; review all at once, accept all, create a trip from an import) | `pdfImport`, `pdfParser`, `pdfImportReview` (suggest a trip, accept all), `services/_shared/importSource`, `services/_shared/carRentalImport` | `AddAnythingSheet` (opened from the trip page with `open({ tripId })`), `PdfReviewModal`, `PendingImportsPanel`, `ImportsInProgressPanel` (Inbox list of imports being read), `PdfImportWatcher`, `useCancelPdfImport`, `usePdfImportPolling`, `utils/pdfImportReview` |
| AI suggestions (links, packing, albums) | `aiSuggestion`, `packingSuggestion` | `AlbumSuggestions` |
| Push notifications | `pushNotification`, `push.routes`, `config/cron` | `PushNotificationSettings`, `push.service`, `sw.ts` |
| On This Day / Year in Review | `memories` | `widgets/OnThisDayWidget`, `YearInReviewPage` |
| Library hub (counts per page, next trip, newest photos and places) | `library` | `LibraryPage` |
| Global search (trips, places, journal, photo captions, series, plus every trip item: activities, transport, stays, custom items, meals, expenses; results are grouped by type and every `url` opens the item, photos via `?photo=` which `PhotoGallery` `openPhotoId` opens in the lightbox) | `search` | `GlobalSearch`, `globalSearchModel`, `OfflineSearchResults` |
| Recently viewed trips (localStorage, no backend) | none | `widgets/RecentlyViewedWidget` |

## Dashboards and stats

`DashboardPage`, `TravelStatsPage`, `YearInReviewPage`, `PlacesVisitedPage`, `components/home/`,
`components/today/`, `components/widgets/`, `PlacesVisitedMap`,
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
| Mobile: review imported bookings (which ones, their names, the accept and reject requests) | `pendingForTrip`, `pendingTitle`, `reviewRequest` | `mobile/src/domain/bookingReview.ts`, `app/(tabs)/trip.tsx` |
| Mobile: choose a currency, and which one a cost starts in (trip, then budget, then home) | `CurrencyPicker`; `likelyCurrencies`, `searchCurrencies`, `withStartingCurrency` | `mobile/src/components/CurrencyPicker.tsx`, `mobile/src/domain/currency.ts` |
| An item's place as a synthetic link for older clients (activity, lodging, photo, journal entry) | `findSyntheticLocationLinks`, `syntheticLocationLinkId`, `decodeSyntheticLocationLinkId` | `services/_shared/entityLocationLinks.ts` |
| Country code (ISO alpha-2) of a location / passport / visa name; keeping it fresh on update | `deriveLocationCountryCode`, `deriveCountryCodeFromName`, `resolveLocationCountryCodeUpdate` (shared table: `resolveCountryCodeFromName`, `resolveLocationCountryCode`, `normalizeCountryCode` in `packages/shared/.../countryFacts.ts`, vendored to the backend, copied to `frontend/src/constants/countryFacts.ts`) | `services/_shared/countryCodes.ts` |
| Delete a row's entity links | `cleanupEntityLinks` (the database triggers do it too) | `services/_shared/entityLinkCleanup.ts` |
| Which activity a photo was taken at, from timestamps alone | `matchPhotosToActivities`, `PHOTO_MATCH_RULES` | `services/_shared/photoActivityMatch.ts` |
| Where an activity/lodging is (`locationId` FK) and how old clients see it as a link | `findSyntheticLocationLinks`, `syntheticLocationLinkId`, `claimEntityLocation` | `services/_shared/entityLocationLinks.ts`, `services/entityLink.service.ts` |
| A user's integration settings (Immich/weather/LLM/SMTP keys, ciphertext) or preferences (categories, currency, units, partner permission): read, update, create the missing row; give a new user both rows | `getUserIntegrations`, `getUserPreferences`, `findUser*` (null for a missing user), `updateUserIntegrations`, `updateUserPreferences`, `defaultUserSettingsCreate` (nested create in `user.create`), `findUserIdBySender` | `services/_shared/userSettings.ts` |
| Timezone fallback chain | `resolveTimezone`, `getUserTimezone` | `services/_shared/timezoneResolution.ts` |
| Road routing for a trip: the trip owner's provider and keys, never the viewer's. Resolve once per request and pass it to `calculateRoute` | `getRoutingContextForTrip`, `isRoutingConfigured` | `services/routing.service.ts` |
| Is this the same place (Google place id, link, or name and coordinates) | `isSamePlace`, `findSamePlace` | `services/_shared/placeDuplicates.ts` |
| One request a second to the public Nominatim, with a bounded wait | `waitForNominatimSlot`, `isPublicNominatim` | `services/_shared/nominatimThrottle.ts` |
| Validated `Accept-Language`, safe to forward to a geocoder | `parseAcceptLanguage` | `http/acceptLanguage.ts` |
| The `user` object every sign-in path returns | `buildAuthUser` | `auth/authUser.ts` |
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
| Hash a secret token to store or look it up (refresh tokens, extension tokens) | `hashToken` | `security/tokenHash.ts` |
| Rate limiters | `rateLimit` | `middleware/` |
| Errors | `AppError` | `errors/errors.ts` |
| Scheduled jobs | `cron` | `config/cron.ts` |
| Where a GPS track went (a simplified route, or the stops where it paused) | `trackRoute`, `trackVisits` | `services/_shared/trackRoute.ts`, `trackVisits.ts` |
| What an import came from (PDF, image or pasted text) and how it is read | `importSource` | `services/_shared/importSource.ts` |
| Split an imported car rental into a pick-up and a drop-off activity | `carRentalImport` (`splitCarRental`) | `services/_shared/carRentalImport.ts` |

### Frontend

| Need | Use | Where |
| ---- | --- | ----- |
| An icon (any entity type, transport mode, weather, status) | `Icon` (`name` is a semantic `IconName`; Material Symbols outlined; registry in `iconRegistry.ts`) | `components/ui/Icon.tsx` |
| Manager component CRUD state | `useManagerCRUD`, `useFormReset` | `hooks/` |
| Stop double-submit | `useSubmitLock` | `hooks/` |
| Load a component on demand and survive a failed chunk (one reload per chunk name; `{ reload: false }` where a reload would lose edits) | `lazyWithRetry` | `lib/lazyWithRetry.ts` |
| Load something only when it is near the screen | `useNearViewport` (true at once without IntersectionObserver) | `hooks/` |
| How a new person can get an account (password sign-up, SSO that creates accounts, or closed) | `useSignupAccess` | `hooks/` |
| "Save & Add Another" | `useSaveAndAddAnother` | `hooks/` |
| Create a Place with a matching activity/lodging (or reverse) | `useLinkedCreate` | `hooks/` |
| Choose the one place an item is at (search the trip's places by name or city, or add one from the geocoder with its city). Use it in every form that sets an item's place, never a plain `<select>` | `PlacePicker` | `components/` |
| A trip's places, and refreshing everything that shows them (the picker's list and the Places view) after a place or an item's place changes | `usePlaces`, `useInvalidatePlaces`, `useAddPlaceToCache`, `placesQueryKey`, `tripCitiesQueryKey` | `hooks/usePlaces.ts` |
| City of a geocoder result (city, town, village, municipality, hamlet) and a place's "name · city" label | `cityFromGeocode`, `locationInputFromGeocode`, `placeLabel` | `services/geocoding.service.ts`, `utils/placeFromGeocode.ts` |
| Unsaved-changes guard (form drafts are no longer saved; `utils/draftStorage` only clears old ones) | `useUnsavedChangesWarning` | `hooks/` |
| Time zone display | `useTimezoneResolver`, `utils/timezone` | see CLAUDE.md |
| Date-only values | `formatDateOnly`, `dayKeyInTimezone` | `utils/timezone.ts` |
| Currency input / formatting | `CurrencySelect`, `formatCurrency` | `components/`, `utils/` |
| Whether this user sees costs, expenses and the budget (Settings, Account); check it wherever an amount is shown or asked for | `useShowBudget` | `hooks/` |
| Distance/temperature display in the user's units | `useUnits`, `utils/units` | `hooks/`, `utils/` |
| Modals and form footers | `Modal`, `FormModal`, `shared/FormModalFooter`, `ConfirmDialog`, `useConfirmDialog` | `components/` |
| Dialog loaded on demand from the navbar or a header (load failure closes it with a toast) | `LazyDialog` | `components/shared/LazyDialog.tsx` |
| Where to portal a full-screen overlay (so sticky or blurred parents, or the photo lightbox, don't hide it) | `useOverlayRoot`, `useCloseOverlay` (call before navigating away) | `hooks/useOverlayRoot.ts` |
| Bulk select / actions | `useBulkSelection`, `BulkActionBar` | `hooks/`, `components/` |
| Toasts | `react-hot-toast`, `components/AppToaster` (the app's Toaster: tap to dismiss, no touch pause) | `components/AppToaster.tsx` |
| Error message extraction | `lib/errors` | `lib/` |
| Map tiles / config. Always draw base tiles with `AppTileLayer`, never a bare `TileLayer`: it falls back to OpenStreetMap when Google tiles keep failing | `AppTileLayer`, `useMapTiles`, `utils/mapConfig` | `components/`, `hooks/`, `utils/` |
| Stop a map trapping page scroll on touch screens | `map/MapTouchGuard` (child of `MapContainer`) | `components/` |
| Fit a map to its pins, and leave out places marked "exclude from map" with the legs to them (`withoutExcludedPlaces`, `legsBetweenPlaces`) | `utils/placesBounds` | `utils/` |
| The day key ("Fri, Nov 13, 2026") of a date-only value, device-zone safe | `dayKeyForDateOnly` | `utils/dayKeys.ts` |
| The "⋮" actions menu for one record (portalled, opens upward near the bottom). `TripActionsMenu` is the trip version | `ActionsMenu`, `TripActionsMenu` | `components/ui/ActionsMenu.tsx`, `components/` |
| A setting that saves as it changes: one request at a time, newest value last, back to the saved value on failure | `useAutoSavedSetting` | `hooks/useAutoSavedSetting.ts` |
| Per-trip tint for hero surfaces and photo overlays (used by `TripCompactHeader`, `TripCard`) | `useTripTint`, `tintOverlay`, `withAlpha` | `hooks/useTripTint.ts` |
| Safe post-login redirect / auth-page checks | `lib/authRedirect` | `lib/` |
| Safe external link URLs (blocks unsafe schemes like `javascript:` / `data:`) | `safeHref` | `utils/safeUrl.ts` |
| Photo viewer touch gestures (swipe, pinch, double-tap) | `utils/lightboxGestures` | `utils/` |
| Chronicle overlap warnings: blocks on one day whose times overlap, with the titles they clash with | `findOverlappingBlocks` | `utils/chronicleOverlaps.ts` |
| Chronicle attention list: where a trip health-check issue links to (block, day or tab), splitting an issue id for the dismiss API | `attentionTarget`, `splitIssueId`, `activeIssues` | `utils/chronicleAttention.ts` |
| Chronicle bulk move: day difference between two `YYYY-MM-DD` days | `dayDelta` | `utils/chronicleBulkMove.ts` |
| Pre-fill a new transport leg or stay from the one before it (from-place, zone, departure after the layover; check-in at the last check-out, check-out the next day at 11:00). The Transport and Stays tabs and the Chronicle composer share it; `onOrBeforeDay` limits it to what comes before the day being added to | `chainedTransportDefaults`, `chainedStayDefaults`, `dayOfLocal` (built on `chainedLegTimes`) | `utils/itemChaining.ts`, `utils/transportChaining.ts` |
| Authenticated Immich thumbnails for a list of photos (a plain `<img src>` gets a 401) | `useImmichThumbnailCache`, `useImmichThumbnail` | `hooks/useImmichThumbnail.ts` |
| Entity type metadata (labels, icons, colors), and the stay and transport type label maps (`LODGING_TYPE_LABELS`, `TRANSPORTATION_TYPE_LABELS`) the full forms, the Details panel and the composer all read | `lib/entityConfig` | `lib/` |
| Build any link into a trip (item, day, view, lens, place). Components and pure code call the builders `buildTripItemUrl`, `buildTripDayUrl`, `buildTripViewUrl`, `buildTripLensUrl`, `buildTripPlaceUrl`, or use the `tripLinks` object (`itemUrl`, `dayUrl`, `viewUrl`, `lensUrl`, `placeUrl`). Never hand-write `/trips/:id?...` | `tripLinks`, `TripItemType` | `utils/tripLinks.ts` |
| Trip-based day numbers: "Day 4", "Before the trip", "After the trip", and the Add button's "Add to Day 4" | `createTripDayResolver`, `getTripDayInfo`, `tripDayLabel`, `tripDayCountLabel`, `tripDayShortLabel`, `tripDayAddLabel` | `utils/tripDayNumber.ts` |
| Chronicle URL state (`day`, `item`, `view` = `places\|photos\|budget\|essentials`, `place`, `section` (Essentials only), `lens` (the whole-trip filter), `phase`; `?photo=`, `?album=` and `?action=upload` are the Photos view's own one-shot links, `?action=new` the Places view's): parse, write, find an item's block or day | `parseChronicleUrlState`, `applyChronicleUrlState`, `removeChronicleParams`, `resolveItemBlockKey`, `findItemDay`, `blockKeyToItem`, `CHRONICLE_VIEWS`, `ESSENTIALS_SECTIONS`, `CHRONICLE_LENS_PARAMS` | `utils/chronicleUrlState.ts` |
| Redirect an old `?tab=` / `?edit=` / `?highlight=` link (and the `#locations` hash) to the Chronicle's params; `TripDetailPage` applies it before it renders (it is the only thing left of the old tab links) | `legacyTabRedirect` | `utils/legacyTabRedirect.ts` |
| A trip's photo state for the Chronicle's Photos view: selected album, three paged lists (trip, "No album yet", one album), sort, Immich asset ids already in the trip, the `?photo=` deep link | `useTripPhotosWorkspace` | `hooks/useTripPhotosWorkspace.ts` |
| The trip cover photo's URL (blob URL bookkeeping for Immich and local covers), for the trip header | `useTripCoverPhotoUrl` | `hooks/useTripCoverPhotoUrl.ts` |
| Which block of a day is "next up" (same rule as the route line) | `findChronicleNextUp` | `utils/chronicleNextUp.ts` |
| Map pins for items: coordinates, and the lookup that gives an activity, leg or stay a pin (its own place first, then loose links) | `toPoint`, `createLinkedPointResolver`, `AgendaPoint` | `utils/agendaPoints.ts` |
| Save a `planScheduleOnDay` plan (put an item with no day on a day) with the service for its type | `applySchedulePlan` | `lib/applySchedulePlan.ts` |
| Refresh everything that shows a trip's items after adding, editing, moving or deleting one. Call it after any mutation made outside the Chronicle's own queries | `invalidateTripItems` | `lib/invalidateTripItems.ts` |
| True from the `lg` breakpoint up (desktop side panel vs inline panel on a phone); reads as desktop where `matchMedia` is missing | `useIsDesktop` | `components/chronicle/useIsDesktop.ts` |
| A switch between a few views or modes (toggle) or panels (tabs). The only way to build one | `SegmentedControl` (`scrollable` for more options than fit a phone), `segmentedTabId`, `segmentedPanelId` | `components/ui/SegmentedControl.tsx`, `components/ui/segmentedIds.ts` |
| A flat tinted inline message (info, warning, success, error) | `Notice` | `components/ui/Notice.tsx` |
| A labelled on/off setting (the only way to build one) | `Switch` | `components/ui/Switch.tsx` |
| A titled group of settings with an optional status pill and actions | `SettingsPanel` | `components/settings/SettingsPanel.tsx` |
| A star rating input or read-only display | `StarRating`, `StarRatingDisplay` | `components/ui/StarRating.tsx` |
| Ask before leaving a page with unsaved edits (links, `navigate()`, back and forward). The Chronicle wrapper ignores its own URL params | `useNavigationBlock` (`ownedSearchParams`), `installNavigationBlockListener`, `useChronicleLeaveGuard` | `hooks/useNavigationBlock.ts`, `components/chronicle/useChronicleLeaveGuard.ts`, `main.tsx` |
| Register a keyboard shortcut so it also shows in the `?` help. One shared registry and one listener; bare keys never fire in a field, with a modifier, or behind a dialog | `useRegisterShortcuts`, `useKeyboardShortcuts` | `hooks/useKeyboardShortcuts.ts`, `components/KeyboardShortcutsHelp.tsx` |
| The gold map pin for a marker with no icon of its own | `DefaultIcon`, `setupLeafletIcons` | `utils/mapUtils.ts` |
| Stop a Leaflet map from throwing when it unmounts mid-zoom. Render it inside any `MapContainer` that fits bounds on mount | `MapUnmountGuard` | `components/map/MapUnmountGuard.tsx` |
| Star rating input (radio-group semantics, arrow keys) and a read-only star display | `StarRating`, `StarRatingDisplay` | `components/chronicle/StarRating.tsx` |
| Validation text under a field and the matching `aria-invalid` / `aria-describedby` / border props for the input | `FieldError`, `fieldErrorProps` | `components/chronicle/FieldError.tsx`, `fieldErrorProps.ts` |
| Option lists and labels shared by the Details panel and the composer (transport and stay types, expense categories, `itemNoun` for "Delete stay?", `friendlyZoneLabel`) | `chronicleOptions` | `components/chronicle/chronicleOptions.ts` |
| What each kind of Chronicle item is called and how it looks (label, icon, badge colours), the row subtitle, and the split into timed items and "Also today" | `CHRONICLE_TYPES`, `chronicleTypeLabel`, `chronicleSubtitle`, `splitAlsoToday` | `components/chronicle/chronicleTypes.ts` |
| One block of a day as a row, and a day's list of rows with the "Also today" group | `ChronicleBlockRow`, `ChronicleBlockList` | `components/chronicle/ChronicleBlockRow.tsx` |
| The trip's days as a list (outline beside the stream on desktop, day picker on a phone) | `ChronicleDayList` | `components/chronicle/ChronicleDayList.tsx` |
| When a transport block arrives, with its zone and its date when it runs past midnight | `chronicleArrival`, `chronicleArrivalLabel` | `utils/chronicleArrival.ts` |
| A block's time on the viewer's home clock, and whether a trip has any time away from home (the "Show home time" toggle) | `homeTimeFor`, `tripHasTimesAwayFromHome`, `useShowHomeTime` | `utils/chronicleHomeTime.ts`, `components/chronicle/useShowHomeTime.ts` |
| Refresh a trip's weather (the call the Timeline's button made) and update the cached forecast. It sits beside the forecast in the Day view (`DayWeather`, Plan and Relive) and in Go's Pocket reference; only put it where the weather is on screen | `WeatherRefreshButton`, `DayWeather` | `components/chronicle/WeatherRefreshButton.tsx`, `components/chronicle/DayWeather.tsx` |
| A static map for print (one pin or many), as wide as the page, drawn from CARTO tiles with SVG pins; no static-map service | `PrintMiniMap` | `components/chronicle/PrintMiniMap.tsx` (used by the Chronicle's print; the print host waits for `img.print-mini-map-tile`) |
| Trip countdown maths (time remaining, "about 2 months", a date-only start as an instant on the home clock) | `calculateTimeRemaining`, `formatApproximateDuration`, `tripDateToInstant` | `utils/tripCountdown.ts` |
| Clock helpers for two zones (time, short zone name, hours apart, "different day" weekday) | `formatClockTime`, `zoneAbbreviation`, `hoursBetweenZones`, `formatHourDifference`, `dayIndicatorFromHome` | `utils/localTime.ts` |
| The trip header (cover photo background, title, status, dates, a "Trip details" disclosure with the full cover photo, a "More trip actions" menu) | `TripCompactHeader` | `components/trip-detail/TripCompactHeader.tsx` |
| Maps-app deep links | `lib/mapsDeepLinks`, `useMapsPreferences` | `lib/`, `hooks/` |
| A "Directions" button (opens the user's maps app, origin pre-filled) and the Chronicle rules for where an item's directions go | `DirectionsButton`, `chronicleDirectionsDestination`, `chronicleDirectionsOrigin` | `components/DirectionsButton.tsx`, `components/chronicle/chronicleDirections.ts` |
| Loading / empty states | `LoadingSpinner`, `Skeleton`, `SkeletonLoader`, `EmptyState` | `components/` |
| Pagination | `usePagedPagination`, `Pagination` | `hooks/`, `components/` |
| Fetch every page of a paginated list (service methods that need the whole set) | `fetchAllPages` | `frontend/src/lib/fetchAllPages.ts` |
| Gaps between a day's timed items (free minutes, where to look nearby, travel summary wording; `formatMinutes` is the one duration format, also used by the pacing meter) | `computeDayGaps`, `summarizeGap`, `formatMinutes`, `TIGHT_BUFFER_MINUTES` | `utils/dayGaps.ts` |
| Which saved places, Inbox links, meals and food fit a free gap | `gapWantsSuggestions`, `nearestSavedPlaces`, `inboxLinkIdeas`, `orderAgainMeals`, `visitWindow` | `utils/gapSuggestions.ts` |
| Read a time, end time or reservation out of a typed title ("Dinner 7:30"). The composer and quick capture both use `parseQuickTime`, so "dinner 8:30" is 20:30 in both | `quickAddParse` | `utils/quickAddParse.ts` |
| Quick capture: turn "ramen ¥1400 today", "flight NH106 day 2 10:30am" or a pasted link into a composer pre-fill or a saved link, offline first, with the configured LLM as a fallback. Used by the Log sheet (`CaptureSheet` quick-entry bar) and the command palette | `parseQuickCapture`, `describeParsedCapture`, `isLlmQuickCaptureCandidate`, `quickCaptureService.parseWithLlm` | `utils/quickCaptureParser.ts`, `services/quickCapture.service.ts`, `backend/src/services/quickCapture.service.ts` |
| Chronicle Plan and Go extras: the live Now-Line and dimming of finished items (`findNowLinePosition`), the day's pacing meter (`computeDayPacing`), Plan B rainy-day backups and the weather swap (`findWeatherSwapSuggestions`, `PlanBBackupField`, `ChronicleWeatherSwapBanner`), Day Rail telemetry (`buildDayRailSummaries`: city, weather, pacing, overlap), drag a block or a Triage item onto a day (`ChronicleDraggable`, `dropTargetEnabled` on `ChronicleDayList`) and the offer to shift later items too (`buildRippleShiftPlan`). All of it is editing, so a view-only member gets none of it | `findNowLinePosition`, `computeDayPacing`, `findWeatherSwapSuggestions`, `buildDayRailSummaries`, `buildRippleShiftPlan` | `utils/chronicleNextUp.ts`, `utils/chroniclePacing.ts`, `utils/chroniclePlanB.ts`, `utils/chronicleDaySummary.ts`, `utils/chronicleRippleShift.ts`, `components/chronicle/ChronicleNowLine`, `ChroniclePacingBar`, `PlanBBackupField`, `ChronicleWeatherSwapBanner`, `ChronicleDraggable` |
| A suggested end time from the kind of activity | `suggestedDuration` | `utils/suggestedDuration.ts` |
| Is a place open at the planned time (verdict for the chip and Details note) | `openingVerdict` | `utils/openingVerdict.ts` |
| Outdoor items on a rainy day (the Plan hint) | `rainPlan` | `utils/rainPlan.ts` |
| Classify a dropped, pasted or shared thing (file, link, text) and the Add anything sheet's open/close state | `utils/addAnything`, `useAddAnythingStore` | `utils/addAnything.ts`, `store/addAnythingStore.ts` |
| Park a phone share until after sign-in, and collect it once | `shareStash`, `shareStashClient` | `utils/` |
| Bulk-assign saved links to a trip | `savedLinkBulk` | `utils/savedLinkBulk.ts` |
| Review an import's items together and what accepting them did | `pdfImportReview` (`pickDefaultTripId`, `summariseAccept`, `validateNewTrip`) | `utils/pdfImportReview.ts` |
| Build the story from a trip's entries, and its public cut | `tripStory`, `publicTripStory` | `utils/` |
| Which wrap-up steps apply to a trip | `tripWrapUp` | `utils/tripWrapUp.ts` |
