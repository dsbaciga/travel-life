# Chronicle Cohesion and Usability Review

A review of the Trip Chronicle (the default trip layout since v9.0.0) against the rest of the
app: where the Chronicle itself needs work, and where older screens now need adapting to match
it. The body below is the review as written on its original date: it describes the app before the
work listed in Status, and its "Nothing here has been changed" no longer holds. Read Status first.

## Status (2026-12-04)

Most of the review has been implemented. The body below was not rewritten, so its descriptions
(file and line references, "today the Chronicle does X") are the state of v9.0.0, not of the code
now. Each item was checked against the code on this date. Section 10's order maps to the work:
steps 1 to 6 and 8 are done, step 7 is partly done.

### Done

| Review item | State |
| ----------- | ----- |
| B1 stored Sidebar on a phone | Done. The trip page falls back to Tabs below `md` (`useIsNarrowViewport`) |
| B2 "Inspect" under the phone map | Done. "Show details" under the map works on a phone |
| B3 unsaved Details edits dropped | Done for selecting another item (asks first) and for the composer (asks before closing with changes). Leaving the page is not guarded; see Remaining |
| B4 day numbers | Done. Days are numbered from the trip start (`utils/tripDayNumber.ts`); outside days are "Before the trip" / "After the trip" |
| B5 delete wording | Done (`itemNoun` in `chronicleOptions.ts`) |
| B6, B16 type lists differ | Done. Composer, Details panel and full forms read the same lists (`chronicleOptions.ts`, `lib/entityConfig.ts`) |
| B7 side panel under the floating header | Done (sticky offsets use `--trip-floating-header-h`) |
| B8 empty states naming missing tabs | Done |
| B9 failed queries look empty | Done. A failed query shows an error with "Try again" |
| B10 stale Chronicle after tab edits | Done. Timeline, Day by day and the No day yet tab call `invalidateTripItems` |
| B11 "Back to Chronicle" forgets place | Done. `day`, `item`, `view`, `place` and `phase` are in the URL and survive tab visits |
| B12 layout toggle during a full-editor visit | Done. It shows the layout on screen; choosing Chronicle returns to it |
| B13 Timeline and Day by day time zones | Done. Both bucket each item in its own zone (`timelineItemDayKey`) |
| B14 browser print | Fixed in code (Ctrl+P prints the view on screen). Not checked on paper; see Remaining |
| B15 Markdown notes | Done (stream rows and Details render Markdown) |
| 2.1 chrome before the first item | Done. Compact header, one toolbar row, layout switch in the header, Import PDF / CSV and Manage tags in the actions menu |
| 2.2 first click opens Details | Done |
| 2.3 gold budget | Done. Switches use `SegmentedControl` with a tinted active state |
| 2.4 stream rows | Done: one-line times, type icons and colours, "Also today" group, pin numbers only for mapped items, "Next up" is the next item not yet ended, one row component for Day and Trip views. The desktop day list fades at the bottom when it scrolls |
| 2.5 Details and composer | Done: Enter saves, field-level validation, composer uses `FormModal`, shared `StarRating`, `formatCurrency`, "Add to Day N" header, a More details section (time zone, end time, category, references) |
| 2.6 phone | Done: day picker with Today, sticky bulk bar. Tablets under 1024px still get the phone layout |
| 2.7 accessibility | Mostly done: `focus-ring` on Chronicle controls, `aria-expanded` on rows, tab semantics through `SegmentedControl`, star ratings with text names. Not re-audited with a screen reader |
| 3 design system | Done: workspace density written into the [Style Guide](../architecture/STYLE_GUIDE.md#workspace-density-chronicle), `SegmentedControl` (used by the Chronicle, layout toggle, Trips view switch and dashboard calendar), `.eyebrow`, `.panel`, `EmptyState`, `ui/Icon`, `btn-link-danger-sm` for Delete. The "block" wording is gone from user-facing text |
| 4 names | Done: Place, No day yet, Details, Days, Meal / Food log, Companions, Confirmation number, one builder for stay and transport rows, tab group renamed Lists. Recorded in the [word list](../guides/VOICE_AND_TONE.md#word-list). "Triage" stays as the Plan panel's name |
| 5 links into a trip | Mostly done: `utils/tripLinks.ts`, URL params, and the dashboard, search, calendar, On This Day, deadlines, Food Log, PDF import and link panel use it. Creating a trip opens it |
| 6 older views | Mostly done: dashboard Today and the Overview's day-by-day card (through `buildDayAgenda`), the No day yet tab and print read the Chronicle's day model; Timeline buckets by the same day rule; the shared trip page uses its row-title builders only (`stayRowTitle`, `transportRowTitle`); icon row actions; `TimelineEditModal.tsx` and `TripLocationsMap.tsx` deleted. Not rebuilt on the day model: the Timeline's own list and the shared page's data |
| 7 outside the trip page | Done: Settings > Account > Trip layout; the command palette offers all three layouts |
| Retire Day plan and Day by day | Done. Both tabs are gone and their code deleted (`ItineraryDayView`, `DailyView` and the `daily-view/` cards). `?tab=itinerary` and `?tab=daily` open the Chronicle, or Timeline in the Tabs and Sidebar layouts. The Overview's day-by-day card stays and opens the day in the Chronicle (Timeline in the Tabs and Sidebar layouts). Timeline stays as a tab |
| 8 documentation | Done: user guide, README, Feature Map, Frontend Architecture, Style Guide, Development Workflows and the voice word list were updated |

### Follow-up work (after the first merge)

The items the first pass left open were done in a second pass:

- Leaving the page with unsaved Details or Add to Day edits asks first, for links and for back and
  forward (`components/chronicle/useChronicleLeaveGuard.ts`, `hooks/useNavigationBlock.ts`; its
  `popstate` listener is installed in `main.tsx` so it runs before the router's).
- Add to Day sets a transport arrival day, time and zone. `TimezoneSelect` reads "Use the trip's
  time zone".
- The shared trip page groups places by city and shows meals, custom items and transport carriers.
  The public payload still carries no costs, confirmation numbers, addresses or ratings.
- Day links under Tabs and Sidebar open Timeline at that day (`?tab=timeline&day=`). The remaining
  hand-written trip links in `TripCard`, the route planner, `BudgetManager`, `CaptureSheet` and the
  Overview day cards go through `utils/tripLinks.ts`.
- Trip keyboard shortcuts (`[`, `]`, `t`, `a`, `Esc`) are registered in one shared registry
  (`hooks/useKeyboardShortcuts.ts`) and the help dialog is mounted.
- Trips, Places visited, Settings, Checklists, Companions, Albums and the trip form were moved onto
  the design system; photo details and the comparison table say Place. Android wording matches the
  web.
- The Chronicle printout was rendered to PDF and fixed: a day flows across pages, untimed items
  print under "Also today", subtitles no longer repeat the type or place.
- The places view is called Places (`?view=places`, `?tab=places`); old `cities` and `locations`
  links are rewritten.
- A shared `components/map/MapUnmountGuard.tsx` stops Leaflet's pending zoom timer from running
  after a map is removed.

### Decided

- **Shared trip pages show activity notes and place notes.** This is intended (decided
  2026-12-04). Costs, confirmation numbers, addresses, ratings and meal or custom item notes stay
  private.

### Third pass

- The inline Details panel on a phone asks before dropping edits (one `guardDetailsEdits` helper in
  `TripChronicleView.tsx`); the desktop side-tab and Days / Places switches ask too.
- Accessibility pass on the Chronicle with the browser's accessibility tree and keyboard walks:
  headings, list semantics, named regions, row state, focus return, the shortcuts dialog.
- Every `MapContainer` renders `MapUnmountGuard`; a test fails if a new map omits it.
- `LinkPanel`, `EntityDetailModal` and the PDF import notices use `utils/tripLinks.ts`.
- `PageHeader` uses the display face; the Trips page uses `PageHeader`.

### Remaining

- **Nested `<main>` on the trip page**: the app shell and `TripDetailPage` each render one.
- **In Whole trip view a second heading with the trip title** (the floating header) comes before
  the page's `h1` in the outline.
- **`LibraryBackLink.tsx` still prints a "←" glyph** instead of an icon.
- **Stay addresses are not on the shared page**, because no address is public in that payload.
  Showing them would be a product decision.
- **Not verified:** print on real paper (it was checked as PDF), a real screen reader, and the
  Android app on a device.


## How this was reviewed

The app was run locally at v9.0.0 (backend against a real PostgreSQL 16 with PostGIS, Vite
frontend) with a seeded in-progress trip: 9 calendar days, 3 cities, 14 places, flights,
trains, stays, activities, meals, expenses, journal entries, a custom item, two unscheduled
activities and two deadlines. Screens were captured with Playwright at 1440×900 and 390×844,
dark mode, plus a light-mode pass of the Chronicle. Three source audits ran alongside:
Chronicle against the style guide, older trip views against the Chronicle, and everything
outside the trip page plus the docs.

Each finding is marked:

- **Seen**: reproduced in the running app.
- **Read**: found by reading the source, not exercised in the browser.

Not covered: map tiles (the sandbox could not reach the tile server), Immich, weather and
flight-status data, the Android app on a device (source only), and print output.

## Summary

The Chronicle is a good model of a trip, and its data handling is careful (per-currency totals,
item timezones, patch-only saves). The cohesion problem is that it was built as its own island:

1. **It speaks a different visual dialect.** Dense `text-xs`, flat 1px panels, text-only type
   chips, monospace times, and its own buttons, headers, segmented controls and empty states.
   Almost none of the shared primitives (`.eyebrow`, `.card`, `.btn`, `TabGroup`, `EmptyState`,
   `FormModal`, `.place-name`, `.journal-prose`) are used. The older trip tabs are roomier and
   colour-coded by type. Moving between the two feels like changing apps.
2. **It has no address.** Day, selected item, phase and Days/Cities live in component state, so
   no link can point into it. Every search result, dashboard row and `?tab=` link therefore
   throws a Chronicle user into the "full editor".
3. **The same day is modelled several times.** Chronicle, dashboard Today, Day by day, Timeline
   and the public trip page disagree on which items a day has, what day number it is, and how
   rows are labelled.
4. **Names drifted.** Place / Location, Triage / Unscheduled / No day yet, Inspector / details,
   Food / Meal / Food log, Day / Chapter / Stream.

The recommended order of work is at the end.

## 1. Bugs found on the way

These are defects rather than cohesion issues. They are listed first because they are cheap
and some are severe.

| # | Finding | Evidence | How found |
| - | ------- | -------- | --------- |
| B1 | **A stored Sidebar layout shows an empty trip page on a phone.** Header and layout toggle render, nothing below, and neither toggle button is pressed. The content wrapper is `hidden md:flex` and the mobile tab strip sits inside it. Predates the Chronicle. | `pages/TripDetailPage.tsx:588-624`, `NavigationLayoutToggle.tsx:23` | Seen (390px, stored layout `sidebar`) |
| B2 | **"Inspect →" under the map does nothing on a phone.** It sets the desktop side-panel tab; the phone surface stays on Map, so there is no path from a map pin to its details. | `chronicle/TripChronicleView.tsx:832-838, 1595-1597` | Seen |
| B3 | **The Inspector drops unsaved edits without asking.** Edit a title, click another item: the edit is gone, no prompt. Same on day change. The composer closes on backdrop click or Esc the same way. | `chronicle/ChronicleInspector.tsx:121-131`, `chronicle/TripItemComposerModal.tsx:421-427` | Seen (Inspector), Read (composer) |
| B4 | **Day numbers disagree across the app.** For the same date the Chronicle says "Day 5 of 9" and "Add to Day 5", the dashboard says "Day 4 of 8", the trip header says "8 days", and Day by day calls Dec 1 "Day 1 of 8". The Chronicle adds a day for any item outside the trip dates (here an outbound flight leaving the evening before in its own timezone) and renumbers everything after it. | `TripChronicleView.tsx:211-229`, dashboard `utils/dayAgenda.ts` | Seen |
| B5 | **Delete copy is broken for some types.** The noun is the lowercased chip label, giving "Delete custom?", "Delete food?", "Deleted journal". | `ChronicleInspector.tsx:201-202, 442-444` | Read |
| B6 | **The composer cannot create options the Inspector can edit.** Its hard-coded lists lack the bicycle transport mode and four stay types (vacation rental, motel, bed and breakfast, friends and family). | `TripItemComposerModal.tsx:633-638, 766-772` vs `InspectorExtraFields.tsx:49, 95` | Read |
| B7 | **The sticky side panel slides under the floating trip header.** With the Inspector in edit mode and the page scrolled, the Title label and the top of its input are covered. | `TripChronicleView.tsx:1566` (`lg:top-24`) vs `FloatingTripHeader` | Seen |
| B8 | **Two empty states point at tabs that do not exist.** Places Visited says "Star locations from a trip's Locations tab"; Food Log says "Log dishes from the Food Log tab of a trip". | `pages/PlacesVisitedPage.tsx:174`, `pages/FoodLogPage.tsx:87` | Read |
| B9 | **Queries that fail look like an empty day.** Six `useQuery` calls in the Chronicle have no loading or error state, so a failed meals or expenses fetch renders as "Nothing scheduled". Cities shows the right pattern. | `TripChronicleView.tsx:177-201`; compare `cities/TripCitiesView.tsx:350-369` | Read |
| B10 | **Edits in Timeline, Day by day and the Unscheduled tab leave the Chronicle stale.** They invalidate only `['trip', id]`; the Chronicle reads the per-type queries with a 5-minute stale time, so a deleted or rescheduled item is still there on "Back to Chronicle". The manager tabs refresh correctly. | `Timeline.tsx:259-261`, `UnscheduledItems.tsx:310-312`, `pages/TripDetailPage.tsx:729-762` | Read |
| B11 | **"Back to Chronicle" forgets where you were.** Day, selected item, lens, phase and view are component state and the Chronicle unmounts during a `?tab=` visit, so every detour returns to today or Day 1. The banner holding the link is also scrolled out of view on arrival. | `TripChronicleView.tsx:143-155, 246-249`, `TripDetailPage.tsx:221-243, 546-586` | Read |
| B12 | **The layout toggle misreports during a full-editor visit.** It highlights "Chronicle" while tabs are on screen, clicking "Chronicle" does nothing, and clicking "Tabs" changes the saved layout although the banner says it is unchanged. | `NavigationLayoutToggle.tsx:31-47`, `TripDetailPage.tsx:170-177` | Read |
| B13 | **Timeline and Day by day ignore item time zones.** Both bucket by the trip zone (Day by day then shows the time in the item's zone), so an item can sit on a different day than in the Chronicle. Timeline has no user-zone fallback when the trip has no zone. | `Timeline.tsx:436-450, 920`, `daily-view/DailyView.tsx:115-124, 337-356`, `timeline/utils.ts:8-11` | Read |
| B14 | **Browser print (Ctrl+P) on the Chronicle is probably blank.** The print stylesheet hides everything but a print wrapper, which the Chronicle mounts only from its Print menu; Timeline keeps its wrapper mounted for this reason. | `index.css:876-884`, `chronicle/ChroniclePrintable.tsx:141-160` | Read, not printed |
| B15 | **Notes written in Markdown show raw in the Chronicle.** The managers edit and render notes as Markdown; the stream and Inspector print the source text. | `TripChronicleView.tsx:1518-1521`, `ChronicleInspector.tsx:818-822` | Read |
| B16 | **The full stay form offers 6 stay types, the Inspector 11.** A stay saved as Apartment in the Inspector has no matching option in the full form. | `LodgingManager.tsx:684-689` vs `InspectorExtraFields.tsx:95` | Read |

Suggested rule for B4: number days from the trip start date, and label days outside the trip
range as "Travel day" or "Before the trip" rather than shifting every number.

## 2. Chronicle usability

### 2.1 Too much chrome before the first item (Seen)

At 1440×900 the first stream item starts at about 815px: breadcrumb, a 240px hero, the layout
toggle on its own row, the phase bar on its own row, then Day / Whole trip, the Go card and the
lens filter. On a 390×844 phone the first item is at 1127px, more than a full screen down, and
the bottom nav covers the Stream / Map / Budget row on first paint.

- Collapse the hero to the compact trip header once a trip is open in the Chronicle (title,
  dates, status, a single actions menu). The floating header already has this shape.
- Put the phase switch, Day / Whole trip, Print and Add on one toolbar row.
- Move the layout toggle into the trip actions menu and Settings. It is a preference, not
  something to offer on every visit.
- The five header buttons (Manage Tags, Share, Edit trip, Import PDF, Import CSV) are large
  and not all the same size. Keep Share and Edit, move the rest into the menu, as the phone
  layout already does.

### 2.2 Clicking an item does not show it (Seen)

The side panel opens on Map, and selecting a block switches to the Inspector only when the
panel is not on Map (`TripChronicleView.tsx:462`). The first click therefore appears to do
nothing except change a caption under the map to "Synced with numbered map pin. Inspect →".
Open the Inspector on click, and keep the map visible above or beside it. A split panel
(small map on top, Inspector below) would remove the Map / Inspector choice altogether.

### 2.3 Too much gold (Seen)

One viewport holds about ten solid gold fills: active nav, layout toggle, phase, Days, a
full-width Day toggle, Map tab, map scope, the All lens, the Today pill, numbered markers, and
the real primary action "Add to Day 5". Nothing stands out. The style guide's tab pattern is a
tint with gold text, not a solid fill; using that for every switch would leave solid gold to
the primary action alone. The full-width Day / Whole trip bar in particular should shrink to a
normal segmented control.

### 2.4 Stream rows (Seen)

- **The time column breaks into three lines** ("10:00 / AM / GMT+9") in a monospace face. The
  column is 48px wide. Use the body face with `tabular-nums`, one line, and show the zone only
  when it differs from the trip's.
- **Rows repeat themselves.** "Stay" chip + "Staying: Park Hotel Tokyo"; "Expense" chip +
  "Expense · Food"; "Food" chip + "Food log"; "sightseeing · Shibuya Sky" + "Mapped" + a
  "Shibuya Sky · Tokyo" chip on one row.
- **Expenses, stays and meals read "All day"** and take a numbered marker as if they were map
  stops. They have no time and often no pin. Group them under the timed items (a "Also today"
  band) without numbers, or number only what is on the map.
- **No type colour or icon.** Every kind gets the same grey text chip, while the Timeline, Day
  by day, the composer and Cities all use the type icons and colours from `lib/entityConfig.ts`
  and `timeline/utils.ts`. This is the single largest visual difference from the rest of the
  trip UI.
- **"Next up" is the first item of the day**, not the next one (`TripChronicleView.tsx:1314`).
  At 10:15 it named the 10:00 item, which happens to be right; at 6pm it would still name it.
  `computeRouteProgress` already answers this for the dashboard route line. (Read)
- **Day view and Whole trip render the same block differently** (number badge, radius, fill,
  reference line, rating are in one and not the other).
- **The desktop day list shows 7 of 9 days** with no hint that it scrolls.

### 2.5 Inspector and composer

- The Inspector shows cost as "JPY 5,000" while the stream row beside it says "¥5,000". (Seen)
- The Inspector edit form is a `<div>`: Enter does not save. Validation is toast-only. (Read)
- The composer does not use `FormModal`, so Ctrl/Cmd+S does nothing and its button reads
  "Save & add another" against the shared "Save & Add Another". (Read)
- The composer header says "Add to Dec 4, 2026" where the button that opened it said "Add to
  Day 5". (Seen)
- The composer cannot set a time zone, end time, category or booking reference; the Inspector
  can, so a new item needs a second visit. (Read)
- Rating is three controls: "N★" buttons in the composer, a select in the Inspector, a string
  of ★ in the stream. (Read)

### 2.6 Phone

- No day list: moving from day 1 to day 9 is eight taps unless you switch to Whole trip, and
  there is no jump to today. (Seen)
- Toasts say "Set its time in the Inspector", a word the phone UI never shows ("details"). (Read)
- The bulk bar is not sticky, so Move and Delete scroll away on a long day. (Read)
- Tablets under 1024px get the phone layout.

### 2.7 Accessibility (Read)

- Side-panel tabs and the phone surface switch are `aria-pressed` buttons, not a tablist.
- No focus move or announcement when the Inspector opens; blocks have no `aria-expanded`.
- No `focus-visible` ring classes in any Chronicle file.
- The Print menu declares `role="menu"` without the keyboard behaviour.
- Ratings are a bare ★ string with no text alternative.

## 3. Chronicle against the design system

The Chronicle is clean on the hard rules: no off-ramp dark greys, no dead flat-token classes,
no `any`, no direct axios, timezones through the resolver, units through `useUnits`,
`CurrencySelect`, `useSubmitLock`, `ConfirmDialog`. Its dark-mode text links are teal, which is
what the style guide asks for. The gaps are in the shared vocabulary:

| Area | Chronicle today | Style guide / rest of app | Count |
| ---- | --------------- | ------------------------- | ----- |
| Section labels | `text-xs font-bold uppercase tracking-wider`, three recipes | `.eyebrow` (26 other files use it) | 9 |
| Times, costs, refs | `font-mono` | `tabular-nums` in the body face | 7 |
| Place names | plain sans | `.place-name` italic serif | 4 spots |
| Journal text, AI draft | `text-xs` sans | `.journal-prose` | 3 |
| Titles | sans `text-sm font-bold` in the stream, serif in the Inspector and Go card | `font-display` | stream, Cities |
| Body size | `text-xs` 121 times, plus 11 uses of 10-11px | `text-sm` / `text-base` body, `text-xs` captions | |
| Panels | flat 1px, `rounded-xl` or `rounded-2xl`, `p-3` to `p-4` | `.card` (0 uses) | |
| Buttons | about 20 hand-rolled bordered buttons in four recipes; `.btn` shrunk with `text-xs` 14 times | `.btn` variants | |
| Delete | red box, red text link, icon button | `.btn-danger` (0 uses) | 3 styles |
| Switches | five hand-built segmented controls, each with different padding, radius, track and ARIA | `TabGroup` | 5 (+3 tile variants) |
| Chips | lens chips and type chips square, place chip round | `rounded-full` | |
| Empty states | dashed box or bare paragraph | `EmptyState` (Cities uses it) | 6 |
| Loading | plain "Loading…" text | `Skeleton`, `LoadingSpinner` | 5 |
| Icons | text glyphs: `‹ ›`, `▸ ▾`, `→` on 8 links, `+` on 7 buttons, `★`, `!` | Material Symbols through `ui/Icon` | |
| Route line | stack of bordered cards | route line with typed stop markers | |

Two decisions come before any sweep:

1. **Is Chronicle density the target?** It suits a planning workspace, but the style guide
   documents none of it. Either write the compact scale into the style guide (a "workspace"
   density with its own small button, panel and label recipes) and let the older trip tabs move
   toward it, or bring the Chronicle up to the documented scale. Recommended: document a
   compact density, with `text-sm` as its body size and `text-xs` kept for captions.
2. **One segmented control.** Extract a `SegmentedControl` (tint-and-gold active state, tab
   semantics) and use it for all five Chronicle switches, the layout toggle, the dashboard
   calendar's Monthly / Yearly and the Trips page Grid / List / Kanban, which are each styled
   differently today.

Copy that breaks the voice guide (Read): "block" as a user-facing word ("No blocks match this
filter", "Show all blocks", "Select a block in the stream"); "Synced with numbered map pin";
"Live companion"; "Review your day's timeline, meals, photos, and notes in editorial order, or
generate an AI first draft"; six "Could not …" errors with no next step where the Inspector
correctly says "Couldn't … Try again."; three wordings for an empty day; Title Case in "Save to
Journal" and "Photo Map"; raw IANA zone names in labels ("Time (Asia/Tokyo)").

## 4. Names for one thing

| Concept | Names in use | Suggested |
| ------- | ------------ | --------- |
| A place | Place, Location (23 strings outside the trip page: Places Visited ×8, capture sheet, trip card tooltip, offline search, PWA download, backup, invite page), "Arrival location", "Linked items: Location (1)", "1 location" in the Timeline | Place everywhere |
| Items with no day | Triage tray, Triage (n), Unscheduled (tab, public page, Android), No day yet, Not scheduled yet, Move to no day | "No day yet" for the state; keep "Triage" only if it stays a Plan-phase panel name |
| Item details | Inspector (desktop tab, toasts), details (phone), Inspect | One word; "Details" reads plainer |
| The day list | Days, Trip days, Story chapters, Stream, Day / Whole trip | Days; drop "Story chapters" and "Chapter 5" in Relive, which relabel the same list |
| A meal | Food (chip, lens, composer), Meal (quick add, Cities), Food log (subtitle, search group, tab) | Meal for the item, Food log for the collection |
| A reference | Ref, Confirmation, Booking reference, Confirmation number | Confirmation number |
| People | People (Chronicle quick access), Companions (tab, page) | Companions |
| "Plan" | Phase "1. Plan", tab "Day plan", tab group "Plans" | Rename the tab group |
| Stay rows | "Check-in: X" / "Staying: X" (Chronicle), "Check in: X" / "Staying at X" (dashboard), "Check in — X" (public page) | One builder |
| Transport rows | "A → B" (Chronicle), "A to B" (dashboard) | One builder |

Add the chosen words to the word list in `docs/guides/VOICE_AND_TONE.md`, which has no entries
for Chronicle, Plan / Go / Relive, Triage, Inspector, city or "full editor".

## 5. Links into a trip

The Chronicle reads nothing from the URL. Only `/trips/:id` opens it; any `?tab=` flips a
Chronicle user into the old layout with a "full editor" banner (`utils/chronicleDeepLinks.ts`).

| From | Goes to today | Should go to |
| ---- | ------------- | ------------ |
| Dashboard Today rows (`DashboardPage.tsx:121`) | `?tab=activities` etc., the whole list, item not opened | Chronicle, that day, item selected |
| Every ⌘K item result (`backend/src/services/search.service.ts:37`) | `?tab=…&edit=id`, full editor | Chronicle, that day, item open |
| Place results, trip card place count, capture sheet "Location" | `?tab=places` in the old layout | Chronicle Places view, place highlighted |
| Calendar day popup (`widgets/calendar/TripPopup.tsx:196`) | `/trips/:id`, day dropped | Chronicle on the clicked day |
| On This Day photo and journal rows, Year in Review photos | `/trips/:id` | that day, or `?tab=photos&photo=id` which already exists |
| Deadlines widget | `/trips/:id` | the deadline's item or the Deadlines view |
| Food Log page row | `?tab=food-log`, no entry | the meal in the Chronicle |
| Offline search | `?tab=…&highlight=id` (online uses `edit`) | same helper as online |
| After creating a trip (`TripFormPage.tsx:336`) | the trips list | the new trip, Plan phase |

Recommended: give the Chronicle `?day=YYYY-MM-DD`, `?item=<type>-<id>`, `?view=places` and
`?phase=`; write one frontend `buildTripItemUrl()` that picks the target by stored layout; and
stop composing frontend URLs in the backend search service. This also fixes Back and reload
inside the Chronicle, which today always return to today or day 1.

## 6. Older trip views that need adapting

Seen in the Tabs layout with the same trip.

- **Type identity.** Timeline, Day by day and the manager lists use coloured, icon-led type
  chips and icon tiles; the Chronicle uses none. Carry the icons and colours into the Chronicle
  rather than removing them from the tabs.
- **Row actions.** Activities uses solid blue "Edit" and solid red "Delete" buttons on every
  card; the Unscheduled tab uses pencil and bin icons; the Chronicle uses text links. Pick one
  (icon buttons with labels, `.btn-danger` only inside the confirm).
- **Money.** "¥5,000" (Chronicle stream), "JPY 5,000" (Inspector), "USD 1180.00" (Timeline),
  "$1,180" (Day by day). Use `formatCurrency` everywhere.
- **Day numbering and membership.** See B4. Day by day and the dashboard build days with
  `buildDayAgenda` (activities, transport, stays); the Chronicle's `buildDayChronicle` adds
  custom items, meals, journal entries and expenses. For the same day the dashboard listed 5
  rows and the Chronicle 9, with different row numbers against the same map pins. Build both
  from the Chronicle model, with a lens for "what is on the map".
- **Unscheduled tab.** It lists activities, transport and stays, and says "Add dates to move
  them to their respective tabs". The Triage tray also holds custom items, meals, expenses and
  trip-level journal entries, and schedules with "+ Day N". Rebuild the tab on
  `buildUnscheduledChronicle` and reword it.
- **Headings.** "Scheduled Activities" and similar are Title Case; the voice guide and the
  Chronicle use sentence case.
- **Timeline day headers** carry "Add journal entry" and "Draft with AI" per day; the Chronicle
  has the AI day story only in Relive and journal only through the composer. Decide where a day
  note is written and offer it in one place.
- **Three print layouts.** Chronicle print uses each item's zone and includes meals, journal,
  expenses and the no-day list; Timeline print uses the trip zone and offers maps; Day by day
  prints one day with "Location" rows. Make the Chronicle printable the only one and give it
  the maps option. (Read)
- **Attention card and Trip health check** do not share state: a dismiss in one is not seen
  by the other, only the health check can restore, only the card links to the item. (Read)
- **`EntityDetailModal`** is a third detail surface: browser-zone times when the item has no
  zone, "Location" labels, and an Edit button that jumps to the full form. (Read)
- **Links panel in the Inspector** navigates to `?tab=…#id`, leaving the Chronicle to show a
  linked item that is on the same screen. (Read)
- **Phone "Log" sheet** adds to today while "Add to Day N" adds to the selected day, and its
  "Location" and "Photos" options eject a Chronicle user into the full editor. (Read)
- **Repeated entry points above the Chronicle**: Import PDF (hero and Triage tray), Share
  (hero and Relive), checklists (hero chips and Essentials), Duplicate twice in the hero.
- **Retire rather than adapt.** Day plan and Day by day show a subset of what the Chronicle
  shows, with weaker scheduling; the plan document already calls them absorbed. Keep Timeline
  only if it is fed from the Chronicle day model. `TimelineEditModal.tsx` (1,637 lines, imported
  only by its test), `TripLocationsMap.tsx` (no importer) and the `?action=print` handler are
  dead and can go now. What the older itinerary tabs have that the Chronicle lacks, and should
  gain first: Markdown notes, per-item booking deadlines, drafts and the unsaved-changes
  warning, a Refresh weather button, bulk select in Whole trip.
- **The public trip page** (`PublicTripPage.tsx`) is the furthest behind: no custom items,
  meals or stay-in-progress rows, a flat place list with no cities, "Unscheduled" as the bucket
  name, its own amber accents and none of the app's gold or display type. A shared trip does
  not look like the trip its owner sees. (Read)

## 7. Outside the trip page

- **Settings never mentions trip layouts.** The preference lives only in the on-page toggle
  and one palette action, is stored per browser, and "Chronicle" is explained nowhere. Add a
  "Trip layout" row with a one-line description of each. The palette action only toggles
  Chronicle and Tabs.
- **Keyboard shortcuts help** lists three shortcuts and does not say ⌘K also runs commands
  ("Add to today", "Go to day 3"). The Chronicle itself registers no shortcuts; previous and
  next day, add, and close details are obvious candidates.
- **Density jump.** Dashboard and Library use `.card`, `p-6`, `text-lg` headings and
  `font-display`; opening a trip from Today lands in a `text-xs` workspace.
- **An older grey dialect** remains on Places Visited, Settings, Checklists, Companions,
  Albums, the trip form and several dashboard widgets (grey-900 headings, no display face,
  gold links in dark mode where the guide now says teal).
- **Page titles disagree**: Trips uses an `h2` in the display face, `PageHeader` an `h1`
  without it.
- **Android.** Shared with web: Cities, Saved places, the "name · city" picker, Stays and
  Transport wording. Different: no Plan / Go / Relive, a "Day by day · Cities · By type ·
  Checklists · Review queue" switch instead of lenses, "Unscheduled" instead of Triage, "New
  place" instead of "Saved place". The structure is reasonable for a phone; align the names.

## 8. Documentation

Only `FEATURE_MAP.md` mentions the Chronicle.

- `docs/user-guide/README.md` tells users things that are no longer true: "Go to the
  **Locations** tab" (lines 110-134), tabs named Places, Lodging and Transportation, the
  Timeline as the chronological view, search covering four types, and every how-to starting
  "Go to the X tab". It has no section on the Chronicle or the layout switch.
- `README.md` feature list: Location Tracking, Lodging, Timeline and Day-by-Day views.
- `FRONTEND_ARCHITECTURE.md`: `navigationStore` as "tabs vs sidebar", no `chronicle/` or
  `cities/` in the tree, nothing on `tripCommandStore`, `chronicleDeepLinks` or `dayChronicle`.
- `STYLE_GUIDE.md`: no segmented control, block row, Inspector panel, chips, lens filter or
  compact scale.
- `DEVELOPMENT_WORKFLOWS.md`: "Adding a New Feature" has no step for surfacing a new item
  type in the Chronicle (day model, composer, Inspector, lens).
- `VISUAL_UX_AUDIT.md` predates the Chronicle; add a note that it covers the Tabs layout.
- `NavigationLayoutToggle.tsx:4-5` still describes a two-option, desktop-only toggle.

## 9. Worth copying from the Chronicle

- `PlacePicker`: a complete ARIA combobox, a good reference for other pickers.
- Cities view states: `role="status"` loading, `role="alert"` error with "Try again", shared
  `EmptyState`.
- Patch-only saves and the seed/form split in the Inspector, which survive background refetch.
- Per-currency totals (`sumByCurrency`); nothing is summed across currencies.
- Sticky day headers that read the floating header's height from a CSS variable. (The side
  panel should do the same; see B7.)
- Inspector, PlacePicker and Cities copy, which follows the voice guide closely.

## 10. Suggested order

1. **Bugs**: B1, B2, B3, B5, B6, B7, B8, B10, B12, B15, B16. Small and independent. Confirm
   B14 by printing.
2. **Day model**: fix day numbering (B4) and time zones (B13), and build dashboard Today, Day by day, the
   Unscheduled tab and the public page from the Chronicle's day model, with one set of row
   labels.
3. **Addressable Chronicle**: URL params, one link helper, repoint the links in section 5.
   This also fixes B11.
4. **Chrome and first click**: compact header, single toolbar, Inspector opens on click, gold
   reserved for the primary action.
5. **Shared vocabulary**: decide the compact density and write it into the style guide; add
   `SegmentedControl`; move the Chronicle to `.eyebrow`, `tabular-nums`, `.place-name`,
   `.journal-prose`, `EmptyState`, `FormModal`, type icons and colours, `ui/Icon` glyphs.
6. **Names**: settle section 4, sweep "Location" to "Place", update the word list.
7. **Older tabs**: retire Day plan and Day by day, delete the dead code, then row actions,
   money formatting and sentence-case headings on what remains.
8. **Settings, shortcuts, docs**: layout row in Settings, shortcuts help, user guide rewrite.
