# Changelog

All notable changes to Travel Life are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## How this file is used

- Version headings must be exactly `## [X.Y.Z] - YYYY-MM-DD` (no `v` prefix). The
  release workflow (`.github/workflows/release.yml`) extracts the section matching the
  pushed tag and uses it as the GitHub Release body.
- Add entries under `## [Unreleased]` as you work. `release.ps1` / `release.sh` promote
  that section to the new version heading during a release.
- A missing or empty section is tolerated by CI - the release body falls back to a
  generic note rather than failing the workflow.

## [Unreleased]

## [9.3.2] - 2027-01-01

### Changed

- **The browser tab icon is now the Travel Life logo.** It is the gold symbol from the top of the app, without the orange tile, and it suits light and dark browser themes.
- **The logo is a slightly yellower gold** in the web app, the Chrome extension and the phone app. The new icon on your phone comes with this release's Android APK.

### Fixed

- **The side columns of a trip scroll on their own.** With the mouse over the side panel or the day list, scrolling moves that column first instead of the middle of the page.
- **Choosing a place for an item is more reliable.** Scrolling through the search results no longer closes the list, and Enter picks the first result instead of throwing the search away. If you type a name and move on without choosing a place, the text stays and a note says nothing is linked yet.
- **Places you pick for transport fill in the From and To names** when those are still blank, including places you just added.
- **Trains, cars and other transport with only one place now show on the whole trip map.** A leg used to need both a From place and a To place to get a marker there. The map also moves to fit when you add a place.
- **The Expand button above the trip map is no longer cut off** when the side panel is narrow.

### Upgrade notes

- **Install the new Android APK** from this release if you want the new icon on your phone. Nothing else in the phone app changed.
- **Nothing else to do.** There are no database migrations and no new settings since v9.3.1. Coming from an older version, follow the upgrade notes for each version in between first.

## [9.3.1] - 2026-12-31

### Changed

- **A car rental you import is now a pick-up and a drop-off.** Each is its own activity with its own place, time and time zone, so the rental no longer shows as a drive between the two. Check and edit both before you add them; details the booking leaves out show as empty fields. The rental company and confirmation number are on both, and the cost is on the pick-up, so your budget counts it once, under transportation. A cost or time we can't read goes in the notes, so you can still add the booking. Rentals you already imported stay as they are.
- **A copied trip keeps the budget category of each booking's cost.** Costs you had moved to another category used to go back to the default in the copy.

### Fixed

- **Imported bookings show up for review in the phone app again.** The review list on the trip screen was always empty. It now lists each booking by name, accepting one adds it to the trip you are looking at, and if that doesn't work the app tells you why.
- **Activities on the last day of a trip are no longer flagged as outside the trip dates.** The trip health check now goes by the calendar day where the activity happens, so evening activities also count toward the right day when it looks for days with nothing planned.
- **Late check-ins no longer show a night as missing lodging.** The trip health check counts nights by the local date of the stay.
- **A trip is no longer marked Completed during its last evening.** Trips now start and end by the date where the trip is, and statuses update every hour instead of once a day.

### Upgrade notes

- **Deploy both images.** The car rental import needs the new backend and the new review screen.
- **Install the new Android APK** from this release to review imported bookings on your phone.
- **Nothing else to do.** There are no database migrations and no new settings since v9.3.0. Coming from an older version, follow the upgrade notes for each version in between first.

## [9.3.0] - 2026-12-28

### Added

- **Hide costs if you don't use them.** Turn off "Show costs and budget" in Settings, under Account, and the web app no longer shows you the Budget tab, expenses, or what bookings cost, and no longer asks for a cost when you add something. It changes only your own view: nothing is deleted, and people you share trips with still see costs.

### Changed

- **The trip form is grouped into sections:** Basics, Details and Planning defaults.
- **The phone menu bar is easier to read.** The page you are on is highlighted, and Log stands out in the middle.
- **Messages that pop up match light or dark mode.**
- **Fonts come from your own server.** The app no longer loads them from Google.
- **A trip that is still loading shows its outline** instead of a spinner. If the trip can't be found, there is a button back to your trips.

### Fixed

- **The day map pins where each trip leg ends, not just where it starts.** The last flight of the day now ends at a pin for its arrival airport. The dashed line to your next stop starts from there too. Legs that end at the same place share one pin with all their numbers.
- **The Home map leaves out places marked "Exclude from map" under Today and This trip.** Their pins and the travel lines to them no longer show there. All trips still includes them.
- **You can pick photos for an album with the keyboard,** and screen readers say which ones are selected.
- **Confirmation buttons are easier to read in dark mode.**

### Upgrade notes

- **Back up the database before deploying.** This release adds one migration, `20261228010000_add_show_budget_preference`. It adds one column to user preferences and changes nothing else. The backend applies it as soon as the new image starts.
- **Deploy both images.** The new "Show costs and budget" setting needs the new backend.
- **No new settings to add to your server.**

## [9.2.2] - 2026-12-28

### Added

- **Save links from your browser.** A Chrome extension saves the page or link you are looking at to your inbox, or to one trip that stays selected until you change it. Connect a browser in Settings, under Integrations. Changing your password disconnects every browser.

### Changed

- **The app opens faster, most of all on a phone or a slow connection.** The first page downloads about 40% less. Maps, the text editor and the CSV importer now load when you need them, and less has to be downloaded again after an update.

### Upgrade notes

- **Back up the database before deploying.** This release adds one migration, `20261228000000_add_browser_extension_connections`. It creates one new table and changes nothing else. The backend applies it as soon as the new image starts.
- **Deploy both images.** The browser extension needs the new backend, and you connect it from the new Settings page.
- **Install the extension yourself.** It is not in the Chrome Web Store. Download this release's source code, unzip it, and load the `extension` folder in Chrome 123 or newer. The steps are in `extension/README.md`.
- **No new settings.**

## [9.2.1] - 2026-12-27

### Added

- **Switch between light and dark from any page.** The choice is in the menu under your name, and in the phone menu. It used to be only in Settings.
- **Library shows what is in it.** Your newest photos and places are at the top, and each card has a count: places visited, albums, meals, checklist progress, companions, and the next trip on your calendar.

### Changed

- **Trip cards are calmer.** Edit, Archive and Delete are now in a menu in the corner of the cover instead of three buttons on every card. Trips without a cover photo get a contour pattern.
- **The trip header shows your cover photo properly.** The photo was so faint it was hard to make out. It is now at full strength behind the title.
- **The filters on My trips fit on one line.** The archived trips switch moved into Filters. On a phone, status, type and sort are in Filters too, so your trips start higher up the page. Trip series and Compare trips are now just above the list.
- **A new trip asks for its dates straight away.** Start and end dates sit under the title instead of in a closed section.
- **The trip toolbar is easier to read.** Days, Places, Photos, Budget and Essentials are underlined so they stand apart from the other switches. On a phone they come first. The list of days shows the day of the week instead of the year.
- **Plan, Go and Relive are now one small menu on the trip page.** The view follows your trip's dates, so there is one less row of switches to think about. Pick another from the menu if you want it. It is highlighted while you are off the automatic one.
- **Essentials shows one section at a time.** Checklists, Deadlines, Links, Companions, Emergency and Local norms are tabs instead of one long page. A form you have started is still there when you come back to its tab.
- **Companion cards are simpler.** Click a card to open the person's page. Email and phone show straight away, and Edit, Delete and their trips are in the corner menu.
- **Settings save as you change them.** Timezone, home currency, dietary preferences, activity categories and trip types no longer have Save buttons. If a change can't be saved, it goes back to what it was and tells you.
- **Settings are easier to scan.** Titles are on the left and controls on the right on a wide screen, and Appearance comes first.
- **Spending by category shows each category's share** as a bar on the Budget page.
- **The Inbox takes up less room.** Saving a link is one row, and each saved link has its trip picker beside it.
- **Map pins and groups are gold everywhere.** Some maps still used blue pins and green circles.
- **Cards have a thinner, quieter border across the app.** Only cards you can click react when you point at them.
- **Settings sections are in a list on the left on a wide screen,** grouped into Profile, Travel data, Connections, and System & storage. Phones keep the tabs across the top.
- **Light mode has a warmer background, and links and highlights are gold everywhere in dark mode.** Some were teal or blue. Secondary text is also a little darker in light mode, so it is easier to read.
- **Buttons, cards and the search box are lighter.** They have thinner borders and smaller shadows, and no longer jump when you point at them. Page titles are larger.
- **Home is easier to scan.** Your inbox, deadlines and expiring documents sit together, and your stats and trips have their own heading below them.

### Fixed

- **A photo opened from the photo map now shows over the map.** Clicking a photo on the trip's photo map opened it behind the map, so only the edges were visible.
- **Sync conflicts can be resolved again.** Choosing a conflict opened "Choose which version to keep" behind the conflicts panel, where it could not be clicked.
- **The links window opens full size from a saved link.** On the trip's Essentials view it was squeezed into the link's card, with the next card covering its Close button.
- **Linked items open over the photo.** Choosing a linked item in the photo viewer opened its details behind the photo. Escape now closes the details first, then the photo.
- **Opening a linked item from a photo closes the photo.** The page changed underneath while the photo stayed on top.
- **The links window stays visible in the photo viewer.** It faded out with the photo's controls after a few seconds, and the viewer's shortcut keys no longer react while it is open.
- **Receipts and links opened from a trip's Details cover the whole page.** The top bar stayed on top and hid the receipt's Close button. Escape on a receipt no longer closes the window behind it as well.
- **The offline banner no longer covers the "Add to trip" window.**
- **The Days view no longer shifts after you schedule, move or delete an item.** A hidden heading appeared for a moment and moved the page as you pressed the next button.
- **Saving your timezone no longer saves unfinished category edits,** and the other way round. If Settings can't load, you now see a message and a Try again button instead of empty lists.
- **Amounts show their cents in full.** $45.90 used to appear as $45.9.
- **The calendar icon in date fields shows up in dark mode.** It was black on a dark background.

### Upgrade notes

- **Deploy both images.** The new Library page gets its counts, photos and places from the new backend.
- **Nothing else to do.** There are no database migrations and no new settings, so you can go back to v9.2.0 by deploying its images.

## [9.2.0] - 2026-12-14

### Added

- **Back up to your own Google Drive.** Connect Google Drive in Settings → Backup and restore, then save a backup whenever you like or have one made every day or week at an hour you choose. The newest 10 automatic backups are kept (you can change the number), and backups you make yourself are never deleted for you. Download, delete or restore them from the same page. If Google access runs out, you get a notification and a reminder to reconnect. Backups are not encrypted and do not include photo files.
- **Optional Google Photos integration.** Connect your own Google Cloud OAuth credentials in Settings → Integrations → Google account (one sign-in covers Photos and Drive; the redirect URI ends in `/api/google-auth/callback`), pick photos in the Google Photos Picker from any trip's photo uploader, and save permanent local copies. They behave like photos you upload yourself, so they work in albums, covers, shared trips, backups and offline. Large selections import in small groups with progress, and if some fail you can retry just those. Photos already in the trip are marked.
- **Optional Google Maps integration.** Add your own Google Maps API key in Settings → Integrations (stored encrypted on the server and never sent to the browser) and independently enable Google Maps for interactive map tiles (Roadmap, Satellite, Terrain, Hybrid, plus dark mode), place search and geocoding (Places API New + Geocoding API), and driving/cycling/walking routes (Routes API v2) with automatic fallback to OpenStreetMap, Nominatim and OpenRouteService. Nothing changes until you turn it on: place search still goes straight to OpenStreetMap. Backups do not contain the key, so restoring onto an account without one switches back to the defaults.
- **Import places from Google Maps.** Upload Google Takeout `Saved Places.json` or saved list `.csv` files (with preview, progress and duplicate detection, and a count of places saved without a location) or paste a Google Maps / `maps.app.goo.gl` link directly from a trip's Places view.
- **Trips have their own currency.** Set "Trip currency" when you add or edit a trip, and new costs on it start in that currency. Totals stay in your home currency, and your budget keeps the currency you entered it in. The Budget page shows the currency and links to the setting.
- **The Android app uses the trip currency, with a picker to change it.** Receipts and new costs start in the trip's currency, even offline. Tap the currency to choose another: the likely ones come first, then the full list with a search. Needs the new APK.

### Changed

- **Google road routing uses the trip owner's settings.** Whether a trip is routed with Google or OpenRouteService, and which key pays for it, follows the person who owns the trip, not whoever is looking at it. If Google fails, saved OpenRouteService routes and then OpenRouteService itself are tried before a straight-line estimate, and a Google key that keeps failing is paused for a few minutes.
- **Saving a place starts with the map search.** The name now sits below the map, and picking a search result or a spot on the map fills it in. You can still change it. Pressing Enter in the search box no longer tries to save the place.
- **Booking deadlines have their own card in Plan.** They were at the bottom of the Triage tray. Go now shows a deadline only when it is due within two days, such as online check-in for your flight home.
- **The "Map to" button in the Android app now says "Directions".** It matches the website and the rest of the app. On a journey it says "Directions to destination".
- **Dietary needs and allergies are shown in words.** The icons did not match what they stood for, and on a phone nothing said what they meant. Trip items, companions and settings now say "Nut-Free", "Vegan" and so on, and an item's details list all of them.
- **The trip header shows the cover photo once.** The photo already fills the background, so the small copy beside the title is gone and the title has more room.
- **Maps in the printed trip fill the width of the page.** The coordinates and the "Open in Maps" link under each map are gone, since neither helps on paper.
- **Refresh weather sits next to the weather.** It is now a small button beside the day's forecast, instead of on the Essentials page and the Checklists panel, where no weather was shown.
- **"Scan Receipt" is now "Upload receipt".** It opens your files, not the camera. On phones where it went straight to the camera, you can now also pick a photo you already have.

### Fixed

- **Uploading a DNG (raw) photo no longer risks crashing the server.** Reading the photo's date and location failed on the version of Node the server image uses, and could stop the server shortly after. DNG photos now keep their date and location again.
- **Corrections to a scanned receipt stay put in the Android app.** A better reading from the server, a few seconds later, could overwrite an amount or description you had already fixed. Needs the new APK.
- **The Android app picks up a changed timezone or home currency by itself.** It used to keep the ones from when you signed in.
- **The Android app connects to a server on your home network without https.** The released app could not reach any `http://` address, even a local one like `http://192.168.1.5:5000`. It now can, and it still refuses plain http to a server on the internet. Needs the new APK.
- **Cities count their places.** In Places, a city with only saved places said "0 items" above the list. It now says how many places it has, then how many items and photos when there are any.
- **Your home currency is remembered after a page reload.** Quick entry went back to US dollars until you saved the setting again.
- **The Directions menu stays on screen.** On a phone, opening directions between two items could push the menu off the left edge. It now stays inside the screen and opens upward when there is no room above the bottom tabs.
- **Details of an imported file open.** Clicking a PDF import under "Linked items" showed an error. It now shows the file name, when it was imported and its size, with a button to open the original.
- **Your own OpenRouteService key is used.** A key saved in Settings > Integrations was stored but never read, so road distances only worked with a key set on the server. Trips you own now use your key first, then the server's.
- **Road distances older than 30 days are looked up once, not every time.** A refreshed route kept its old date, so each visit to the trip asked OpenRouteService again and used up the daily limit.
- **A past day's weather keeps its real high and low.** When the weather history had nothing yet, a stored forecast could be replaced by a single reading, which showed the same high and low. The forecast now stays until the history catches up.
- **A day that just ended no longer shows the next day's weather.** In places ahead of UTC, such as Tokyo just after midnight, the new day's forecast could replace the weather of the day before. That day now uses the weather history, or keeps what was saved.
- **Sunrise and sunset stay for Samoa, Tonga and the Line Islands.** Saved times there were wrongly discarded when the weather refreshed.
- **Road distances use the server key when your own key is refused.** If the OpenRouteService key in Settings is invalid, expired or out of requests, routes are looked up once more with the server's key before falling back to straight lines.
- **Dragging a check-out card changes only the check-out.** The stay used to move whole, check-in included. Drop it on an earlier day to shorten the stay or a later day to extend it. If that would put check-out before check-in, nothing is saved and you see why.
- **Typed quick entry means your today.** "Today" and "tomorrow" in the search box now use the open trip's timezone, or yours, instead of the UTC date.

### Removed

- **The `IMMICH_API_URL` and `IMMICH_API_KEY` server settings.** They never did anything. Immich is set up per person in Settings > Integrations, so nobody's photos are shared with every account. You can delete both from your env file.

### Upgrade notes

- **Back up the database before deploying.** This release adds three migrations: `20261213000000_add_trip_default_currency`, `20261213010000_add_google_integrations` and `20261213020000_add_google_drive_backups`. The backend applies them as soon as the new image starts. To go back to v9.1.2 afterwards, restore that backup.
- **Deploy both images.** Google Drive backups and restores can take several minutes, and the new frontend image has the nginx settings that allow it.
- **Google features are off until you set them up.** For Google Photos and Google Drive, add `<BASE_URL>/api/google-auth/callback` as a redirect URI on your Google Cloud OAuth client. The setup steps are in Settings → Integrations → Google account.
- **Install the new Android APK** from this release for the trip currency picker, the receipt fix and http on your home network.
- **One new optional setting:** `IMPORT_BATCH_RATE_LIMIT_MAX`, with `IMPORT_BATCH_RATE_LIMIT_WINDOW_MS`, limits place and photo imports. Both have defaults. `IMMICH_API_URL` and `IMMICH_API_KEY` are gone and can be deleted.

## [9.1.2] - 2026-12-13

### Added

- **Sunrise, golden hour and sunset in the Chronicle.** Each day with weather shows them in order among your plans, in the local time of the place. Outdoor stops that start around sunset or run on after it are marked "After sunset".
- **Route replay.** Play your trip stop by stop on the map, with a photo for each day. It is in the Chronicle's whole-trip map and on shared trip pages, where it uses only what the share page already shows.
- **A page for each travel companion.** Open one from Companions to see the trips you share, the places, meals and photos from them, and how many days you have spent together. "Plan a trip together" starts a new trip with that companion already added.
- **A Board view for the trip, on a wide screen.** The trip page offers **Day | Board | Whole trip**. The Board lays the days out side by side, each with its date, city, weather, overlap count and how full it is, and a **No day yet** column stays pinned on the left. People who can edit the trip drag items to another day, or onto **No day yet** to take them off their day, with Undo. Activities, custom items and travel can go there; stays, meals, journal entries and expenses cannot. Moving a booking can offer to shift the later items, as in the Day view. Click a card to open its details over the board. Cards show the time zone when it differs from the trip's, and home time when that is on. The day shortcuts and "Go to day" scroll the board, and Print from the Board prints the whole trip.

### Changed

- **Trip time and home time each get their own line in the Android app.** On Home, the two clocks no longer run together and wrap mid-phrase. The Trips button and the settings icon beside them now line up.

### Fixed

- **Forecasts land on the right day.** After midday UTC, a trip day could show the previous day's forecast. Days too far ahead for a forecast no longer store another day's sunrise and sunset.
- **The day list in the Day view shows overlap dots.** A day with items that overlap gets the same dot it has in the Board.
- **Escape in the Links panel closes only that panel.** It no longer also closes the details behind it.
- **Place search says when it fails.** When a search could not run, the map search, route stops and place picker showed nothing or a misleading "No places match". Now you see a short message asking you to try again, and "No places match" only appears after a search that really found nothing.
- **Adding photos to an album no longer claims the photos are all in it when they could not load.** The dialog shows the error with a Try again button.
- **Dismissing a photo suggestion tells you when it did not stick.** If the browser could not save the dismissal, the suggestion stays on screen with a message instead of coming back later.
- **Deleting the last album on a page no longer leaves an empty page.** When a list of albums or photos shrinks and the page you were on is gone, you see the last page that still has something on it.

### Upgrade notes

- **No migrations and no new settings since v9.1.1.** Coming from an older version, follow the upgrade notes for each version in between first.

## [9.1.1] - 2026-12-12

### Added

- **Travel cards show when you arrive.** Each leg in the Chronicle shows its arrival time on the local clock, and the date when it runs past midnight. Details and printouts show the same.

### Fixed

- **Taps near the top of Settings no longer change the map style.** On a touch screen, tapping Back to Home or a section tab switched "Custom map style" instead. The same cause could affect other pages with an on/off switch, such as a trip map with a recorded route; it is fixed for all of them.
- **The Add button in the whole-trip view no longer names the last day you looked at.** It says "Add to trip", and the form starts on today during the trip, or on the first day otherwise. You can change the day in the form.
- **"Add to day 3" and "Go to day 3" in search open the right day.** When a trip had something dated before it starts, search counted that day as Day 1. "Add to today" now opens Day 1 when today is outside the trip.
- **Buttons in Details stay inside the card on a phone.** Edit, Directions and Links wrap onto a second line when they do not fit.

### Upgrade notes

- **Check "Custom map style" in Settings.** On v9.0.4 to v9.1.0, taps on a touch screen may have switched it without you noticing.
- **No migrations and no new settings since v9.1.0.** Coming from an older version, follow the 9.1.0 upgrade notes first.

## [9.1.0] - 2026-12-12

### Added

- **Travel time and free time between items.** Between two timed items of a day, one quiet line shows the walk or drive ("12 min walk · 40 min spare"), warns when the connection is tight or does not fit, and shows open stretches from 45 minutes ("1 h free"). Travel times are fetched for days near the screen, with a per-user limit (`TRAVEL_TIMES_RATE_LIMIT_MAX`). When both stops have a location, a Directions button on the same line opens your maps app from the first stop to the next. Hops of 1.5 km or less are walked; the rest are driven, with a straight-line estimate when no route is available.
- **Closing-time notes and a rain hint.** An activity planned when the place is closed gets a note on its row and in Details, worked from the place's opening hours. In Plan, a dismissible hint points at outdoor items on a day with rain in the forecast. If a rainy-day backup (Plan B) can be swapped in for that day, only the swap offer shows.
- **Ideas for free time.** A gap of an hour or more between two located items offers "Ideas nearby" while you plan or travel: places saved on the trip that nothing uses, links waiting in the Inbox, meals worth ordering again in the same city, and food nearby. One tap adds the idea to the day. Only people who can edit the trip see it, and it leaves out the travel time.
- **The trip composer reads more from what you type.** Times in a title ("Dinner 7:30", "Museum 10:30-12") fill in the time, an end time is suggested from the kind of activity, and a meal can become a reservation with its confirmation number up front.
- **Add anything.** One sheet takes a file, a photo, a link or pasted text, shows what it recognised and sends nothing until you confirm. Drop or paste anywhere in the app to open it, share to Travel Life from your phone (the installed web app is offered as a share target), or use the Log button in the top bar on a wide screen (the same Log sheet the phone has). The command palette opens it too.
- **Now-Line on today.** In Go, a "Now" line sits between what is done and what is next on today's list, finished items fade a little, and quick buttons add an expense, a meal or a note on the spot (for people who can edit the trip).
- **Day pacing.** In Plan, each day shows how full it is (relaxed, balanced or packed) from its stops, scheduled hours and distance. The day list also shows each day's city, weather and a dot when items overlap.
- **Rainy-day backups.** On an activity, pick an unscheduled activity as its backup. When rain is forecast for that day, a banner offers to swap the backup in, with Undo.
- **Drag to another day.** On a wide screen in Plan, drag an item, or something from the "No day yet" tray, onto a day in the day list. After moving an item, you can offer to shift the later items by the same amount.
- **Quick log.** The Log sheet and the command palette take a short note ("ramen ¥1400 today", "flight NH106 day 2 10:30am", "dinner 8:30") and open the form filled in; a pasted link is saved to the trip or the Inbox. A note it cannot read offline goes to your AI model if one is set up. Times follow the same rules as the trip form, so "dinner 8:30" is 8:30 in the evening.
- **Bulk assign in the Inbox.** Select several saved links and put them on a trip in one step. An empty Inbox now says how to fill it.
- **Import bookings from screenshots and pasted text**, not only PDFs. Everything read from one import is reviewed together on one screen, with "Add all", and a booking can start a new trip when you have none that fits; its destination is suggested from the legs and stays.
- **Your recorded route on the map.** The Chronicle map draws the route you recorded, and a "From your route" card in Relive lists the stops it found and offers to save them as places. Only your own route is used and it is never shown to other people.
- **The trip story.** Each day gets an editable draft written from what you logged, the trip gets an introduction, and "Read the trip story" opens a story page. A trip you share publicly also has a public story page at its share link.
- **Wrap up this trip.** A guided, skippable flow, offered on Home for trips that ended in the last 30 days and in the Relive panel, takes you through photos, albums, place ratings, settling up, checklists and finishing.
- **Place ratings.** Rate a place 1 to 5 stars. The rating is visible to everyone on the trip and never on the public share page. It is carried over when a trip is duplicated or restored from a backup (migration `20261211000000_add_location_rating`).
- **A "Get started" checklist on Home** for new users: create a trip, add a booking, import one, save a link. It ticks itself from your real data and can be dismissed.
- **Previews for shared links.** A link to a public trip shows its title, dates and cover photo in chat apps. Only link-preview crawlers get this page (needs the updated nginx config, which ships in the frontend image).
- **Trip invitations are now emailed** when a mail server is set up, with a link that takes the person through sign-in or sign-up to the trip. The link only works for the invited address. Sending is limited per person and per address (`TRIP_INVITATION_RATE_LIMIT_MAX`, `TRIP_INVITATION_RATE_LIMIT_WINDOW_MS`, `TRIP_INVITATION_EMAIL_COOLDOWN_MS`), and the inviter is told whether an email went out. When sign-up is closed on the server, the invitation page tells someone without an account to ask for an account invitation (or to sign in with single sign-on, when that creates accounts).

### Changed

- **Share trip has both kinds of sharing in one place:** the people on the trip and the public link (create, copy, replace, turn off). The trip edit form now points there.
- **The public trip page** no longer shows highlights twice, explains a link that has stopped working, and links to the story.
- **"Share trip story" is now "Share trip"** in the Relive panel; it opens the sharing dialog, and the story has its own "Read the trip story" button.
- **The Inbox lives at `/inbox`.** The old `/saved-links` address still works and sends you there.
- **"Import PDF" on the trip page is now "Import booking"** and opens the Add anything sheet with the trip picked, so it takes screenshots and pasted text too. Only the trip owner sees it.
- **Signing in takes you back to the page you opened**, not to Home.
- **Booking wording in the top bar and search.** The Inbox spinner reads "Reading a booking", and search says "saved links and bookings", since an import can be a PDF, a photo or pasted text.

### Fixed

- **The AI trip summary needed only view access.** It writes the trip introduction, so it now needs edit access like the rest of the story.
- **The public invitation lookup returned too much.** It no longer includes the invitation token, the trip description or the email address of the person who invited you.
- **Account invitation emails no longer carry text the sender typed.** The email names the inviter with anything link-shaped removed, leaves out their email address, and says only that there is a message; the message itself is now read on the invitation page, as plain text, and only while the invitation is still valid.
- **A trip id sent with an import is now checked.** An import can only be pointed at a trip you own.
- **Sign-in and sign-up no longer reload while you type.** The first visit on a device reloaded the page once, which could clear a half-filled form.
- **An invitation on Home shows the right dates.** West of UTC they were a day early.
- **Printed maps work without a CARTO key.** They fall back to OpenStreetMap like the other maps, instead of showing "API KEY REQUIRED".

### Upgrade notes

- **Back up the database before deploying.** This release adds one migration, `20261211000000_add_location_rating`, which adds a nullable `locations.rating` column and changes nothing existing. `npx prisma migrate deploy` applies it.
- **Trip invitations now send real email** if a mail server is set up. Before this release they only showed up in the app.
- **Deploy both images.** Link previews and sharing from a phone need the nginx config in the new frontend image.
- **New optional settings:** `TRAVEL_TIMES_RATE_LIMIT_MAX` and the three `TRIP_INVITATION_*` limits. All have defaults.

## [9.0.6] - 2026-12-07

### Fixed

- **The Settings section tabs are readable on a phone again.** The seven tabs were squeezed into the width of the screen and their labels ran over each other. They now keep their full width and the row scrolls sideways, fading at the edge where there are more.
- **The trip header no longer crowds or cuts off its text on a phone.** The status, dates and "Trip details" now have a row of their own under the title instead of being squeezed beside the Share and Edit buttons, and a long title wraps onto a second line instead of being cut to a few letters.
- **Maps print again.** "Print with maps" asked an outside map service for each day's map, and that service has shut down, so every map came out as a broken image. The maps are now drawn in the app from the same map tiles as the rest of Travel Life, and a day with stops far apart zooms out far enough to show every pin.
- **The Pocket reference shows weather for the day you are looking at.** It only ever showed today's weather, so on a trip that is over or has not started there was a "Refresh weather" link and nothing else. It now shows the weather for the day on screen, and says "None for Day 3" when there is none.

### Added

- **Weather for trips you have already taken.** Days that are over now get their weather from Open-Meteo's historical archive, which needs no API key, so a past trip shows each day's real high, low, conditions, rain, wind, sunrise and sunset. Open a past trip and choose "Refresh weather" to fetch it. The server sends Open-Meteo only the place's coordinates and the date. Forecasts for today and ahead still come from OpenWeatherMap.

### Changed

- **A trip's cover photo now also sits behind its header**, faded so the title and dates stay easy to read.
- **Emergency numbers now appear only on the Emergency card.** Local norms used to repeat them; it now covers plugs and power, tap water, driving and tipping.

## [9.0.5] - 2026-12-06

### Fixed

- **A trip with many Immich photos no longer locks you out with "Too many requests".** Photo thumbnails loaded through the server counted against the same request limit as everything else, so a photo-heavy trip could use it up and the rest of the page (places, cities, saves) stopped loading for several minutes. Thumbnails and full-size Immich photos now have their own, larger limit, and the app no longer repeats a request the server has just refused for being over the limit.

## [9.0.4] - 2026-12-05

### Added

- **Photos, Budget and Essentials open inside the trip page.** A switch at the top of the trip page offers **Days**, **Places**, **Photos**, **Budget** and **Essentials** (on a phone it also has the phase panel and the map, and scrolls sideways to show the one you are on). Photos is the full photo workspace, and its label shows how many photos the trip has. Budget is the full budget, expenses and settle-up. Essentials puts your checklists (every list, with tick boxes), deadlines, links, companions, emergency card and local norms on one page, with a jump list; links such as "Emergency card" open that section. Photos, Budget and Essentials use the full width, and Add to Day stays on Days and Places. Each view has its own link, so you can bookmark or share it.
- **Show home time.** When some times on a trip are in another zone than your own, a **Show home time** button appears in the toolbar. Turn it on and each time also shows on your home clock, in the day list and the whole-trip view. It is remembered for you.
- **Print with maps.** The **Print** menu now has **This day with maps** and **Whole trip with maps**, which add a small map of each day's places. The print dialog opens once the maps have loaded.
- **Refresh weather.** **Refresh weather** sits next to today's weather in the Go phase's Pocket reference, in the Checklists side panel and at the top of the Essentials view.
- **Countdown, next bookings and local time.** The Plan phase shows how long until your trip starts and your next three bookings (choose one to open it on its day). The Go phase shows the time at your destination next to the time at home.
- **A Custom filter** in the filter row shows only your custom items. The whole-trip view keeps its filter in the address (`?lens=journal`), so you can bookmark or share it.
- **Your trip's cover photo shows in the trip header.** A small thumbnail sits beside the trip name, and the full photo is at the top of **Trip details**.
- **Items with no day yet are on screen in every phase, and you can put them on any day.** Go and Relive list them under a "No day yet" count (it opens and closes; it is left out when nothing is waiting). Each row in the Triage tray has a one-tap button for the day on screen, and a calendar button to choose any other day of the trip. **Add item with no day** in the tray opens the composer with "No day yet" already chosen. Opening an item with no day from the Places view shows it in the tray and Details.

### Changed

- **Library and Settings match the trip page.** Every page under Library (Places, Albums, Food log, Travel stats, Year in review, Checklists, Companions, Trip calendar, Trip series) and every Settings tab now uses the same flat panels, smaller buttons and text sizes as the trip page, and page titles across the app are the size of the trip header's. Settings sections are one row of tabs that scrolls sideways on a phone, each integration is a row showing **Connected** or **Not set up** that opens when you choose it, and Delete looks the same everywhere. The Food log shows star ratings and formatted notes, and "Order again only" is a one-tap filter.
- **The Details panel and Add to day do everything the old forms did.** Notes, descriptions and journal entries use the Markdown editor with a preview. Activities and custom items have an **All day** box. Activities, transport and stays take booking deadlines right in the form. A new activity or stay can also create a place with the same name, and **Manage item types** opens from any custom item. Linked items and dietary options show in the panel, and an older stay's address can be read and cleared.
- **Expenses and meals work fully in the Details panel and Add to day.** An expense takes who paid and how it is split, and a receipt photo you can attach, replace, remove and view. Its details show who paid, what it comes to in the trip's currency, the booking it is the cost of (which opens that item) and the receipt. Add to day can scan a receipt to fill in a new expense. A meal takes photos (upload, or pick from Immich, up to 12), the dining stop it belongs to, and "Would order again".
- **A new transport leg or stay picks up where the last one ended.** In Add to day, a leg starts at the place the previous leg reached, and a stay checks in when the previous stay checked out and in the same time zone. Times only move when the connection falls on the day you are adding to, and you can change anything that is filled in.
- **The side panel's tabs are Map, Details, Spend and Checklists.** The old Budget and Essentials tab names now belong to the page views; Spend shows the day's spend with a link to the full budget and settle-up, and Checklists shows your first checklists and Quick access.
- **Journal, Food log and Custom in the Essentials Quick access list open the whole trip through a filter** (Journal, Meals, Custom), and **Photo timeline** opens the Photos view.
- **Old trip links keep working, and every link opens the trip page itself.** A bookmark or shared link to an old tab (`?tab=photos`, `?tab=budget`, `?tab=activities&edit=12` and the rest) opens the matching place in the trip page: Places, Photos, Budget, the right Essentials section, the whole trip through the matching filter, or the item itself. Search results open the item directly (and a place or photo in its own view), and the trip cards, planning checklist, trip health notes, the phone's Add menu and the item pop-ups link there too. Travel-document notes in trip health open Settings. The Add menu's **Place** opens the add-place form and **Photos** opens the Add photos dialog.
- **Clearer auto-linking of photos.** The button is now **Auto-link to activities**, and its dialog says the matches come from the time each photo was taken. When nothing matches it says "No matches found", why, and how to link photos yourself (select them in the gallery and choose **Link**).

### Removed

- **The full editor and its tabs are gone.** Everything now lives on the trip page, and old `?tab=` links open the matching part of it (see above). The "You are in the full editor" banner and the "Back to Chronicle" buttons went with it. These parts of the old tab views are not in the trip page any more:
  - Bulk edit of category, type and notes for several items at once (moving and deleting several items on a day is still there, under **Select**).
  - Form drafts: forms no longer autosave a draft or offer to restore one.
  - The per-type list tabs (Activities, Transport, Stays, Custom, Food log, Journal, No day yet) with their sort and filter, and the transport statistics. Use the day list, the whole-trip view with its filters, and Places instead.
  - The Timeline's compact mode and collapse-all.
  - The Overview tab's recent activity and count widgets, and its day-by-day card.
  - The cover-photo hero header (the cover now shows in the trip header).

### Fixed

- **The offline storage bar shows how full your storage is.** It used to draw full whenever anything was saved. A travel document that expires in about two months now reads "2 months left".
- **Directions are back.** The Details panel has a **Directions** button for any item with a place, address or map pin (a transport leg gives directions to where it departs), and the Go phase's "Next up" card has one too. It opens your preferred maps app, starting from the previous stop when there is one.
- **Switching the item type in Add to day no longer carries the other type's pre-filled values.** Changing a train leg to a stay used to leave the leg's place name and departure time in the stay. Pre-filled values you did not touch are cleared and the new type fills in its own; anything you typed stays.
- **The phone view switch is readable on small screens.** Its options keep their full width, scroll sideways with a fade at the edge that has more, and are at least 44 px tall. The side panel's four tabs now fit at 1024 px without a scrollbar.
- **Trip memories says "1 photo" and "1 journal entry"** instead of "1 journal entries".
- **Add to day wording.** "No day yet" now reads "No day yet. Schedule it later from the Triage tray." and "Add and Link a Place" is "Add and link a place".

## [9.0.3] - 2026-12-05

### Changed

- **Photos tab is now a workspace.** One switcher at the top moves between Gallery, By day, Map and Highlights, and clicking a photo on the map opens it full size. Adding photos is a single **Add photos** button that opens a window, and dropping files anywhere on the tab opens that window with them ready to upload. The albums list is compact and easier to scan, with edit and delete on hover, and on phones it opens from an **Albums** button. Smart album suggestions and the upload window follow the same look.
- **Photo gallery matches the rest of the app.** Grid or list, sort order, the Favorites filter and Select now sit in one row. Photo tiles and rows are flatter, the batch toolbar for selected photos stays clear of the phone's bottom bar, the album picker opens in the standard dialog, the active page in page controls is easier to read in dark mode, and the photo edit panel uses the same fields and wording as the rest of the app.
- **The Chronicle is now the only trip layout.** Tabs and Sidebar are gone, along with the layout choice in Settings, the header and the command palette. Every view is still one click from the Chronicle: Photos, Budget, Deadlines, Links, Companions, Emergency, Local norms and now Timeline, Journal, Food log, Custom, No day yet and Photo timeline open in the full editor, with a way back.
- **Trip header buttons match and follow one order.** Import PDF now looks like the buttons beside it, every button has an icon, and the order is Edit trip, Manage tags, Import PDF, Import CSV, Share, Offline copy. The phone menu uses the same order.
- **Photo timeline, photo map, highlights and album pages match the Chronicle look.** The by-day timeline, the photo map, the highlights view, a single album and the all-albums page now use the same flat panels, serif headings and calm controls as the rest of the app, with consistent loading and error messages. The timeline and highlights show a "Try again" button when they can't load, and the all-albums page uses the shared page header.

### Fixed

- **The floating trip bar no longer covers the trip header.** After switching between the Chronicle, Tabs and Sidebar layouts, the bar that should only appear once the header scrolls away could stay on top of it.
- **Clicking a photo on the photo map now opens it** in the full-screen viewer instead of doing nothing.
- **The album page no longer shows a debug page counter or a duplicate link button**, and its empty-state link goes to the trip's photos.

## [9.0.2] - 2026-12-04

### Added

- **Save trips for offline use and manage device storage.** Trips can now be saved to your device from the trip actions bar or overflow menu (with optional photo quality and map tile caching), downloaded trips show a subtle offline badge, and Settings includes an **Offline & storage** tab to inspect and clear cached trips, photos, and map tiles. Global search also falls back to cached offline trips when you're disconnected.

### Changed

- **Cleaner browser tab titles and navigation polish.** Pages now show contextual tab titles (`Trips — Travel Life`, trip name on trip pages, etc.), visiting an unknown route displays an in-theme not-found screen, and Settings immediately updates your active home timezone on save.

### Fixed

- **Date and time picker icons are now visible in light mode.** Native calendar/clock icons inside inputs are no longer inverted to white against white fields.
- **Tablet quick-log capture sheet now opens cleanly.** Tapping **Log** from the tablet drawer no longer renders the sheet hidden by the mobile-only breakpoint.
- **Offline journal caching and photo downloads.** The service worker now caches `/api/journal` responses, skips intercepting `/uploads/` links, and authenticates local and Immich photo downloads when saving a trip offline.
- **Auth and password validation feedback.** Login and registration forms now display the actual server error message in toasts, and Settings password changes match the 8-character minimum enforced by the server.
- **Keyboard and screen-reader accessibility across dialogs.** Added dialog roles, `aria-label` attributes, and Escape-key dismissal to custom modals and the sync conflict indicator, and removed duplicate skip-links and nested `<main>` landmarks.

### Security

- **Immediate session cache invalidation on refresh-token reuse.** Reusing a revoked refresh token now clears the in-memory `passwordVersion` cache immediately across API and `/uploads` requests.
- **Cross-user upload path protection on backup restore.** Backup restores now verify upload subdirectories and reject photo, cover, or avatar paths belonging to another user.
- **Link metadata SSRF and scheme hardening.** Outbound saved-link metadata requests now use the DNS-rebinding-protected HTTP/HTTPS agents, and scraped `og:image` / `twitter:image` URLs restrict schemes to `http:` and `https:`.
- **Public share photo content headers & defense-in-depth `safeHref`.** Publicly shared photos enforce the same non-inline `Content-Disposition: attachment` header guard as `/uploads`, and external links in the UI filter out unsafe URL schemes.

## [9.0.1] - 2026-12-04

### Added

- **Leaving with unsaved edits asks first.** The Chronicle's Details panel and the Add to Day form ask before you follow a link or use the browser's back button with unsaved changes.
- **Arrival for transport in Add to Day.** Set an arrival day, time and time zone; Details can set an arrival time zone. Both warn when the arrival is before the departure.
- **Trip keyboard shortcuts.** `[` and `]` for the previous and next day, `t` for today, `a` for Add to Day and `Esc` to close Details. Press `?` to see them.
- **The shared trip page groups places by city** in the order the trip reached them, and shows meals, custom items and the carrier and flight or vehicle number on transport. Costs, confirmation numbers, addresses, ratings and private notes are still never shared.
- **Day links work in the Tabs and Sidebar layouts.** A link to a day opens Timeline scrolled to that day, and going back to the Chronicle keeps you on the same day.
- **A map on Today even with no places.** The map shows the world (or the trip's places when today has no pins) with a short note, where it used to be a blank box.
- **The Chronicle remembers where you are.** The day, the open item, the Days or Cities view and the Plan, Go or Relive phase are kept in the address, so Back, refresh and shared links return to the same spot.
- **Links open the item itself.** Rows on the dashboard, search results, the calendar, On this day, deadlines, the food log and import notices now open the item on its day in the Chronicle (or its tab in the Tabs and Sidebar layouts) instead of the top of the trip.
- **Trip layout setting.** Settings has a Trip layout choice, and the command palette switches between all three layouts.
- **Star ratings, money and Markdown fields in the Chronicle details panel**, matching the full forms.
- **Put an item on a day from the No day yet tab.** Each row has a day picker.
- **A Today button and a day picker in the Chronicle on a phone.** The day stepper and Add button stay in view as you scroll.

### Changed

- **Older screens now look like the new Home page.** Travel stats, Year in review, Compare trips, Settings, the trip calendar and the Home cards share the same look. The Places page is titled "Places", has an "All trips" switch for places from every trip that isn't cancelled (Home's Countries and Places tiles open it that way), and shows the map even before you've added any places. Travel stats loads faster. "People" is now "Companions" in the menu, and the remaining "Today" and "Dashboard" labels say "Home", including the Android app's first tab (this needs a new APK).
- **Redesigned Home page (renamed from Today).** The homepage now adapts to your current travel phase while keeping core travel hub sections always present: an in-progress trip shows Today's agenda, while a planned, planning, or dream placeholder trip opens a planning workbench with readiness jump-ins (dates, places, transport, stays, activities, checklists) and prev/next arrows to cycle across multiple In Progress, Planned, and Planning trips. The map automatically falls back to all visited places when the featured trip has no mapped coordinates yet, and travel stats, quick actions, other upcoming and dream trips, recent completed trips, inbox items, deadlines, and document alerts remain visible regardless of phase.
- **Editing under a row on a phone asks before dropping your changes.** Tapping another row, changing the day, the surface, Day / Whole trip, the phase or a filter that hides the row asks "Discard unsaved changes?" first. On desktop, switching the side panel away from Details or from Days to Places asks too.
- **Better screen reader and keyboard support in the Chronicle.** The day's items, the day list and the panels have headings, lists and names; a row says whether it is the one shown in Details; focus stays put after closing Details, editing, deleting, scheduling and bulk actions; the shortcuts dialog keeps focus inside and returns it when closed.
- **Maps jump straight to their view** when they load or their places change, instead of animating.
- **Linked items, the item dialog's Edit button and PDF import notices open the item in the Chronicle** when that is your layout.
- **Library pages and My trips share one page header**, with the same heading typeface and an arrow icon on the back link.
- **The places view is called Places, not Cities**, since a place need not be a city. Places are still grouped by city inside it. Trip addresses use `?view=places` and `?tab=places`; older links still open it.
- **Trips, Places visited, Settings, Checklists, Companions, Albums and the trip form share the look of the trip page**: the same colours, headings, buttons and dialogs in both themes. Album, checklist and photo pickers use the standard dialog.
- **More links open the item itself**: the route planner's saved places, linked bookings in Budget, and Edit in Timeline.
- **The time zone picker reads "Use the trip's time zone".**
- **Android uses the same words as the web**: Place, No day yet, Confirmation number, "A to B" for transport and "Untitled entry". The Today screen and day list number days from the trip's start.
- **A compact trip header in the Chronicle layout**, so the itinerary starts much closer to the top. The description, tags and checklists are under "Trip details", which remembers whether you left it open. Share and Edit trip stay visible; Manage tags, Import PDF, Import CSV, Duplicate and Archive are in one "More trip actions" menu, and the layout switch sits in the header.
- **The dashboard's Today list shows what the Chronicle shows**: custom items, meals, journal entries and expenses too, in the same words. Timed stops are numbered to match the map; everything else is listed under "Also today".
- **One look for every switch.** Plan / Go / Relive, Days / Cities, Day / Whole trip, the map and side panel switches, the layout switch, and the Trips and dashboard calendar view switches now look and work the same, with arrow-key support. Solid gold is kept for the main action.
- **Chronicle rows are easier to scan.** Each shows its type icon, the time on one line (with a time zone only when it differs from the trip's), and a pin number only when it is on the day's map.
- **The same names everywhere.** Details (was Inspector), Days, Meal, Companions, Confirmation number, and "No day yet" for items without a day. Rows read "Check in: …", "Check out: …", "Staying at …" and "A to B", including on the shared trip page.
- **The Unscheduled tab is now "No day yet"** and lists exactly what the Chronicle's Triage tray lists, so the two counts always match. The "Plans" tab group is now "Lists".
- **The shared trip page matches the app's look** and lists a stay on each day in between check-in and check-out.
- **Opening an item moves keyboard focus to Details**, and the selected item is announced to screen readers.
- **Day numbers count from the trip's start everywhere**, so the Chronicle and the dashboard agree. Days outside the trip dates read "Before the trip" or "After the trip".
- **One click opens an item's details** in the Chronicle, on desktop and on a phone.
- **The details panel keeps your edits.** Choosing another item with unsaved changes asks before discarding them, and Add to Day asks before closing a form you have started.
- **Add to Day offers every transport and stay type**, with a "More details" section for the less common fields. Errors show next to the field, and Enter saves.
- **Delete prompts name the item** ("Delete this flight?").
- **Next up in the Go phase** picks the item in progress or the next one today, in each item's own time zone.
- **Timeline uses each item's time zone** to decide which day it falls on.
- **"Location" is now "Place" throughout**, and the Unscheduled tab describes items as having "no day yet".
- **Costs are formatted as currency** in the Activities, Transportation and Lodging lists.
- **The layout switch shows the layout you are looking at**, and "Back to Chronicle" is also in the sticky trip bar.
- **Creating a trip opens it.**
- **Ctrl+P in the Chronicle prints the current day or whole-trip view.**

### Fixed

- **Lifetime distance, places and countries on Home and Travel stats counted only the first page of results.** They now count every flight, train and place you've added.
- **Leaving a page right after a map loaded could log a map error** on Places visited, the photo map, trip comparison, the day mini map and other maps. Every map is now protected.
- **"Close details" under a row dropped unsaved edits without asking**, and pressing Esc to close Details could reopen it.
- **Scrolling to a place or an opened item ignored the "reduce motion" setting.**
- **Printing a single day from the Chronicle left the first page nearly blank.** A day now flows across pages and a day heading stays with its first item. Items without a time print under "Also today", and rows no longer repeat the type or place.
- **The keyboard shortcuts help (`?`) did not open.** It now does, and lists the trip shortcuts and search.
- **Leaving the dashboard or trip Overview quickly could log a map error.**
- **An all-day item on the shared trip page showed a 12:00 AM time.**
- **Android took "today" from the UTC date** when deciding which past trips to keep on the phone.
- **The trip form's unsaved-changes prompt left the old page on screen** after choosing to leave.
- **The Sidebar layout on a phone showed an empty trip page.** Narrow screens now fall back to tabs.
- **The Chronicle did not update after edits made in Timeline or the Unscheduled tab** until a refresh.
- **The Chronicle's attention count did not refresh after editing items or deadlines elsewhere.**
- **The full stay form was missing some stay types** that the Chronicle offered, and the two used different names for the same type.
- **Chronicle side panels slid under the floating trip bar.**
- **A failed load in the Chronicle looked like an empty trip.** It now says so and offers "Try again".
- **Dismissing an issue in the trip health check did not update the Chronicle's attention card**, or the other way round. Health check issues now link to the item or day they are about.
- **The dashboard's "Day N of M" and trip countdown used UTC** instead of the trip's time zone.
- **Several empty states pointed at buttons that were not there.**

### Removed

- An unused edit dialog and trip map component left over from before the Chronicle.
- **The Day plan and Day by day tabs.** The Trip Chronicle covers both. Old links to them open the Chronicle, or Timeline in the Tabs and Sidebar layouts.

## [9.0.0] - 2026-12-02

### Added

- **Weather and flight status in the Chronicle.** Each day header (Day view and every sticky header in the whole-trip view) shows a small weather chip with the high and low in your units, and the Go phase's Pocket reference shows today's weather and the next flight with a Refresh flights button. Flight blocks carry a compact status badge, and the Inspector shows the full status (gate, terminal, delays, baggage) with a Refresh status button.
- **Whole-trip view in the Chronicle.** A Day / Whole trip switch above the stream (under the top bar on a phone) shows every day in one scroll, each under a sticky day header, with Expand all and Collapse all. It follows the lens filter, and clicking an item opens it in the Inspector and moves the Chronicle to that day.
- **Print from the Chronicle.** The new Print menu prints this day or the whole trip, with each time in its own item's time zone and unscheduled items listed at the end of a trip print. It uses the same paper layout as the Timeline and Daily printouts.
- **The Chronicle flags overlaps and things that need attention.** Items whose times overlap on a day (activities, transport, meals and custom items with an end time) get an Overlap chip, and the whole-trip view counts them per day. The Plan side panel shows "N things need attention" from the trip health check: each issue links to its item, its day or its tab, and Dismiss uses the same dismiss as the overview.

- **Trip Chronicle, the new default trip layout.** A trip now opens as a single day-by-day stream instead of a strip of tabs. Switch between Plan, Go and Relive: Plan has a triage tray for unscheduled items and saved links plus bulk select; Go shows the live next-up item and quick add buttons for expenses, meals and notes; Relive adds the day's photos and an AI day-story draft. A lens filter narrows the stream to logistics, activities, food, journal or expenses, and a side panel holds the day map, an Inspector for the selected item, the budget and essentials. Add to Day opens one composer for any item type. On a phone, tapping an item opens its Inspector right under it. Everything else is still reachable: `?tab=` and `?edit=` links open the full editor for that visit with a Back to Chronicle link, without changing your saved layout, and the layout toggle switches to Tabs or Sidebar whenever you like. Existing users keep the layout they had chosen.
- **Search finds everything in a trip, and its links work.** The search palette (⌘K or Ctrl+K) now finds activities, transport (from, to, carrier, flight or vehicle number, confirmation), stays, custom items, meals (restaurant, dish) and expenses, as well as trips, places, journal entries, photos and series. Results are grouped by type, show the trip they belong to and the date in the item's own timezone, and each opens the item: journal entries open in the journal editor and photos open in the photo viewer (journal and photo results used to lead to a page that doesn't exist). On a trip in the Chronicle, the palette also offers "Add to today", and typing a day number ("day 3") offers "Add to day 3" and "Go to day 3".
- **Quick actions in the search palette.** Press the search shortcut (⌘K or Ctrl+K) to plan a new trip, switch the trip layout, or jump to the inbox, checklists or travel stats. Arrow keys and Enter work across results and quick actions.
- **Meals can belong to a day.** A food log entry now has an optional day. The Chronicle's composer saves the day you are looking at, the Chronicle inspector and the food log form ("Day") can change it, and a meal shows on its own day instead of the day it was logged. A meal without a day takes its linked activity's day; one with neither waits in the Triage tray until you give it a day. This adds a database migration (`20261129000000_add_food_log_entry_date`, one nullable column), the day is part of backups (older backups still restore, with no day), and the Android app keeps working unchanged.

- **Browse a trip by city (backend).** Every item can now have one place of its own trip: photos and journal entries join activities, stays, custom items, food log entries and transport. A place has a city, taken from the geocoder, parsed from the address, or filled in later in the background (one lookup a second, each place asked once; set `CITY_BACKFILL_ENABLED=false` to turn it off) and editable by hand. `GET /api/trips/:tripId/cities` groups a trip's places by city, in the order the trip visits them, with the items at each place and "saved" places nothing points at. Backups are now version 1.11.0 and older files still restore. This adds a database migration (`20261130000000_add_places_by_city`): photo and journal place links move onto a new column, one per item, and any extra links stay. The installed Android app keeps working; it still sees these places as links.
- **Android app: places and a Cities view.** Every item has one place, picked from the trip's places (shown as "name · city") or added on the spot, with a name and an optional address, city, search or pinned location. The picker is on activities, stays, custom items, meals, journal entries and transport start and end, and on each moment in the camera roll review. Rows in the day list and the by type list show the place. The Trip tab has a new **Cities** view: cities in the order the trip reached them, the places in each with their items and photo thumbnails, then **Saved places**, with places that have no city under **Other**. Places added offline keep their city (worked out from the address, like the server does) and are sent when you are back online. The separate Locations list is gone; its places live in Cities. It needs the server update above, refills the app's local copy with one full sync, and does not need a new APK.

- **Places are now part of each item, and you can browse a trip by city.** A stay, activity, custom item, meal, journal entry, photo or transport leg can each have one place, chosen from the trip's places or added on the spot (searching adds its city). A place picker replaces the old "Location" dropdown in every form, in the Chronicle composer and Inspector, in the photo viewer, and for many photos at once ("Place" in the photo selection bar). The Chronicle shows a "name · city" chip on each block. A new Cities view groups the trip by city in the order you visit them: each city lists its places, and each place its stays, activities, meals, transport, custom items, journal entries and photos, with the day of each. Places nothing points at sit under "Saved places" in their city, and places with no city come last. Click an item to open it (in the Chronicle it jumps to that day), edit or delete a place, or press "Saved place" to save one with nothing attached. Open it from the Days / Cities switch in the Chronicle (a Cities button on a phone), or from the Cities tab in the Tabs and Sidebar layouts.
- **Choose a place when you add photos.** Uploading photos or linking them from Immich (one at a time, in a batch or as an album) now has an optional Place field that sets the place for every photo in that go. The Cities view is also kept for offline use now.

- **Chronicle catches up with the tabbed layout.** Custom items now show in the day stream (under the Activities lens, in their own time zone, all-day or timed) and their cost counts once in the day spend. The Add to Day composer has a Custom type with item type, time or all-day, end time, place, cost, link and confirmation number, and "No day yet" saves an activity, transport leg or custom item to the Triage tray (stays always need a day) to schedule later. The Inspector edits more of each item: activity end time, category, description, booking link and reference; transport mode, from and to, arrival, carrier, flight or vehicle number and confirmation number; stay type, confirmation number and booking link; "Would order again" on meals; expense category; and a time zone on every timed item (changing it keeps the wall clock and moves the instant, as the full form does). Bulk move and delete work on custom items too, and "Open full form" opens the Custom tab on that item.
- **Chronicle Inspector and composer: more of what the full forms do.** The Inspector has "Move to no day" on activities, transport and custom items (it clears the start and end and the item lands in the Triage tray; stays always keep a day), a loyalty program on transport and stays, dietary options on activities, and a parent activity on activities (never itself, and never one that already has sub-activities). The Add to Day composer can save a meal, an expense or a journal entry with no day: meals and expenses wait in the Triage tray, and a journal entry with no day is a whole-trip entry that waits there too. "+ Day N" in the tray gives any of them a day. The journal API now accepts a null entry date on create (omitting it still means today).
- **Triage tray and phones.** The tray lists unscheduled custom items as well, shows every item (it scrolls), and opens any of them in the Inspector to edit or delete. "+ Day N" now puts activities and custom items on the day as all-day instead of at 10:00; transport has no all-day, so it starts at 12:00 AM and opens in the Inspector to set the time. On a phone, a Triage, Pocket or Memories button next to Stream and Cities opens the phase card (Triage tray with PDF import and saved links, Pocket reference with emergency and local norms, or Share trip story) and an Overview link.
- **Booking deadlines in the Chronicle.** The Plan Triage tray and the Go Pocket reference list the next three booking deadlines with a link to the Deadlines tab, and Essentials Quick access has a Links button.

### Changed

- **The Places tab is now Cities.** The separate list of places is gone; places are managed in the Cities view. Old links still work: `?tab=locations` (with `highlight` or `edit`) and the `#locations` link from search open Cities on that place. Deleting a place clears it from the items that were there.

### Fixed

- The Chronicle composer's notes box no longer says "Booking notes, tips, or reminders" for every type; each type has its own hint.
- Moving items to another day in the Chronicle shifts start and end together by whole days in the item's own timezone, keeps the time of day and all-day status, and moves a stay's check-in and check-out as one. Meals that have a day move with the rest; meals without one stay put and the confirmation says so. Move and delete act on everything you selected, including items a filter has hidden.
- Day spend in the Chronicle is totalled per currency, so yen and euros are no longer added into one number.
- Chronicle Photos map was always empty. It now loads the trip's photos like the Photos tab does, and the map and its legend fit the Chronicle's map box.
- Chronicle Trip map could render with no height. It now fills the Chronicle's map box and the expanded map.
- "Open full form" in the Chronicle inspector now opens meals in the Food log tab and expenses in the Budget tab, ready to edit.
- Relive photo strip showed broken Immich thumbnails. They now load with your sign-in, and clicking one opens the photo in the viewer.
- Photos on later days of large trips now show in the Relive day strip, and "today" for the trip phase follows the trip's timezone rather than the browser's.

### Removed

- **The "Keep on phone" button on the Android Trips screen.** Its taps were lost inside the tappable trip card, and it did almost nothing: a trip you download from "Not on this phone" already stays until you swipe it away, and upcoming and recent trips download by themselves. Trips kept earlier stay kept. Needs a new APK.

### Upgrade notes

- **Trips open in the Chronicle.** New users and anyone who never picked a layout get the Chronicle; anyone who chose Tabs or Sidebar keeps it. The layout toggle on the trip page switches at any time.
- **Back up the database before deploying.** This release adds two migrations, `20261129000000_add_food_log_entry_date` (one nullable column) and `20261130000000_add_places_by_city` (new columns, and it moves one photo or journal place link per item onto the new column). `npx prisma migrate deploy` applies both.
- **Cities fill in by themselves.** After the migration a background job looks up the city of each place that has none, one a second, using public OpenStreetMap Nominatim unless `CITY_BACKFILL_URL` or `PLACE_SEARCH_URL` points at your own. Set `CITY_BACKFILL_ENABLED=false` to turn it off.
- **Install the new Android APK** from this release for places and the Cities view on the phone. The installed app keeps working until then.

## [8.3.1] - 2026-11-23

### Added

- **Each trip gets its own colour.** A trip's accent tint is taken from its cover image (an uploaded image or a photo from the library, Immich included) and flavours that trip's hero surfaces: the photo overlay on the trip page header and the dashboard hero, a thin stripe on the trip card, and the "Next up" card on the Android app's Today tab. The app-wide gold stays the main accent. Grey or very dark/light covers, and trips with no cover, look exactly as before. The colour follows the cover: it is recomputed when you upload a cover or pick a photo as the cover, and cleared when the cover is removed or its photo is deleted. This adds a database migration (`20261128000000_add_trip_cover_color`, one nullable column). Trips whose cover was set earlier have no colour until you run the backfill once (see Upgrade notes). The Android app refetches every mirrored trip once to pick the colour up.

- **A route line and contour backdrops.** A day's itinerary now reads as a journey, on the web timeline, the dashboard's Today's Itinerary and the Android Today list. A dashed line runs down the left with a stop marker at each item, coloured by item type. The current or next stop is a filled gold marker, finished stops are muted, and the line is solid gold up to that stop and dashed after it. Items lose most of their card chrome so the line carries the structure. Empty states (web and Android) also get faint topographic contour lines behind them, generated from a fixed seed so the terrain never changes between visits. The path generator is shared code (`packages/shared/src/brand/contours.ts`, vendored into the frontend) and `ContourBackdrop` is a reusable component on both platforms for hero areas. The printed itinerary is unchanged. This adds no native dependencies beyond `react-native-svg`, already present, but the Android change needs a new APK.

### Changed

- **Clearer, friendlier wording across the app.** Web and Android text now follows the [Voice and Tone guide](docs/guides/VOICE_AND_TONE.md): sentence case, plain words, "Couldn't save. Try again." instead of "Failed to save", no "successfully", no "Please". Network failures say "Can't reach the server. Check your connection and try again." (or that you're offline) instead of the last action's name. Delete confirmations name the thing and the consequence, and the button repeats the action ("Delete stay"). Empty states say what is empty and what to do. Closing a form with unsaved changes, deleting a timeline item, removing a link and declining an invitation now use the app's own dialog instead of the browser's. Offline and sync text says what is safe first. Signing in no longer shows a "Login successful" toast, and registering says "Welcome to Travel Life."
- **Transportation and Lodging are now Transport and Stays.** Tab names, headings, buttons, empty states, toasts, form labels, print output, search results and the Android app use the new names. Only the words changed; URLs, links and saved data are unaffected.
- **Plainer server messages.** The messages the API returns now follow the voice and tone guide: "We couldn't find that trip." instead of "Trip not found", "That email and password don't match. Check them and try again." for a failed sign-in, and plain sentences for validation, rate-limit, invitation, Immich and AI errors. Deliberately vague security messages stay vague ("We couldn't find that trip, or you don't have access to it."). Status codes, error codes, field names and routes are unchanged. Three messages that the web app matches on ("already linked", "already added") were kept as they were.
- **Editorial typography.** Small labels (section headers, "Next up", stat captions) are now tracked caps instead of bold uppercase; place names, restaurant names and journal text use Crimson Pro italic; and times, countdowns and money use tabular figures so columns line up. Web and the Android app.
- **One icon style across the web app.** Every icon now comes from the same Material Symbols outline set the Android app uses, drawn through one shared `Icon` component with meaning-based names. This replaces the mix of Heroicons, hand-drawn SVG icons and emoji (type badges, buttons, headers, weather, transport modes, toast icons, empty states). Icons are bundled with the app, so they still work offline. Content you type yourself (trip names, labels, your own category and trip type emoji, journal moods, country flags) is untouched. The Heroicons and Lucide dependencies are gone.
- **Mobile dark mode matches the web app.** The Android app's dark theme drops the stock navy-slate for the same cool-grey "dusk" ramp the web app uses, including the dark map and the home-screen widget. The highlighted card ("Next up", the Trips screen notice) gets a gold-to-amber bar along its top edge, a subtle diagonal wash, and a deeper surface in dark mode. Titles and headings now use Crimson Pro and body text Manrope, as on the web. Light mode colours are unchanged. This adds native code (`expo-linear-gradient`), so it needs a new APK and cannot ship as an over-the-air update.

### Fixed

- **Ongoing hotel stays in Today's Itinerary.** A middle night of a stay now shows "All day" at the top of the list instead of a red "12:00 AM" after the "Now" marker, and it no longer steals the gold "next" marker from the real next event (the Timeline treats all-day items the same way). Today's Itinerary also compared event times against a wall-clock date in the device's zone, so "completed" and the "Now" time were wrong whenever the trip zone differed from the device's; they now use the real instant and the trip zone.
- **Place lines.** An activity's category ("sightseeing") is no longer set in the italic place style; only a real location is. The Timeline now shows the activity's location under its title, with the street address only when it adds something, and Today's Itinerary uses the same item-type colours as the Timeline.
- **Contour lines on light backgrounds** are a little stronger (about 10% instead of 6%) on the web and in the Android app; dark mode and hero cards are unchanged. The trip tab bar also fades on its left edge once scrolled and is labelled for screen readers.

### Upgrade notes

- **Back up the database before deploying.** This release adds one migration, `20261128000000_add_trip_cover_color`, which adds a nullable `trips.cover_color` column and changes nothing existing. `npx prisma migrate deploy` applies it.
- **Give existing trips their colour** by running the backfill once after the migration: `docker exec travel-life-backend node dist/scripts/backfillTripCoverColor.js` (add `--dry-run` to preview). Trips without it simply show the default gold until their cover changes.
- **Install the new Android APK** from this release. It adds native code (`expo-linear-gradient`), so an over-the-air update is not enough.

## [8.3.0] - 2026-11-22

### Added

- **Record settle-up payments.** On a trip's Settle Up panel, each suggested payment now has a **Record payment** button. It opens a form already filled in with who pays whom and how much, which you can change (amount, currency, date, a note), and saves it. Recorded payments are taken off what people owe, so the suggested payments shrink as everyone pays each other back, and they are listed under **Payments recorded** where you can edit or delete them. A payment in another currency is converted like an expense; if no exchange rate is available it is listed as not counted rather than guessed at. Recorded payments are included in backups. This adds a new database migration (`20261127000000_add_trip_settlements`) that creates one new table and changes nothing existing.
- **Set a loyalty program from the timeline edit dialog.** Editing a transportation or lodging item from the timeline now has the same Loyalty program field as the booking forms, including the suggestion for a matching carrier or hotel. Choosing None clears it.
- **Link photos to activities automatically.** The Photos tab has a new **Link to activities** button that matches each photo to an activity by the time it was taken: a photo is matched only to an activity it was taken during, or to an all-day activity on the same date (an activity with no end time is assumed to last 2 hours). A photo taken between activities is left unmatched rather than given to the closest one. You review the matches, grouped by activity with thumbnails, and untick anything wrong before linking. Photos already linked to an activity are left alone, and the dialog says how many photos were left out and why.
- **Backfill photo links for existing trips.** A one-off command applies the same matching to every trip at once, with no review step: `docker exec travel-life-backend node dist/scripts/backfillPhotoActivityLinks.js`. Add `--dry-run` to see what it would link without changing anything, or `--trip=<id>` / `--user=<id>` to limit it. It skips photos that already have an activity link, so it is safe to run again.

- **Import lodging and transportation from a CSV file.** **Import CSV** in the trip header now also imports hotel stays and transport legs, next to places and activities. Pick Lodging or Transportation, download the template, map your columns, and check the preview before anything is saved. Times without an offset are read in the row's timezone, else the trip timezone, else your timezone, and a stay or leg that looks like one you already have is unticked by default. Stays need a type, name, check-in and check-out; legs need a type and a From or To place.

### Changed

- **Route Planner shows road distances and driving times.** Each leg between stops now uses the road distance and drive time from the routing service (when an OpenRouteService key is set up), instead of a straight-line guess. Drive legs that cannot be routed, such as when routing is not set up, keep the straight-line estimate and are marked "straight line", so you can tell which is which. Legs of 600 km or more are flights: they show only their distance, by air, with no time estimate and no routing request, and the travel-time total leaves them out ("plus 2 flights") while the distance total keeps them. Route optimisation still compares straight-line distances.
- **PDF reading no longer covers the page.** The "Reading…" notice after uploading a PDF now goes away after a few seconds instead of staying up until the PDF is read. While a PDF is being read, the Inbox tab shows a small spinner, and the Inbox page lists each PDF being read with its place in line and a **Cancel** button. You still get a notice when it is ready.
- **One link control per card.** Places, activities, transport, lodging, journal entries and timeline items showed their links twice: the **Linked items** list and a separate link icon with a count. Once something is linked, only the list remains, with an **Edit links** button in its header that opens the linking dialog. The link icon still appears when nothing is linked yet, so you can add the first link.

### Fixed

- **A failed migration now names itself and the recovery steps; an unused force-sync script was removed.** When `prisma migrate deploy` fails on startup, the backend container prints Prisma's output, names the failed migration, lists the recovery steps, and exits without touching the database, so the app never serves a half-migrated schema (`scripts/migrate-and-start.sh`; the shipped images already stopped on a failed migration, only the message improved). Also removed the unused legacy `backend/docker-entrypoint.sh`, which contained a `prisma db push --accept-data-loss` fallback; no shipped image ran it. See [Migration failed on startup](DEPLOYMENT.md#migration-failed-on-startup) for recovery.
- **Notifications no longer get stuck on phones.** Tapping a notification paused it (the desktop hover-to-pause behaviour), and on a touch screen the pause never ended, so that notification and every later one stayed on screen. Pauses now only happen when hovering with a mouse, and tapping or clicking a notification dismisses it.
- **Trip actions menu on phones.** The ⋮ menu on a trip's page opened off the left edge of the screen when the button sat below the trip title; it now opens toward whichever side has room.
- **A brand-new empty database can now be set up with `npx prisma migrate deploy` alone.** It used to stop at the second migration with `column "timezone" of relation "users" already exists`, and the documented workaround skipped the migrations dated after the baseline, leaving `trips.country_code`, `trip_emergency_info` and `travel_partner_requests` missing. The older migrations are now safe to replay (they do nothing on a database that already has their changes), and the migrations README gives the one-command recipe. Databases that are already deployed need no action. Development databases that use `prisma migrate dev` should run `node scripts/refresh-migration-checksums.js --apply` once from `backend/`, otherwise Prisma offers to reset them; see `backend/prisma/migrations/README.md`.

### Upgrade notes

- **Back up the database before deploying.** This release adds one migration, `20261127000000_add_trip_settlements`, which creates the `trip_settlements` table and changes nothing existing. `npx prisma migrate deploy` applies it.
- Development databases that use `prisma migrate dev` should run `node backend/scripts/refresh-migration-checksums.js --apply` once, because 46 old migrations were made idempotent. Production needs nothing for that.

## [8.2.0] - 2026-11-21

### Changed

- **Album suggestions fold away.** On a trip's Photos tab, Smart Album Suggestions now show as a single collapsed bar with a count. Click it to see the suggestions; until then the photos sit right below it. The "Analyzing photos" line no longer appears above the grid while suggestions load.
- **Mobile app: confirmations and Undo.** Copying a confirmation code, nudging an item's time, moving it to another day, making it all-day, reordering, saving, deleting, adding photos and accepting a PDF booking now show a short message at the bottom of the screen, with a small vibration. Time changes and reorders offer **Undo**.
- **Mobile app: real icons instead of emoji.** The tab bar, the capture button, timeline badges, Quick capture options, checklists and buttons use Material Symbols on Android (SF Symbols on iOS). They take the theme colours and look the same on every phone, where emoji varied by phone maker. The icon font ships inside the app, so icons work offline.
- **Mobile app: matching headers.** The headers on forms, Sync, Settings and other pushed screens use the app's light and dark colours instead of plain black or white.
- **Mobile app: touch ripples.** Cards, buttons, chips and menu rows show the Android touch ripple when tapped.
- **Mobile app: a calmer Today header.** The row of up to seven sync chips is now one pill that shows whatever most needs attention ("2 conflicts", "Offline · 3 to sync"). Tap it for the Sync screen. The budget is a bar of what has been spent, with a tick where spending would be if it kept pace with the trip, plus the amounts in the budget currency.
- **Mobile app: Settings is one tap away.** A gear button sits in the Today and Trip headers. Before, Settings was only reachable from the Vault.
- **Mobile app: faster Quick capture.** Photo, Stop here, Expense and Note are large tiles at the top. Everything else is listed below under More.
- **Mobile app: Save is always in reach.** On add and edit forms, Save is pinned to the bottom of the screen instead of sitting after the last field. Delete moved to a trash button in the header.
- **Mobile app: easier-to-scan timelines.** "Not synced" is a small dot instead of a chip. Directions and the booking code share one line. Cancelled items are struck through.
- **Mobile app: Trip tab tidy-up.** Trip photos opens from a header button instead of sitting among the view switches. Expenses in "By type" show as money in their currency (€4.50). The review queue says "Transport", "Stay" or "Place" instead of "TRANSPORTATION".
- **Mobile app: a roomier map.** The filters sit on one line and the rest of the panel folds away. New buttons jump to where you are and fit every place on screen. On iOS the map now follows the app's own light or dark setting instead of guessing from a colour.
- **Mobile app: a clearer day strip on Today.** Each day shows its weekday and date, with a dot under today. The selected day scrolls to the centre.
- **Mobile app: no more blank screens while loading.** Today, Trip, Map and the add/edit forms show placeholder cards while they read the phone's data. Before, they showed an empty screen, and Trip and Map briefly said "No trip selected".
- **Mobile app: grouped forms.** Activity, place, transport, stay and custom-item forms are split under headings such as When, Booking and Notes.
- **Mobile app: Undo for transit logs.** "Departed now", "Arrived now" and "Mark cancelled" can be undone from the message that confirms them.
- **Mobile app: dark map on Android.** The map follows dark mode on Android too, in the app's navy colours.
- **Mobile app: more polish.**
  - The capture button sits just above the real tab bar on every phone.
  - On iPhone, confirmation messages show above pop-up screens such as Quick capture.
  - Icons draw straight away instead of flashing blank in scrolling lists.
  - Menus show an icon beside each choice.
  - The remove buttons on photos and phrasebook languages use the same icon set.
- **Mobile app: smaller touches.** The pull-to-refresh spinner uses the app colour. Menus have a handle and close with a swipe down. Destructive choices such as "Mark cancelled" are always listed last, just above Cancel.
- **Mobile app: activities and stays have a Location field.** The activity and stay forms let you pick the place, as custom items and meals already did. An activity or stay created at a map pin, or with a nearby place suggested, now stores that place on the item itself instead of as a link, and "+ Link" to a place does the same when the item has no place yet (a second place is still a link). The Today card and the map's Today filter read the item's own place first.

- **Fixed-vocabulary columns are checked by the database, redundant indexes dropped (internal).** Trip status and privacy, collaborator and invitation permission and status, transportation status, photo source and media type, deadline kind, checklist type, opening-hours and distance source and push platform now carry a `CHECK` (added `NOT VALID`, validated only when no existing row violates it), and 22 indexes that were a prefix of another index are gone. No API behaviour changes. A backup file with a value outside these sets now fails to restore with an error instead of storing it.
- **Spatial columns dropped, route stop coordinates made consistent (internal).** The unused PostGIS `coordinates` columns on places and photos (rewritten on every save, read by nothing) and the code that maintained them are gone, and a trip's route stops store latitude/longitude as `DECIMAL(10,8)`/`(11,8)` like every other coordinate (rounded to 8 decimals, about 1 mm). The `postgis` extension stays installed. The API, the Android app and backups return the same numbers as before.
- **The user table is split (internal).** Integration settings (Immich, weather, flight tracking, routing, LLM, mail server) and display preferences (categories, trip types, currency, units, maps app, link ingest senders, partner permission) moved from `users` into `user_integrations` and `user_preferences`, one row per user, so loading a user never loads a secret. Stored keys are copied as they are (still encrypted) and the migration aborts if any value would differ. Nothing changes for users: the API, the Android app and backups (format unchanged) behave as before.
- **Every cost is an expense.** The cost of an activity, transport leg, lodging stay or custom item is now an ordinary expense row linked to it, instead of columns on the booking. Nothing changes in the booking forms, the API or the Android app (a booking still has a cost and a currency), and the budget summary, per-category totals, "not converted" reporting and settle-up give the same numbers. What is new: a booking's cost appears in the Budget tab's expense list, marked with the booking it belongs to (click to open it), and can be split between people and carry a receipt like any expense; editing it there changes the booking's cost, deleting it clears the booking's cost (the booking stays). The migration copies each cost with its frozen exchange rate and refuses to run if any cost, currency total or earlier expense would change. A booking that had a currency but no cost loses the currency. Booking costs now get a calendar day from the booking's own timezone (then the trip's, then yours) instead of the UTC day, which only matters when a foreign-currency cost still has to be converted. Duplicating a trip copies each booking cost once. Public share pages are unchanged.
- **Backups are format 1.9.0.** An expense that is a booking's cost names its booking, so its payer, split and receipt survive a round trip, and transportation now exports its `id` so those references (and entity links and deadlines on transport legs) resolve. Restoring creates one cost per booking. Older backups still restore into the same shape.

- **Who paid is stored one way.** The trip owner as an expense payer or split participant is now their own "Myself" companion instead of a separate yes/no flag. The migration points every owner-paid expense and owner share at the trip owner's "Myself" companion (creating one for owners who had none), refuses to run if any payer or split would be lost or a person is listed twice in one split, and then drops the old flags. A user can have only one "Myself" companion (extra ones become ordinary companions). The "Myself" companion cannot be deleted while an expense uses it. Expense, split and settle-up requests and responses, the Android app's sync and backups (format unchanged; old backups still restore) are unchanged.

- **An activity or lodging now has a real place.** "This is at that place" is stored as `locationId` on the activity or lodging (`ON DELETE SET NULL`) instead of an entity link. The migration moves existing links onto it, one per item (an `OCCURRED_AT` link first, then the oldest; a place from another trip is never used) and removes the link it replaced; any other place links stay as plain related links. Activity and lodging requests and responses carry `locationId` and a small `location`, the forms, timeline, daily view, map, weather, trip health check, public share page, calendar feed, AI link suggestions, bulk import, trip duplication, backups and the mobile sync use it. The Android app and any cached web page that still create, show or delete a place as a link keep working.
- **Places, passports and visa checks know the country as a code.** A place stores its country (ISO code) from the map search when it has one, otherwise worked out from the address; changing the address refreshes it. Existing places, passports and visa rows are filled in from their text where the country is recognisable. The visa check, the trip health check, the emergency card, local norms, trip comparison and the countries checklist use the code first and only read the address text for places without one.
- **Backups are format 1.8.0** (places carry `countryCode`, passports `issuingCountryCode`). Older backups still restore and get the codes worked out.
- **Backups are format 1.7.0.** Activities and lodging export `locationId`. Older backups still restore: their place link becomes the `locationId`.

### Fixed

- Deleting a place now clears it from the activities and lodgings that used it in a way the Android app notices, so they stop showing a place that is gone.
- The visa data treated "Britain" as the United States; it is the United Kingdom.
- Deleting a photo, place, activity, lodging, transport leg, journal entry, album, PDF import, saved link or custom item now always removes the links that pointed at it, enforced by the database as well as by the app.

### Migrations — action required before deploying

Eight migrations (`20261120000000` to `20261126010000`). Four of them drop columns after copying the data elsewhere, so **back up the database first**, then run `npx prisma migrate deploy` as part of the deploy.

- Every migration checks its own result and rolls back completely if a value would be lost or changed.
- `20261122000000_one_representation_of_who_paid` refuses to run if an expense lists the trip owner twice in one split (once as "owner" and once as their own "Myself" companion). The error names the expense; remove one of the two shares and deploy again.
- `20261126000000_add_vocabulary_checks` never fails on existing data: a rule that existing rows break is left unvalidated and reported in a `NOTICE`, with the follow-up query in the migration file.
- Backups are format 1.9.0. Backups from earlier versions still restore.

## [8.1.1] - 2026-11-20

### Added

- **PDF import runs in the background.** The upload dialog closes as soon as the file is uploaded, and a banner tracks it while you keep working: "Waiting to read hotel.pdf · 1 PDF ahead of it", then "Reading hotel.pdf…", then "hotel.pdf is ready · Found 2 bookings to review" with a **Review** link that opens the review for that file. A failed read says why and offers **Try again**. The banner survives page reloads.
- **Cancel a PDF import** from its banner, while it waits or while it is being read. Cancelling stops the request to the model, so a local model such as Ollama stops working on it too.
- After accepting a booking from a PDF, a **View** link opens the trip at the new stay, flight or activity.
- `LLM_TIMEOUT_MS` sets how long the server waits for the model (default 5 minutes, was a fixed 30 seconds), so slower self-hosted models such as Ollama on a NAS can finish reading a booking.

### Changed

- **PDFs are read one at a time per model server, in a fair queue.** Each person can have one PDF waiting or being read; the others wait their turn instead of being refused, and turns alternate between people. Your own model set in Settings has its own queue.
- PDFs that were waiting or being read when the server restarted are picked up again on startup.

### Security

- **Immich and personal LLM URLs are checked on every request, not just when saved.** A hostname that passed the check when you saved it but was later pointed at the server itself, cloud metadata or another private address is now refused (DNS rebinding). LAN servers keep working when `ALLOW_PRIVATE_INTEGRATION_URLS` is on, and the instance-wide `LLM_BASE_URL` is unaffected.

### Fixed

- Bookings accepted from a PDF import no longer show a day early west of UTC. A date-only check-in or check-out is now placed at 3:00 PM / 11:00 AM on that day in the lodging's timezone (lodging, then trip, then your own), the same defaults the lodging form uses. Flight and activity times with no UTC offset are read on that local clock. A date-only activity becomes an all-day activity. Before, these values were read as UTC, so "2027-03-12" showed as "Mar 11, 7:00 PM EST".
- **Saving AI settings works.** The Settings page failed with "Cannot PUT /api/users/llm-settings" because the route was never registered, so there was no way to point an account at its own model.
- PDF import now uses the AI settings of the person who uploaded it; it always used the server-wide settings before.
- An upload that fails now shows the server's reason (for example "LLM not configured") instead of "Upload failed. Please try again."
- Accepting a booking from a PDF refreshes the trip's lists and tab counts, which used to show 0 next to the new item.

### Deployment

- To use Ollama on the LAN, either set `LLM_BASE_URL=http://<ip>:<port>/v1`, any non-empty `LLM_API_KEY` and `LLM_MODEL`, or set `ALLOW_PRIVATE_INTEGRATION_URLS=true` and enter the address in Settings. `docker-compose.prod.yml` now passes `ALLOW_PRIVATE_INTEGRATION_URLS` and `LLM_TIMEOUT_MS` through. No database migrations in this release.

## [8.1.0] - 2026-11-17

### Added

- **Search on phones.** A search button in the top bar opens a full-screen search; before, search only existed on wider screens.
- **Archive and unarchive from a phone.** Trip rows and the trip's ⋮ menu now offer Archive / Unarchive, and archived trips carry a badge.
- **Photo viewer gestures.** Swipe between photos, double-tap or pinch to zoom, drag to pan, tap the backdrop or press Back to close.
- **Kanban on touch screens.** Each card has a status picker on phones, and a long-press drags a card between columns.
- **"Save & Add Another" on phones** for every form that has it on desktop.
- A **Log** entry in the side menu for landscape phones and tablets, where the bottom bar is hidden.

### Changed

- The offline banner now sits under the top bar instead of at the bottom of the screen, where it covered bulk-action buttons.
- On phones the floating trip title bar is gone and the trip tabs pin directly under the top bar; on short screens (landscape phones) the tabs scroll with the page.
- Adding or editing an expense or a companion opens in the standard form sheet instead of an inline form.
- Removing a companion from a trip asks for confirmation.
- Transportation statistics are collapsed behind a **Stats** toggle on phones.
- Checklist results and errors use toasts instead of browser alert boxes.

### Fixed

- **Mobile layout review.** A pass over the whole web app at phone sizes fixed about a hundred problems. The main groups:
  - Pages that were wider than the screen and zoomed out: the trips list, the Budget tab once a budget was set, trip pages in a series with long titles, split-by-amount expenses, and anywhere a long unbroken word or URL appeared (checklist items, food-log notes, trip and series descriptions).
  - Controls distorted by the touch-target rule: toggle switches, radio buttons and checkboxes keep their designed shape, and the favourite star no longer covers the middle of a photo thumbnail.
  - Rows that squeezed their content: Route Planner stop names (which were invisible), expense cards, Tags & Categories, trip series rows, share invitations, companion names, and several dialog footers.
  - Menus and pickers that opened off-screen: the emoji picker, the trip type filter, the trips list ⋮ menu, the calendar trip popup, and the CSV import preview, which now shows each row's problems under its name.
  - Forms and errors that opened out of view: trip form validation now scrolls to and focuses the first invalid field, and the Duplicate Trip dialog keeps its buttons visible.
  - Maps: the Places, Route Planner, Places Visited and Year in Review maps no longer trap scrolling ("Tap to interact with the map"), maps are fitted to their pins, the Today map is taller and redraws when enlarged.
  - The photo viewer's Close button can no longer be pushed off-screen by a long caption.
  - The active trip sub-tab is scrolled into view, and album edit/delete and timeline edit/delete are visible without hovering.
  - The bottom tab bar no longer shows to signed-out visitors on the login, register, invite and shared-trip pages.
- A wrong password on the login page now shows an error instead of silently reloading, and the next sign-in lands on the Today page.
- Timeline and Day By Day showed the wrong days (first day missing, day numbers off by one) when the device's time zone was far from the trip's; the same slip in the Trip Health "No lodging for…" dates is fixed.
- "Go to Checklists" and "View all checklists" on the trip Overview now navigate.
- Add Transportation no longer pre-fills an arrival earlier than the departure.
- Tapping the map in Add Location no longer replaces a name you already typed.
- A trip search with no matches shows "No trips match your filters" instead of the first-run welcome.
- `UPLOAD_DIR` is honoured everywhere files are written (photos, avatars, receipts, cover images), not only where they are served.

- The Immich library browser is usable on phones again. Its search and filters used to be pinned above the photos and filled the whole screen; they now scroll with the photo grid, the filters sit behind a **Filters** toggle on small screens, and the search row no longer runs off the edge. Landscape phones, where the grid was pushed off-screen entirely, are fixed too.

## [8.0.0] - 2026-11-16

A feature release: expense splitting, a multi-city route planner, trip comparison, CSV import, loyalty programs, photo favorites, Today mode and a much larger Immich integration. It also includes everything in 7.3.1, which was never tagged.

**Before you upgrade:** seven database migrations need applying (see *Migrations* below), and distances and temperatures now follow a new **Units** setting that defaults to **imperial** for every account. Anyone who wants kilometres and Celsius must switch it in Settings.

### Added

- **Expense splitting and settle-up.** Record who paid for an expense and how it is split; a Settle Up panel on the Budget tab shows who owes whom.
- **Receipt scan to expense.** Scan a receipt into a pre-filled expense. The image is kept and attached to the expense.
- **Multi-city route planner.** A Route Planner tab holds an ordered list of stops (searched or picked from saved places). Drag to reorder, see distances, and optimise the order with a preview and undo.
- **Trip comparison** at `/trips/compare`: a table (including cost per day), a colour-coded map and a shared timeline.
- **Bulk import from CSV** for places and activities: downloadable templates, column mapping, a server-validated preview and an error report.
- **Loyalty programs.** Add programs in Settings and pick one, with suggestions, on transportation and lodging.
- **Photo favorites and highlights.** Star photos, filter to Favorites, a Highlights view, and highlights on the public share page.
- **Today mode.** A live next-up card with a countdown, confirmation number and route button, plus local and home clocks.
- **Draft a day's journal entry with AI** (the trip dates plus one day either side), with add-entry actions on the Timeline and Day By Day views.
- **Recently viewed trips** widget on the dashboard (stored per user in the browser).
- **Booking deadlines can be edited inside the lodging, transportation and activity forms.**
- **Much more Immich:** server-side filters, smart search, bulk linking, syncing an Immich album to a trip album, and an opt-in export of a trip album to Immich.
- **Units setting** (imperial or metric, default imperial) in Settings, used for distances and temperatures across the app.
- New documentation for contributors: a feature map, a mobile and shared-code guide, and corrected architecture, API, schema, testing, style and deployment guides. `env.template` lists every environment variable.

### Changed

- **Currency is now a list to pick from in every form**, limited to the currencies the app can convert.

### Fixed

- **"Save & Add Another" keeps the form open** instead of saving and closing.
- **Closing an untouched Add Lodging or Add Transportation form no longer warns about unsaved changes.**
- **Import PDF works from the trip menu on a phone.**
- Creating an activity no longer drops its time zone and all-day setting.
- AI journal summaries, enhancement and link suggestions now use your own AI key when you have set one.
- A replace-mode restore no longer turns a missing user time zone into UTC.
- The Immich browser's text search, "Select All Photos" and date ranges now behave correctly.
- Duplicating a trip keeps photo favorites and loyalty links.

### Known limitations

- Backups record upload paths, not image bytes, for receipts and photos.
- Loyalty membership numbers are stored unmasked in backups.
- Duplicating a trip does not copy route stops or expenses.
- Packing-suggestion reasons stay in Fahrenheit for metric users.
- The Android app does not yet know about splits, route stops, loyalty programs or units.

### Migrations

Seven additive migrations; run `docker exec travel-life-backend npx prisma migrate deploy` as part of the deploy:

- `20261116010000_add_expense_splits`
- `20261116020000_add_photo_is_favorite`
- `20261116030000_add_loyalty_programs`
- `20261116070000_add_expense_receipt_image`
- `20261116080000_add_trip_stops`
- `20261116100000_add_immich_album_link`
- `20261116120000_add_user_measurement_system`

## [7.3.1] - 2026-11-15

### Changed

- **Currency is now a list to pick from in every form** (activities, lodging, transportation, custom items, the trip budget, expenses and souvenirs), limited to the currencies the app can convert. It used to be a box you typed a three-letter code into. An item saved earlier with a different code keeps it and shows it as "not supported for conversion".

### Fixed

- **"Save & Add Another" keeps the form open.** For places, activities, lodging, transportation and journal entries it saved the entry and then closed the form, the same as the normal Add button. It now saves, clears the form and leaves it open for the next one, and the buttons are disabled while the save is running.
- **Closing an untouched Add Lodging or Add Transportation form no longer warns about unsaved changes.** The details pre-filled from your previous entry were being counted as edits.
- **Import PDF works from the trip menu on a phone.** Choosing it from the ⋮ menu closed the menu and nothing else happened; the upload dialog now opens. On tablets and computers the button was unaffected.

## [7.3.0] - 2026-11-15

### Security

- **Uploaded photos and videos are stored under the file type the server detected**, not the extension of the name they were uploaded with, and anything in the uploads folder that is not an image, video or PDF is now sent as a download instead of being opened in the browser.
- **A trip marked Public no longer lets other signed-in users open its photo files directly.** Photos of a shared trip are still available through its share link.
- **Link fields only accept web links.** Booking links on activities, lodging and custom items, and saved links, must start with `http://` or `https://`.
- **Immich "Test connection" follows the same address rules as saving the Immich settings**, so it can no longer be pointed at addresses on the server's own network unless `ALLOW_PRIVATE_INTEGRATION_URLS` is on. Immich images proxied through the server are no longer marked as cacheable by shared proxies.
- **Browser push subscriptions must use a public `https` push service address.**
- **New `DISABLE_REGISTRATION` setting.** Set it to `true` to close self-service sign-up: the Register page and link disappear and the server refuses new sign-ups. Invitations still create accounts, and single sign-on follows `OIDC_AUTO_PROVISION` as before. Recommended for any server reachable from the internet.
- **The API, database and Nominatim ports are published on the host's loopback address only** in the production and TrueNAS compose files. The frontend reaches the API over the container network, so nothing changes for a standard setup. If another machine connects to one of those ports directly (for example a reverse proxy on a different host pointed at the API port), set `INTERNAL_BIND_ADDRESS=0.0.0.0` before updating.
- **The web app is served with a Content-Security-Policy** that only allows scripts from the app itself.
- **Android app: device backup is turned off**, so the offline copy of a trip and the documents in the vault are no longer included in Google backups. Applies to release builds from this version on; a local `mobile/app.json` needs `"allowBackup": false` added under `android`.
- **Signing in with an email that has no account now takes as long as a wrong password**, so response time no longer reveals which emails are registered.
- **New `TRUST_PROXY` setting** (default `1`) for the number of reverse proxies in front of the backend. Set it to `2` when a TLS proxy or tunnel sits in front of the bundled nginx; otherwise every visitor is rate-limited as one address.
- **Mobile app: plain `http` servers are refused unless they are on your local network** (private addresses, `.local` names, `localhost`). This applies to typing a server address and to scanning a pairing code.
- **Immich asset and album ids are checked before they are sent to the Immich server.**
- The release workflow's third-party release action is pinned to an exact commit.
- Updated dependencies with known vulnerabilities to patched versions, including Zod 4 everywhere and Prisma 7.10, bcrypt 6, node-cron 4 and Nodemailer 10 on the backend. The Prisma update needs no database changes.

### Fixed

- **Share links, the calendar subscription feed and accepting an invitation work again without being signed in.** They were answering "No token provided" because a sign-in check meant for collaboration routes was also applied to them.
- **The list of trips shared with you loads again.** The request was being read as a trip id.
- **Restoring a backup no longer fails when the trip has map coordinates or costs.** Backup files store those values as text, and restore refused them with "Validation failed". Existing backup files restore without being re-created.
- **Creating a checklist for a trip works again.** It was failing with a server error; checklists not attached to a trip were unaffected.
- **Offline features no longer stop working after the first visit.** Saved drafts, the offline copy of trips, queued offline edits and the offline map cache share one browser database. It could be upgraded on first load in a way that made every later load fail to open it. Browsers already in that state recover on their own with this version.
- **Deleting a trip now removes its photo and video files from the server.** Only the database records were removed before, so the files stayed in the uploads folder. Files left behind by trips deleted before this version are not cleaned up.
- **Album suggestions for a trip that does not exist return "not found"** instead of a server error.

## [7.2.0] - 2026-11-15

### Added

- **Mobile: Food nearby.** A new screen, reached from a button on Today or from Quick capture, searches for restaurants, cafés, bars and bakeries around you, with a dietary restriction to apply (vegetarian, vegan, halal, kosher, gluten-free, lactose-free or pescatarian) and a distance of 500 m, 1 km or 2 km. Results show how well each place fits the diet, whether it is open now and how far away it is, with directions, call, website, **Log a meal here** and **Save to trip**. It remembers your last diet and distance. The data is OpenStreetMap, which records diets only where someone added them, so many places show as "not confirmed" and are listed separately, after the ones that match. It needs a connection. New backend endpoint `GET /api/places/food` and an optional `OVERPASS_URL` setting for the map server(s).
- **Mobile: Food nearby can search anywhere.** It still defaults to where you are, but **Another place** lets you type a city, address or landmark (or tap a place already on the trip) and search around that instead; **My location** switches back. The chosen place is not remembered, so the next visit starts from where you are. New backend endpoint `GET /api/places/search` and an optional `PLACE_SEARCH_URL` setting.
- **Mobile: Map to.** Locations, lodging, activities, custom items and meals have a **Map to** button on the timeline, the by-type lists and the item screen that starts Google Maps navigation straight away. Transportation shows **Map to destination** and navigates to where the journey ends (driving for a car, taxi or flight, transit for a train, bus or ferry, walking or cycling for those). An item with no address or coordinates, directly or through a linked place, has no button.
- **Deadlines no longer need a booking.** In a trip's Deadlines tab, leave Booking on "Not attached to a booking" and give the deadline a title to keep track of something that is not part of the plan, such as renewing a passport. Add Deadline also works on a trip with no lodging, transportation or activities yet. Standalone deadlines show up in the dashboard widget, the trip health check, push reminders, and backups and restores, named by their title.

### Fixed

- **Clicking Add twice no longer adds something twice.** After pressing Add on a new location, lodging, transportation, journal entry, travel document, companion or tag, there was a pause (the request, then a reload of the list) before the form closed, and a second click in that window created a duplicate. The button is now disabled and reads "Saving..." until the form closes, and a second submit by any route (Enter, Ctrl+S, Save & Add Another) is ignored.

## [7.1.2] - 2026-11-14

### Changed

- **The trip list is ordered by what is current, not just by date.** "Newest First" and "Oldest First" put the current trip first (one marked In Progress, or a Planning/Planned trip whose dates cover today), then Dream, Planning and Planned trips, then Completed, then Cancelled, with dated trips ahead of undated ones inside each group. A Planning trip with no dates no longer sits below finished trips. "By Status" now runs In Progress, Planned, Planning, Dream, Completed, Cancelled instead of alphabetically. The mobile Trips list and its choice of current trip follow the same rule.

### Fixed

- **The mobile menu was unusable on phones.** The drawer opened as a short strip with its navigation links squashed away and no dimming over the page, so Settings and the other pages were hard to reach. The drawer and its overlay now fill the screen.
- **The New Trip form's "Begin Your Journey" button overflowed on narrow screens.** The two buttons now size to their labels, and the label wraps rather than spilling out of the button on the narrowest phones.

## [7.1.1] - 2026-11-14

### Added

- **Icelandic** phrase book (60 phrases), available in Edit Trip on the web and in the mobile Vault.
- **Pronunciation guides** for the Latin-script phrase books (French, Spanish, Italian, German, Portuguese, Dutch, Vietnamese and Icelandic): an English-style respelling under each phrase, with capitals marking the stressed syllable. Portuguese follows Brazilian speech. The guides are approximate, and Vietnamese does not show tones.

### Changed

- **Mobile times are AM/PM.** The Today clock, timeline rows, Next Up, camera-roll groups, sync times and the home-screen widget now read `2:05 PM` instead of `14:05`, and the Android time picker in forms is 12-hour to match.
- **The web app shows AM/PM everywhere it formats a time.** Eight places (the custom item card and manager, the entity detail modal, photo details, the public trip page, the flight "Updated" time, map transport popups and the sync conflict dialog) followed the browser's regional setting and showed 24-hour time in some regions. The browser's own date and time form inputs still follow the operating system.

### Fixed

- **Mobile: the system navigation buttons covered the bottom of screens** such as Quick capture and every form. Screens outside the tab bar now leave room for them.
- **Mobile: some text rendered blank or clipped on a Samsung phone.** The Phrasebook button showed only its emoji and the Hindi language chip lost its native name. A button's leading emoji is now drawn separately from its words, and chip detail text uses a normal weight.
- **Phrase books had their accents stripped** in French, Spanish, Italian, Portuguese, German, Dutch and Vietnamese ("Si" for "Sí", "Xin chao" for "Xin chào", "Francais" for "Français"). They are restored, along with Spanish inverted punctuation, and the language names now read Français, Español, Português and Tiếng Việt. Phones pick this up on their next sync.
- **Phrase book wording:** Spanish "Call an ambulance" now reads "Llame a una ambulancia", and the Spanish, Italian and Portuguese "Welcome" and the Portuguese "Nice to meet you" show both gendered forms, like the rest of those banks.

## [7.1.0] - 2026-11-14

### Added

- **Trip languages** can be set from Edit Trip, which loads the phrase book for that trip. Nothing in the web app could set one before.
- **Mobile: browse any day.** Today has a day strip with previous/next arrows and a Back to today button, so past and future days of the trip can be opened. Unscheduled items are listed under the day, each with an Add to this day button.
- **Mobile: meal photos.** Logging a meal has a Photos section; Add photo offers the camera or the photo library. Photos queue offline, upload once the meal syncs, and are attached to it.
- **Mobile: phrasebook languages.** Add or remove a trip's languages from Vault > Phrases; the phrases are cached for offline use.
- **Mobile: Trips screen** lists every trip on the server, including trips shared with you. Keep any trip on the phone, swipe to remove one with an Undo bar, and restore removed trips from Not on this phone.
- **Mobile: Travel Life logo** for the app icon, adaptive icon (including the themed icon) and splash screen.

### Changed

- **Node 26 (current LTS)** replaces Node 22 in every Dockerfile and in CI; `@types/node` is `^26` in the backend and frontend. Images must be rebuilt to pick it up (the release does this).
- **Mobile sync** now also runs every 60 seconds while the app is open, and the Today screen shows how many edits are waiting and when sync has a problem.

### Fixed

- **Mobile: trips shared with you never downloaded**, and trips that ended more than 30 days ago were dropped with no way to keep them.
- **Mobile: one refused trip stopped every other trip from syncing.** A trip the server refuses (access revoked, deleted) no longer blocks the rest.
- **Mobile: an expired session was reported as Offline**; it now says to sign in again.
- **Mobile map** hides places marked Exclude from map. After updating, each trip does one full re-sync to learn the setting.

## [7.0.0] - 2026-11-13

### Changed

- **Atlas Planner redesign.** The whole app has a new look and layout: a darker neutral palette, a new logo, and calmer forms.
- **Navigation** is now Today, Trips, Library and Inbox. Library gathers Albums, Places, Food log, Checklists, Travel stats, Trip calendar, Year in review, Trip series and People, and every Library page has the same layout and a link back.
- **Today** is a split view: the day's numbered agenda beside a map with matching pins. The map can show today, the current trip, photos, or the places of every trip.
- **Trip pages** have six sections: Overview, Itinerary, Photos, Plans, Journal and Essentials. Plans holds Places, Activities, Unscheduled, Transport, Lodging, Links and Custom; Essentials holds Budget, Deadlines, Companions, Emergency and Local Norms. Existing `?tab=` links still work.
- **Trip Overview** has a taller route map, a day-by-day list and the next bookings. The Start Planning, Start Trip and Print shortcuts are gone: change status from Edit Trip or the Trips board, and print from the Timeline.
- **Forms** put Name first and give Place its own section. Lodging no longer asks for an address; the linked Place carries it. A stay that already has an address keeps it.
- **Maps** no longer use a dark basemap. Every map shares one full-colour style with English labels where the map data has them.
- **Places visited** now lists the places of trips marked Completed, instead of relying on a per-trip flag that was never cleared when a trip left Completed.

### Added

- **Day Plan** view on a trip: one day's numbered list beside its map, with unscheduled items and a Schedule action.
- **Add and Link**: a new activity or lodging can create and link a Place of the same name, and a new Place can create and link an activity or lodging.
- **Inbox** for saved links and imported bookings waiting for review.
- `GET /locations/visited` accepts `scope=all` to return the places of every trip except cancelled ones.

### Fixed

- The trip Overview showed a lodging check-in at the wrong hour when the stay was in another timezone.
- Dropdown lists in dark mode were white text on light grey.

## [6.2.2] - 2026-11-12

### Fixed

- Light and dark map styles showed "API KEY REQUIRED" tiles because CARTO now requires a free basemaps key. Set `VITE_CARTO_API_KEY` at build time to restore them; without a key the app falls back to OpenStreetMap tiles instead of showing a broken map.

## [6.2.1] - 2026-11-11

### Added

- **Android companion app** with offline sync, built and attached to each GitHub Release as an APK. Includes a user-selectable dark mode.
- **Food log photos.** Attach local or Immich photos to a food log entry; thumbnails open in the same lightbox as trip photos.
- **Year in Review** has an "Include trips still being planned" toggle (off by default). Trips in the Planning phase are now excluded unless it is ticked.
- Shared platform-agnostic travel utilities and entity link rules.

### Changed

- **Trip dashboard Countdown** now counts down on the user's home time zone rather than the destination's.
- Dietary Preferences in Settings no longer offers "Select all".
- Navbar dropdown stacking, input focus ring and empty-state spacing polish.

### Fixed

- Places tab: child locations can now be selected for bulk actions, and "Cancel" exits selection mode without selecting anything first.
- Mobile SSO redirect now requires confirmation.

### Migrations

- `20261111000000_add_mobile_companion`, `20261112000000_add_food_log_entry_photos` and `20261113000000_user_timezone_no_default` (run `npx prisma migrate deploy`).

## [6.2.0] - 2026-11-11

### Added

- **Scheduled backups.** Opt-in nightly per-user JSON backups written to `BACKUP_DIR` with
  daily and weekly retention and atomic writes. Backups are HMAC-signed, so they can be
  restored and are tamper-checked.
- **Booking deadline tracker.** New `booking_deadlines` table, CRUD and upcoming API, hourly
  push reminders, a Health Check rule, backup/restore support, a Deadlines tab and a
  dashboard widget.
- **Food log** for recording what you ate on a trip.
- Immich videos show a loading spinner while the original downloads.

### Fixed

- **Light mode survives a page load.** The theme was force-reset to dark on every boot; the
  stored theme is now applied, defaulting to dark.
- **`sky-*` Tailwind utilities render again** (the Planned status badge had no background).
- **Travel Stats no longer shows "NaN"** for photos, and loads its per-trip data in parallel.
- **Trip dashboard no longer contradicts itself** for a trip whose dates have passed but whose
  status is still Planning.
- Date ranges consistently include the year across dashboard widgets and Year in Review.
- Frontend accessibility pass: contrast fixes across status ribbons, buttons, calendar bars
  and dark-mode captions; content is no longer hidden behind the mobile bottom nav.

### Migrations

Run `npx prisma migrate deploy` before using the new version. New since 6.1.7:

- `20260810000000_add_booking_deadlines`
- `20260811000000_add_food_log`
- `20261108000000_add_upload_path_indexes`

## [6.1.7] - 2026-10-12

### Fixed

- **Clicking a linked photo in the Links panel now opens it in the photo lightbox** instead
  of navigating away to the trip's photos tab.
- **Albums sidebar no longer stacks above overlays on desktop.** The mobile drawer's
  `z-40` and transform now reset at the `md` breakpoint.

## [6.1.6] - 2026-10-12

### Fixed

- **Linking an Immich video no longer drops its duration when Immich reports it as a
  number.** Duration parsing assumed a `HH:MM:SS` string and threw on numeric values.
- **Photo date grouping no longer fails with a Postgres GROUP BY error.** The timezone
  parameter made the `SELECT` and `GROUP BY` expressions differ; the query now groups by
  column position.

## [6.1.4] - 2026-08-02

### Added

- **Locations can be excluded from maps.** A location can now be flagged to keep it off
  trip maps, so a far-off origin like home stays recorded without stretching the map's
  auto-fit bounds to span the whole journey. Excluded locations get no marker and no
  contribution to bounds or zoom on the trip map, dashboard preview, and public trip map,
  while still appearing in lists and counts. The flag is a checkbox in the location form,
  backed by a new `exclude_from_map` column and carried through the create/update schemas
  and the public trip (share) serializer.

### Fixed

- **Printing the timeline no longer produces a blank page.** Any print invoked outside the
  app's own Print button — Ctrl+P, the browser menu, or mobile "Save as PDF" — printed a
  blank page, because the `@media print` rules hid the whole app while the printable
  itinerary was mounted lazily and only when the in-app button ran. The printable itinerary
  is now mounted permanently (hidden on screen, revealed only under `@media print`) and
  populated from data already fetched, so every route to print produces the paper version
  with no extra API calls.
- **Long location names wrap instead of overflowing on phones.** The compact location card
  heading truncated "Name · postalcode, country" on a single line through a broken flex
  chain, letting long names run outside the card; it now wraps with `break-words` inside a
  constrained, filling width. The trip page also reclaims horizontal space on mobile with
  responsive outer padding and a tighter Places panel on small screens.

## [6.1.3] - 2026-08-02

### Fixed

- **Printed itinerary and journal dates no longer shift by a day.** Two calendar-date
  values were being parsed as UTC midnight and then formatted or converted through a
  timezone, rendering the previous day for viewers west of UTC and drifting journal
  entries a day further east on every edit. The print itinerary's day headers and trip
  date range now go through the date-only formatter that keeps the intended day, and
  journal entry dates are stored pinned to UTC midnight and edited with a plain `date`
  input, so the day you see is the day that is saved.
- **The location search map behaves on phones.** In the bottom-sheet Add/Edit Location
  modal, the embedded search map no longer hijacks one-finger drags — it stays locked
  until tapped so a drag over it scrolls the form, matching the standard embed-map
  gesture, while desktop stays fully interactive. The map now uses the app's theme-aware
  tiles and the "Selected" info box and helper text gain dark-mode variants and wrap long
  addresses instead of overflowing narrow screens.

## [6.1.2] - 2026-07-31

### Changed

- **Modals open as bottom sheets on phones.** Below the `sm` breakpoint a modal now
  anchors to the bottom of the screen at full width with a rounded top edge, a drag-handle
  affordance and a slide-up entrance, instead of floating as a centered card inset by
  16 px on every side — space a long form could not afford. Padding tightens (`px-4 py-3`
  against the desktop `p-6`), the title drops to `text-lg`, and the panel is allowed 92%
  of the viewport rather than 90%. Height is measured in `dvh` with a `vh` fallback, so
  the sheet accounts for the browser's collapsing URL bar instead of being cut off by it,
  and the footer and unfootered content pad to `env(safe-area-inset-bottom)` so the
  buttons clear the home indicator on notched devices. Content scrolls with
  `overscroll-contain`, keeping a scroll gesture inside the sheet rather than dragging the
  page behind it. `FormModalFooter`'s Cancel and Save split the full width on phones and
  stack under any left-hand content, rather than crowding onto one row. The entrance
  animation moved from Tailwind's `animate-in` utilities to named keyframes so the global
  `prefers-reduced-motion` rule suppresses it. Desktop layout is unchanged.

### Documentation

- Added a `claude.yml` GitHub Actions workflow so Claude responds to `@claude` mentions in
  issues and pull request reviews.

## [6.1.1] - 2026-07-31

### Added

- **Album suggestions say what they are and show you.** Each suggestion now carries a
  plain-language description — how many photos and videos, when they were taken, where,
  and the actual rule that grouped them ("within 2 hours of the one before it", "inside
  the same 500 m radius") — plus a thumbnail that opens a 3×3 preview grid on hover or
  tap, so a suggestion can be judged before the album exists. A location cluster is named
  after the nearest recorded trip location within 1 km rather than a coordinate pair, and
  falls back to `Location (48.86, 2.29)` only when nothing is close enough. Captions are
  quoted verbatim (two at most, duplicates collapsed) because they are the only real
  signal of what is *in* the pictures — nothing is inferred from image content. Times
  render in the trip's zone through the standard resolver, not UTC. The preview samples
  evenly across the group instead of taking the first nine, so the grid shows the whole
  span, and only the first thumbnail loads up front — a screen of suggestions no longer
  fetches 45 Immich thumbnails before anyone hovers.

### Changed

- **Schedule forms now suggest the missing half of a time range an hour away, in both
  directions.** Entering a start offered an end only in `ActivityForm`, and elsewhere the
  "auto-fill" copied the date across verbatim, producing a zero-length range; entering an
  end offered nothing anywhere. Both directions now derive across activities,
  transportation, unscheduled items and the timeline edit modal, sharing one
  `useTimeRangeDefaults` hook. The hook tracks *which* side it filled, so a suggestion is
  replaceable but anything you typed, restored from a draft, or loaded from a saved record
  is never overwritten — including the chained departure a connecting leg inherits, which
  encodes a real layover buffer and previously would have been dragged back to
  arrival-minus-an-hour. The old `ActivityForm` effect is gone: it watched the start and
  so refilled an end the moment you cleared it. Date arithmetic runs through `Date.UTC`,
  so "one hour later" stays one hour across a DST boundary in the browser's zone.

## [6.1.0] - 2026-07-27

### Added

- **Emergency card.** A per-trip record of the details you need when something goes wrong
  and the phone may be dead or stolen: insurance provider, policy number, assistance line
  and embassy contact (`TripEmergencyInfo`), alongside new `medicalNotes` and `allergies`
  on `TravelCompanion`. Local emergency numbers come from a bundled 123-country snapshot
  (`constants/countryFacts.ts`) and the destination resolves **client-side**, so the card's
  core content never sits behind the network; it is cached in IndexedDB via a new
  `emergencyCards` store and prints through the existing `print-*-wrapper` portal, with
  allergies set in underlined bold rather than red so they survive a monochrome printer.
  The country is `Trip.countryCode` — the same column the local norms card reads — so a
  correction on either card holds for both. Embassy details are user-entered rather than
  bundled, because "nearest embassy" is a per-(passport, destination) pair and far too
  large to ship offline. Companion medical fields are owner-only, nulled for collaborators
  behind an explicit flag so the card never implies nothing was recorded, and a missing
  emergency number is dropped rather than rendered as "none".
- **Local norms card.** Plug type and voltage, tipping convention, and emergency numbers
  for the trip's destination, read from the same bundled country snapshot — frontend-only
  by design, so it needs no migration and works with the radio off. No country column
  exists on `Location`, so `useTripCountries` tallies candidates from every location
  address; a trip spanning several countries renders a chip row with per-country location
  counts instead of silently picking one, and a trip that resolves none offers the full
  123-country picker rather than an empty card. Viewing another country of a multi-country
  trip stays local and instant, while *correcting* the country writes the shared
  `Trip.countryCode`. Japan's 50/60Hz and Brazil's 127/220V mixed grids carry explicit
  per-country notes.

### Fixed

- **Offline features threw `NotFoundError: One of the specified object stores was not
  found` for anyone whose browser held an older copy of the database.** IndexedDB runs
  `upgrade` only when the version number changes, so a browser that created
  `travel-life-offline` at v1 from an earlier store list keeps that list forever — every
  transaction naming a store added later (`syncQueue`, `syncConflicts`, …) throws, which
  broke sign-in sync reconciliation, the pending-change count and the conflict list.
  `getDb()` now compares the open database against `STORE_NAMES` and, when anything is
  missing, reopens one version higher to re-run the (idempotent) upgrade, creating just the
  missing stores and preserving existing data. Bumping `DB_VERSION` was never sufficient
  here and is no longer how new stores reach existing clients.

### Documentation

- `DEPLOYMENT.md` documents CDN configuration: `sw.js`, `registerSW.js`,
  `manifest.webmanifest` and `index.html` must not be edge-cached, why a cached `sw.js`
  breaks the PWA permanently (its precache manifest names asset filenames that the next
  deploy deletes), and the one-time purge required when upgrading from 6.0.0 or earlier,
  which served `sw.js` with a one-year immutable cache.
- New [Code Conventions](docs/architecture/CODE_CONVENTIONS.md) guide, listed in the
  documentation index and flagged in `CLAUDE.md` as required reading before writing code.

### Database

- Migration `20260729000000_add_emergency_card` adds `TripEmergencyInfo` and the
  `medicalNotes` / `allergies` columns on `TravelCompanion`. Run
  `npx prisma migrate deploy` against the target database as part of the deploy.

## [6.0.3] - 2026-07-27

### Changed

- `release.ps1` no longer builds Docker images. The step was labelled "final
  verification" but built *different* images than CI publishes — the frontend from
  `Dockerfile.prod.truenas` (hardcoding `VITE_API_URL=/api`) rather than CI's
  `Dockerfile.prod` (which takes it as a build-arg). That is precisely how the 6.0.2
  localhost bug shipped: the local build passed, and its success was read as evidence the
  release was sound. CI building the tagged commit from a clean checkout is the only real
  gate. `build.truenas.ps1` remains for building images by hand, and now states plainly
  that its output must not be pushed and does not verify a release.

### Fixed

- **Uploaded images rendered as broken images behind nginx.** Both nginx configs cache
  static assets with a regex location (`~* \.(js|css|png|jpg|...)$`), and nginx picks a
  matching regex location over a plain prefix location. `/uploads/` and `/api/` were plain
  prefixes, so every proxied path ending in one of those extensions — including trip cover
  images, which are always re-encoded to `.jpg` — skipped the proxy and was looked up in
  the SPA's document root, where it does not exist. Both locations are now `^~`, which
  stops regex evaluation. Only affects deployments served through the frontend image's
  nginx; local dev talks to the backend directly.

- **Long text broke out of buttons, cards and badges on mobile.** Audited at ~412px
  (Galaxy S25 Ultra). Two distinct causes. Long unbroken strings — emails, phone numbers,
  confirmation and booking reference numbers, link hostnames, tag names, trip/album/
  checklist titles, usernames — have no wrap opportunity, so they set a min-content width
  wider than their container and ran past its edge; these now carry `break-words` /
  `break-all` / `truncate`, with `min-w-0` on the flex wrapper and `shrink-0` on sibling
  actions so a long name can no longer shove buttons off-screen. Separately, the
  Edit/Delete action rows on locations, activities, lodging and transportation packed up
  to six controls onto one non-wrapping line; since the buttons carry `whitespace-nowrap`
  the row's min-content width is fixed, so when it did not fit it ran past the card edge
  instead of reflowing. Sub-locations hit this first, rendering the same six controls in a
  card that is already visually inset. Those rows now wrap. Presentation only — no logic
  or data changes.

## [6.0.2] - 2026-07-26

### Fixed

- **The published frontend image called `http://localhost:5000/api` (regression in 6.0.0).**
  Every request from the browser failed with `ERR_CONNECTION_REFUSED`, so login, silent
  refresh and the SSO button (which hides itself when `/auth/oidc/config` fails) were all
  broken. `release.yml` passed `VITE_API_URL=${{ vars.VITE_API_URL || 'http://localhost:5000/api' }}`,
  and with the repository variable unset that localhost default was baked into the bundle.
  6.0.0 is the release where CI became the image publisher; before that `build.truenas.ps1`
  used `Dockerfile.prod.truenas`, which hardcodes `/api`, which is why 5.6.1 was unaffected.
  The default is now `/api` and `/uploads` — the frontend image's nginx proxies both, so
  relative URLs are correct for every deployment, and these values cannot be changed after
  build time.

## [6.0.1] - 2026-07-26

### Fixed

- **Login loop after signing in (regression in 6.0.0).** 6.0.0 made refresh tokens
  single-use and treats a second presentation as token theft, bumping `passwordVersion` to
  invalidate every session for that user. But the app has two independent refresh paths —
  the axios 401 interceptor (`/auth/refresh`) and silent refresh (`/auth/silent-refresh`)
  — which race on page load and legitimately present the same cookie. The second was
  flagged as theft, so a successful sign-in immediately invalidated itself and bounced the
  user back to `/login`, permanently. `claimToken` now distinguishes a concurrent replay
  inside a short grace window from genuine reuse: the in-flight rotation result is
  replayed for honest clients, while a genuine replay outside the window still invalidates
  every session.

- The frontend container was reported `unhealthy` while serving traffic normally. Its
  healthcheck probed `http://localhost:80`, and `wget` resolves `localhost` to `::1` first
  while nginx's `listen 80` binds IPv4 only, so every probe got `Connection refused`. All
  frontend healthchecks (both Dockerfiles and all three compose files) now probe
  `http://127.0.0.1:80/health`.
- The PWA could get permanently stuck on an old build. Both nginx configs matched `sw.js`
  with the `\.(js|css|…)$` rule and served the service worker as
  `Cache-Control: public, immutable` with a one-year expiry. `sw.js`, `registerSW.js`,
  `manifest.webmanifest` and `index.html` have stable (non-content-hashed) filenames, so a
  long cache pins clients to whatever build they first loaded. They are now served
  `no-cache` via exact-match locations; the content-hashed assets keep the immutable cache.
- `release.ps1` no longer corrupts non-ASCII characters when promoting the changelog.
  `Get-Content -Raw` without `-Encoding UTF8` reads UTF-8 as the system ANSI codepage and
  `WriteAllText` re-encodes it, double-encoding every em-dash and accent — which CI then
  publishes verbatim as the GitHub Release body (visible in the 6.0.0 release notes).
- The TrueNAS compose files defaulted to `${APP_VERSION:-v5.6.1}` after 6.0.0 shipped, so
  a deploy without `APP_VERSION` set would silently bring up the previous release. Both
  files now default to the current version, and bumping them is a documented release step.

### Documentation

- `backend/prisma/migrations/README.md` documents recovery from a failed baseline
  (`P3009`). The previous text implied `migrate resolve --applied` alone was enough;
  Prisma rejects that once the migration is recorded as failed, and `--rolled-back` must
  come first. Includes the one-off container form for a crash-looping backend.
- `BUILD_AND_PUSH.md`: dropped the "re-push to registry" and manual `docker login`
  remedies that contradicted CI-only publishing, and added migration steps to deploy.

## [6.0.0] - 2026-07-26

### Added

- Travel partner requests: a partnership must now be accepted by the recipient before it
  takes effect. Accepting is the only operation permitted to write both users' records.

### Security

- Setting a travel partner no longer writes the *other* user's record. Previously
  `updateTravelPartnerSettings` wrote the link bidirectionally, which let a user grant
  themselves collaborator access to every trip the other person subsequently created —
  including lodging confirmations, expenses, journal entries and photos. Consent is now
  required via a travel partner request.

### Environment — action required before deploying

- `JWT_SECRET` and `JWT_REFRESH_SECRET` are now validated at startup and must be at least
  32 characters and not a well-known placeholder. Tokens are HS256, so the signing key is
  offline-crackable from a single issued token — presence alone was not enough. **A backend
  with a shorter secret will refuse to start** (`JWT_SECRET is too weak`). Generate
  replacements with `openssl rand -base64 48`. The check is skipped only under
  `NODE_ENV=test`. Note that changing either secret invalidates all existing sessions and
  refresh tokens, so every user must sign in again.

### Migrations — action required before deploying

- Adds a baseline migration, `00000000000000_init`, that creates the entire schema from
  empty. **Every database that already contains data must have it marked as applied once,
  before the next `prisma migrate deploy`:** `npx prisma migrate resolve --applied
  00000000000000_init`. Skipping this aborts the deploy on a guard (nothing is damaged,
  but no later migration is applied). See `backend/prisma/migrations/README.md`.
- Also adds: a uniqueness constraint on weather data per trip/date, a trip-expense
  trip/date index, a trip-expense amount check constraint, a PostGIS coordinate backfill,
  and the travel partner request tables.

### Fixed

- Release pipeline: `release.ps1` now aborts when the backend or frontend verification
  build fails (previously the failure was silently swallowed and the release continued).
- `release.sh` is runnable again: it reads the current version from
  `backend/package.json` instead of a non-existent `VERSION` file, strips a leading `v`
  from explicit versions (`./release.sh v5.6.1` no longer tags `vv5.6.1`), and no longer
  aborts mid-bump on a missing changelog.
- `build.sh` builds correct image references when `DOCKER_REGISTRY` is set (missing `/`
  separator produced tags like `ghcr.io/dsbagictravel-life-backend`).
- The release workflow no longer fails when a changelog section is missing.
- CI runs the backend test suite for real and type-checks both packages instead of
  swallowing failures.
- TrueNAS compose files deploy a pinned `${APP_VERSION}` image instead of `:latest`.

### Changed

- CI (`.github/workflows/release.yml`) is now the single publisher of container images.
  `release.ps1` / `release.sh` build images locally for verification only.
- Removed the one-off `fix-migration.ps1` / `fix-migration.sh` /
  `fix-journal-associations-migration.sql` hotfix scripts.

## [5.6.1] - 2026-07-25

### Added

- Bulk actions for saved links.
- Year in Review widget.
- Multi-currency budgets.
- Opening-hours warnings for locations.
- Transit deep links.

### Fixed

- Opening-hours service failed to compile under the relaxed production build
  (discriminated-union narrowing without `strictNullChecks`).

## [5.6.0] - 2026-07-25

### Added

- Saved links, with ingest of links sent by email.
- Trip cover images.
- OIDC single sign-on: PKCE support for public clients (client secret optional),
  `DISABLE_PASSWORD_LOGIN` for SSO-only mode with a lockout guard, and `OIDC_TRUST_EMAIL`
  for identity providers that omit `email_verified`.

### Fixed

- Actionable errors surfaced for OIDC discovery and token-exchange failures.
- `BASE_URL`, `FRONTEND_URL`, OIDC and VAPID variables are passed through to the backend
  in the production compose file.

---

Releases before 5.6.0 predate this changelog; see the git history and the
[tag list](https://github.com/dsbaciga/travel-life/tags).
