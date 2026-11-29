# Living Trip Chronicle: Detailed Implementation Plan

> [!NOTE]
> **Status:** Phases 0–5 implemented on branch `feat/living-trip-chronicle` (defaulting new sessions to `chronicle` while keeping `tabs` and `sidebar` available in the layout switcher).
>
> This plan integrates the combined **Lifecycle-Adaptive Workspace (Option 1)** + **Unified Chronological Stream (Option 3)** + **Unified "Add to Day" Modal** + **Responsive Mobile Filter Grid** into Travel Life's existing React/Vite/TanStack Query/Leaflet frontend without breaking existing backend APIs, offline PWA caching, or `?tab=` deep links.

---

## 1. Architectural Vision

Today, [`TripDetailPage.tsx`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/pages/TripDetailPage.tsx) mounts **23 distinct tab views across 6 groups** ([`tripDetailTabs.tsx`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/trip-detail/tripDetailTabs.tsx)). Planning, executing, and reliving a trip requires constant tab-switching and modal-hopping.

In the **Living Trip Chronicle**, a trip becomes **one unified 3-pane workspace** that adapts to three lifecycle modes—**Plan**, **Go**, and **Relive**—while keeping every existing capability reachable in 1–2 clicks:

```mermaid
flowchart LR
  subgraph Shell["Trip Chronicle Shell (Desktop 3-Pane / Mobile Stacked)"]
    direction LR
    Left["Left Pane: Outline & Phase Companion<br/>• Overview + Day 1..N jump-list<br/>• Plan: Triage Tray (PDFs, Links, Unscheduled)<br/>• Go: Pocket Reference (Clocks, Weather, Emergency)<br/>• Relive: Chapter TOC & Highlights"]
    Center["Center Pane: Chronological Stream<br/>• Phase Hero (Plan / Go Next-Up / Relive Story)<br/>• + Add to Day Modal Trigger<br/>• Responsive Lens Filters (Mobile 2-col sheet / Desktop pills)<br/>• Interleaved Day Blocks"]
    Right["Right Pane: Synced Context Panel<br/>• Map (numbered pins synced to stream)<br/>• Inspector (inline edit + EntityLinks)<br/>• Budget & Settle-Up<br/>• Essentials (Checklists, Deadlines, Companions, Norms)"]
  end

  Modal["Unified Add-to-Day Modal<br/>(Pre-filled Day + Type Switcher + Save & Add Another)"] --> Center
  Cmd["Global ⌘K Command Palette<br/>(Search + Quick Actions)"] --> Shell
```

### Key Architectural Principle: Zero-Risk Side-by-Side Rollout
[`useNavigationStore`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/store/navigationStore.ts) already supports switching trip layouts (`'tabs' | 'sidebar'`). We will add `'chronicle'` as a third layout mode (defaulting to opt-in during Phases 1–4, then becoming the default in Phase 5, and retiring legacy tabs in Phase 6). This lets every PR ship safely to `main` with zero regression risk.

---

## 2. Complete Feature Disposition Matrix (All 23 Trip Tabs)

Every existing `TabId` in [`tripDetailTabs.tsx`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/trip-detail/tripDetailTabs.tsx) is accounted for below, along with how legacy `?tab=` deep links continue to work.

### A. Overview & Itinerary Views (6 tabs → Unified Stream + Overview Sheet)

| Existing Tab (`TabId`) | New Home in Chronicle | What Changes | Legacy `?tab=` Mapping |
| :--- | :--- | :--- | :--- |
| `dashboard` (Overview) | **Top "Trip Overview" item** in Left Outline (and default landing for `Dream`/`Planning` trips without dates) | Slimmed down to high-signal summary: `TripStats`, `TripHealthCheck`, `MapPreviewWidget` (travelled vs. ahead), `UpcomingBookings`, and `TripHighlights`. Redundant widgets (`TodaysItinerary`, `BudgetSummaryWidget`, `CompanionsWidget`) move to their dedicated phase/panel homes. | `day=overview` |
| `itinerary` (Day plan) | **Core Center Stream** (`Plan` / `Go` modes) | Evolves [`ItineraryDayView`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/agenda/ItineraryDayView.tsx) from 3 entity types to all chronological trip entities, paired with the synced Right Map. | `phase=plan&lens=all&panel=map` |
| `timeline` | **Center Stream ("All Days" continuous scroll toggle)** | Replaces separate Timeline tab with an `All Days` / `Single Day` toggle at the top of the Left Outline. | `day=all&lens=all` |
| `daily` (Day by day) | **Retired as separate tab** (absorbed into Center Stream + Relive mode) | The day-by-day narrative + weather + photos layout *is* the Chronicle stream in `Relive` / `All Days` view. | `day=all` |
| `trip-map` | **Right Context Panel → `Map` tab** (with `Expand Fullscreen` toggle) | Map scope switcher inside panel: `This Day` \| `Whole Trip` \| `Photos`. Fullscreen button gives the full-width Trip Map experience on demand. | `panel=map&mapScope=trip&panelExpanded=true` |
| `route-planner` | **Right Context Panel → `Map` tab → `Route Optimizer` mode** (in `Plan` mode) | Keeps [`RoutePlanner`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/route-planner/RoutePlanner.tsx) multi-city stop ordering and road-leg distances intact as an interactive overlay/drawer when planning multi-city stops. | `phase=plan&panel=map&mapMode=route` |

### B. Plans & Entity Managers (7 tabs → Chronological Stream + Triage Tray + Modals)

| Existing Tab (`TabId`) | New Home in Chronicle | What Changes | Legacy `?tab=` Mapping |
| :--- | :--- | :--- | :--- |
| `activities` | **Center Stream** (`Activities` lens) + **Add-to-Day Modal** | Scheduled activities appear in their day's stream; unscheduled activities live in the Plan **Triage Tray**. Clicking any activity opens it in the Right **Inspector** for full editing. | `lens=activity` |
| `transportation` | **Center Stream** (`Logistics` lens) + **Add-to-Day Modal** | Flights/trains/drives render as route-leg cards with live `FlightStatusBadge` in `Go` mode. | `lens=logistics` |
| `lodging` | **Center Stream** (`Logistics` lens) + **Add-to-Day Modal** | Check-in and check-out appear as timed blocks; middle nights show as a compact "Staying at…" header banner on each day (just like `dayAgenda.ts` already buckets stays). | `lens=logistics` |
| `unscheduled` | **Left Pane → `Triage Tray`** (in `Plan` mode) | Grouped with saved links and pending PDF imports. Each row gets a 1-click `+ Day N` action (assigns date immediately or opens the modal pre-filled with that item). | `phase=plan&tray=unscheduled` |
| `locations` (Places) | **Center Stream** (`Places` lens) + **Map Panel** + **Triage Tray** | Places linked to an activity/stay via `locationId` attach to that block's pin instead of duplicating clutter. Standalone visited/wishlist places appear in the `Places` lens or Triage Tray. | `lens=places&panel=map` |
| `links` (Saved links) | **Left Pane → `Triage Tray`** (`Links` section) | Replaces a buried sub-tab with an actionable queue right next to your days: 1-click `Convert to Activity / Place / Food` or `Assign to Day`. | `phase=plan&tray=links` |
| `custom` (Custom items) | **Center Stream** (`All` / `Custom` lens) + **Add-to-Day Modal** | Dated custom items appear in their day; undated custom items appear in `Essentials → Custom` or `Overview`. Custom item types remain configurable from the modal's "Manage Types" link. | `lens=custom` |

### C. Journal & Food (2 tabs → Stream Blocks + Relive Mode)

| Existing Tab (`TabId`) | New Home in Chronicle | What Changes | Legacy `?tab=` Mapping |
| :--- | :--- | :--- | :--- |
| `journal` | **Center Stream** (`Journal` lens) & **Relive Mode** | Journal entries interleave directly into each day. In `Relive` mode, entries render with full editorial typography (`Crimson Pro`) and a 1-click **AI Draft Day** button (`journalDayDraft`). Trip-wide (undated) journal notes live under `Trip Overview`. | `phase=relive&lens=journal` |
| `food-log` | **Center Stream** (`Food` lens) + **Go Mode Quick-Capture** | Meals appear chronologically with star ratings, dietary tags, and linked restaurant locations/expenses. `Nearby Food` search becomes a 1-tap button inside `Go` mode's Pocket Reference. | `lens=food` |

### D. Photos & Immich (3 tabs → Relive Photo Strips + Dedicated Gallery Drawer/Modal)

> [!IMPORTANT]
> Photos are a heavy, high-volume surface (40-item pagination, Immich smart search, album management, bulk tagging, EXIF map). Trying to cram 500+ photos into a narrow day column would ruin performance and UX.

| Existing Tab (`TabId`) | New Home in Chronicle | What Changes | Legacy `?tab=` Mapping |
| :--- | :--- | :--- | :--- |
| `photos` | **Inline Day Photo Strips** (preview of up to 6 timestamp-matched photos per day/block) **+ Full-Width "Photos & Albums" Workspace Drawer/View** (header button: `Photos (N)`) | Keeps [`TripPhotosTab`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/trip-detail/TripPhotosTab.tsx) (40-photo pagination, `Albums`, `ImmichBrowser`, `ImmichBulkImportDialog`, `PhotoActivityAutoLinkModal`, `AlbumSuggestions`, bulk delete/album assign) completely intact as a dedicated full-width trip surface, while *surfacing* day-matched photos right inside the Chronicle stream and Relive chapters. | `view=photos` |
| `photo-map` | **Map Panel → `Photos` scope** (and inside Photos workspace) | Reuses [`PhotosMapView`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/PhotosMapView.tsx) directly inside the unified Map panel's scope switcher. | `panel=map&mapScope=photos` |
| `photo-timeline` | **Relive Mode** (photos grouped by day alongside activities & journal) | Eliminates duplication—Relive mode *is* a richer photo timeline. | `phase=relive&lens=photos` |

### E. Essentials & Logistics (5 tabs → Right Context Panel `Budget` & `Essentials`)

| Existing Tab (`TabId`) | New Home in Chronicle | What Changes | Legacy `?tab=` Mapping |
| :--- | :--- | :--- | :--- |
| `budget` | **Right Context Panel → `Budget` tab** (with `Expand Full View` for full table/charts + `SettleUpPanel`) | Shows live **Day Spend** + **Trip Total vs. Budget** + **Settle-Up summary** beside the stream. Clicking `Manage All Expenses / Settle Up` opens the full [`BudgetManager`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/BudgetManager.tsx) view or modal (including `ReceiptScanButton` and `SettlementFormModal`). | `panel=budget` |
| `deadlines` | **Right Context Panel → `Essentials` tab** (and surfaced as warning chips on `Plan` mode header when urgent) | Actionable checklist of upcoming booking deadlines ([`DeadlinesManager`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/DeadlinesManager.tsx)). | `panel=essentials&section=deadlines` |
| `companions` | **Right Context Panel → `Essentials` tab** (plus trip header avatar stack) | Shows trip participants & collaborators ([`CompanionManager`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/CompanionManager.tsx), [`CollaboratorsManager`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/CollaboratorsManager.tsx)). | `panel=essentials&section=companions` |
| `emergency` | **Right Context Panel → `Essentials` tab** + **Go Mode Pocket Reference** | Always 1 tap away in `Go` mode (offline-cached emergency numbers, embassy, hospital). | `panel=essentials&section=emergency` |
| `local-norms` | **Right Context Panel → `Essentials` tab** + **Go Mode Pocket Reference** | Compact cultural tips & tipping norms alongside `PhraseBank`. | `panel=essentials&section=norms` |

---

## 3. Cross-Cutting Features That Need Rethinking

Beyond the 23 tabs, these 8 cross-cutting capabilities must be deliberately woven into the Chronicle design:

1. **Trip Header & Secondary Actions:**
   - Keep [`TripHeroHeader`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/trip-detail/TripHeroHeader.tsx) compact (with per-trip `useTripTint` color wash) so the 3-pane workspace starts above the fold.
   - Move `Edit Trip`, `Tags`, `Share`, `Duplicate`, `CSV Bulk Import`, `PDF Import`, `Print Itinerary`, and `Archive/Delete` into a clean **`⋯` Trip Menu** + dedicated `Share` and `Photos (N)` buttons in the sticky trip header.
   - Keep [`TripSeriesNav`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/TripSeriesNav.tsx) as a slim breadcrumb pill above the trip title when a trip belongs to a series.
2. **Bulk Selection & CSV Import (`BulkImportModal`, `BulkActionBar`):**
   - Add a `Select` toggle in the Stream header (in `Plan` mode) to enable multi-select checkboxes on stream blocks (bulk reschedule to another day, bulk delete, bulk category update) reusing [`useBulkSelection`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/hooks/useBulkSelection.ts) and [`BulkActionBar`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/BulkActionBar.tsx).
   - Keep [`BulkImportModal`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/BulkImportModal.tsx) (CSV import) accessible from both the `⋯` Trip Menu and the empty-state of `Plan` mode.
3. **PDF Import Flow (`PdfUploadModal`, `PdfReviewModal`, `PendingImportsPanel`):**
   - Allow uploading/dropping a PDF directly into the **Plan Triage Tray** (not just in global Inbox).
   - Pending parsed bookings for *this* trip appear at the top of the Triage Tray with a `Review & Import` button opening [`PdfReviewModal`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/PdfReviewModal.tsx).
4. **Entity Linking (`LinkPanel`, `EntityPickerModal`, `useScrollToHighlight`):**
   - Clicking any block opens it in the Right **Inspector**, which embeds [`LinkPanel`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/LinkPanel.tsx) directly.
   - Clicking a linked entity inside the Inspector smoothly jumps the stream to that block's day and selects it (no full tab switch).
5. **Mobile Navigation & True Inline Capture (`MobileBottomNav`, `CaptureSheet`):**
   - Upgrade [`CaptureSheet`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/CaptureSheet.tsx) so tapping `Log` on mobile opens the **Unified Add-to-Day Modal** directly over the current screen (pre-targeted to the active trip & today's date), saving in-place instead of redirecting to `?tab=X&action=new`.
   - On mobile inside a trip:
     - **Day Picker** becomes a compact horizontal pill or `< Day 2 · Oct 14 ▾ >` stepper in the sticky header.
     - **Lens Filters** use the **Filter Trigger Pill + 2-Column Grid Sheet + 1-Tap Reset** pattern (zero horizontal clipping).
     - **Right Context Panel** (`Map`, `Inspector`, `Budget`, `Essentials`) opens as a clean bottom sheet or segmented view switcher (`Stream` \| `Map` \| `Budget` \| `Essentials`) so nothing is buried below a 50-item scroll.
6. **Global Navigation (`Navbar.tsx` & `LibraryPage.tsx`):**
   - Optional but strongly recommended: split the 9-item `Library` catch-all into two clear mental models—**Atlas** (`Places`, `Albums`, `Food log`, `Travel stats`, `Year in review`) and **Toolkit** (`Checklists`, `People`, `Trip calendar`, `Trip series`)—or group them with clear section headers inside `Library` so top-bar count stays at 4 (`Today`, `Trips`, `Library`, `Inbox`).
   - Upgrade [`GlobalSearch`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/GlobalSearch.tsx) (`⌘K`) into a **Command Palette** supporting both search results and quick actions (`Switch to Go Mode`, `Add Activity`, `Open Budget`, `Scan Receipt`).
7. **Permissions & Public Share (`useTripEditAccess`, `PublicTripPage`):**
   - View-only collaborators see the exact same Chronicle layout with `Plan` triage, `+ Add to Day`, and Inspector edit controls cleanly hidden.
   - `Relive` mode provides a natural future upgrade path for [`PublicTripPage`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/pages/PublicTripPage.tsx) (read-only editorial story view).
8. **Print Styles & Offline PWA:**
   - Preserve all `@media print` itinerary wrappers untouched so printing continues to output clean, light-mode paper itineraries.
   - Because the Chronicle reuses existing TanStack Query keys (`['activities', id]`, `['transportation', id]`, `['lodging', id]`, `['locations', id]`, `['journal', id]`, etc.), IndexedDB offline persistence (`PersistQueryClientProvider`) works out of the box with **zero new backend endpoints required**.

---

## 4. Core Technical Primitives to Build

### 4.1 Unified Chronological Data Builder (`frontend/src/utils/dayChronicle.ts`)
Extend the proven pattern in [`dayAgenda.ts`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/utils/dayAgenda.ts) into a pure, unit-tested builder:
- **Inputs:** `activities`, `transportation`, `lodging`, `locations`, `locationLinks`, `journalEntries`, `foodLogs`, `expenses` (standalone non-booking expenses), `customItems`, `photos` (optional lightweight metadata for counts/thumbnails), `dayKey`, `resolveTimezone`.
- **Output (`ChronicleBlock[]`):** Unified discriminated union with `id`, `key`, `entityType`, `entityId`, `lens` (`logistics` \| `activity` \| `food` \| `journal` \| `places` \| `custom`), `time`, `timezone`, `allDay`, `title`, `subtitle`, `cost`, `currency`, `status`, `point` / `endPoint`, `pinNumber`, `linkedPhotoCount`, and `raw` reference.
- **Timezone Safety:** Every entity uses `useTimezoneResolver` (`entity.timezone ?? trip.timezone ?? user.timezone`) and `dayKeyInTimezone()`, strictly obeying the project's timezone rules.
- **Undated / No-Date Trips:** Trips without `startDate`/`endDate` automatically open on `Trip Overview` + `Unscheduled / Triage` so they never show a broken empty day view.

### 4.2 Phase Engine (`frontend/src/hooks/useTripPhase.ts`)
- **Auto-default rule:**
  - `TripStatus.IN_PROGRESS` (or today falls within `[startDate, endDate]`) → **`go`**
  - `TripStatus.COMPLETED` → **`relive`**
  - `TripStatus.DREAM` \| `PLANNING` \| `PLANNED` \| `CANCELLED` → **`plan`**
- **Manual override:** Stored per-trip in URL query (`?phase=plan|go|relive`) or `sessionStorage` so users can freely preview `Relive` during a trip or jump back to `Plan` to tweak tomorrow's schedule.

### 4.3 Unified "Add to Day" Modal (`frontend/src/components/chronicle/TripItemComposerModal.tsx`)
- Single accessible [`Modal`](file:///home/antigravity/dsbaciga/travel-life/frontend/src/components/Modal.tsx) wrapper with:
  - Header showing target trip + pre-selected Day (`Add to Day 2 · Tue, Oct 14`) with a quick day-change dropdown.
  - Segmented type switcher: `Activity` \| `Transport` \| `Stay` \| `Food` \| `Expense` \| `Journal` \| `Place` \| `Custom`.
  - Mounts the existing, battle-tested form bodies (refactored as form-content components where needed) so all validation, `AirportSearchInput`, `LocationSearchMap`, `CostCurrencyFields`, `useLinkedCreate`, `useAutoSaveDraft`, and `useSaveAndAddAnother` continue to work identically.
  - On save: invalidates only the relevant React Query key → stream, map pins, lens counts, and budget panel update immediately without closing/navigating away.

---

## 5. Phased Implementation Roadmap (6 Ship-Safe PRs)

Each phase is independently testable, reviewable, and deployable against `main`.

| Phase | Scope & Deliverables | Key Files Touched / Created | Risk |
| :--- | :--- | :--- | :--- |
| **Phase 0: Foundation & Opt-In Shell** | • Add `'chronicle'` option to `navigationStore`<br/>• Build & unit-test `utils/dayChronicle.ts` + `hooks/useTripPhase.ts`<br/>• Build `?tab=` → Chronicle state compatibility mapper (`utils/chronicleDeepLinks.ts`) | `store/navigationStore.ts`, `utils/dayChronicle.ts`, `utils/__tests__/dayChronicle.test.ts`, `hooks/useTripPhase.ts` | Low |
| **Phase 1: Unified Add-to-Day Modal & Inline Capture** | • Build `TripItemComposerModal` wrapping existing create forms with pre-filled day/timezone + `Save & Add Another`<br/>• Upgrade mobile `CaptureSheet` to open this modal in-place instead of navigating away | `components/chronicle/TripItemComposerModal.tsx`, `components/CaptureSheet.tsx`, existing form components (extract body props) | Medium |
| **Phase 2: 3-Pane Chronicle Layout, Phase Modes & Mobile Filters** | • Build `TripChronicleLayout` (Left Outline + Center Stream + Phase Switcher)<br/>• Build `ChronicleLensFilter` (Desktop wrap-safe pills + Mobile trigger pill & 2-col grid sheet)<br/>• Build Phase Heroes (`Plan` Triage Tray, `Go` Next-Up + Inline Capture bar, `Relive` Story Header + AI Day Draft trigger) | `components/chronicle/TripChronicleLayout.tsx`, `ChronicleOutline.tsx`, `ChronicleStream.tsx`, `ChronicleLensFilter.tsx`, `TriageTray.tsx`, `GoModeHero.tsx`, `ReliveChapterHeader.tsx`, `TripDetailPage.tsx` | Medium |
| **Phase 3: Synced Right Context Panel & Entity Inspector** | • Build `ChronicleContextPanel` (`Map` \| `Inspector` \| `Budget` \| `Essentials`)<br/>• Bi-directional highlight between stream blocks and `AgendaMap` pins<br/>• In-place editing & `LinkPanel` inside `BlockInspector` (eliminating `?tab=&edit=` jumps)<br/>• Mobile bottom-sheet / switcher for Context Panel | `components/chronicle/ChronicleContextPanel.tsx`, `BlockInspector.tsx`, `EssentialsPanel.tsx`, `BudgetSidePanel.tsx`, `AgendaMap.tsx` | Medium–High |
| **Phase 4: Special Workflows (Photos, Route Planner, Bulk/CSV)** | • Add day-matched photo preview strips in Stream/Relive + full-width `Photos & Albums` workspace drawer (`TripPhotosTab` + Immich)<br/>• Mount `RoutePlanner` mode inside Map panel<br/>• Wire `Select` mode (`BulkActionBar`) & `BulkImportModal` into Stream/Trip menu | `components/chronicle/DayPhotoStrip.tsx`, `PhotosWorkspaceDrawer.tsx`, `TripDetailPage.tsx` | Medium |
| **Phase 5: Global `⌘K` Command Palette, Nav Polish & Default Cutover** | • Upgrade `GlobalSearch` to support commands + trip actions<br/>• Group `Library` into **Atlas** vs. **Toolkit** sections<br/>• Make `'chronicle'` the default trip layout (keep legacy toggle temporarily as fallback)<br/>• Full desktop/mobile, light/dark, offline PWA, and `@media print` audit | `components/GlobalSearch.tsx`, `components/Navbar.tsx`, `pages/LibraryPage.tsx`, `store/navigationStore.ts` | Low–Medium |
| **Phase 6: Cleanup & Documentation** | • Remove deprecated legacy 23-tab chrome once Chronicle is validated in production<br/>• Update `docs/architecture/FRONTEND_ARCHITECTURE.md`, `FEATURE_MAP.md`, and `STYLE_GUIDE.md` | `TripDetailPage.tsx`, `tripDetailTabs.tsx`, `docs/architecture/*` | Low |

---

## 6. Verification & Edge-Case Checklist

Before cutting over to default in Phase 5, verify:
- **Edge cases:** Trip with no dates (`Dream`), 1-day trip, 30-day multi-timezone trip, trip with 0 items, trip with 500+ photos, view-only collaborator, offline mode (airplane mode capture + reload).
- **Accessibility & Contrast:** WCAG AA contrast in both light and dark modes (following [`STYLE_GUIDE.md`](file:///home/antigravity/dsbaciga/travel-life/docs/architecture/STYLE_GUIDE.md) rules—no opacity on light-mode text, 44px minimum touch targets on mobile, full keyboard navigation + Escape focus restoration on `TripItemComposerModal` and `BlockInspector`).
- **Automated Tests:** Unit tests for `dayChronicle.ts` (timezone bucketing, multi-night stays, sorting, pin numbering, lens filtering), `useTripPhase.ts`, `chronicleDeepLinks.ts`, and component tests for `ChronicleLensFilter` (mobile & desktop) and `TripItemComposerModal`.
- **Print Styles:** Confirm `@media print` still renders a clean light-mode itinerary with no sidebar/panel chrome leaking onto paper.

---

## Open Decisions Before Starting Phase 0

1. **Opt-in toggle vs. direct replacement:** Are you happy with adding `'chronicle'` as a layout option in `useNavigationStore` first so you can compare old vs. new live with your real trips before retiring the 23-tab view?
2. **Global `Library` grouping:** Should Phase 5 keep the 4 top-bar items (`Today`, `Trips`, `Library`, `Inbox`) with **Atlas** and **Toolkit** as grouped sections inside `Library`, or split them into 5 top-bar items?
3. **Where to start:** Would you like to kick off **Phase 0 + Phase 1** (the `dayChronicle` engine + Unified Add-to-Day Modal) first?
