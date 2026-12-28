# Travel Life User Guide

Welcome to Travel Life, your comprehensive travel documentation application. This guide will help you get the most out of the application.

## Table of Contents

1. [Getting Started](#getting-started)
2. [Managing Trips](#managing-trips)
3. [Places](#places)
4. [Photos & Albums](#photos--albums)
5. [Transportation](#transportation)
6. [Lodging](#lodging)
7. [Activities](#activities)
8. [Journal Entries](#journal-entries)
9. [Timeline View](#timeline-view)
10. [Entity Linking](#entity-linking)
11. [Tags & Companions](#tags--companions)
12. [PDF Import](#pdf-import)
13. [Today and the Library](#today-and-the-library)
14. [Trip Page and Itinerary Views](#trip-page-and-itinerary-views)
15. [Food Log](#food-log)
16. [Deadlines](#deadlines)
17. [Emergency Info](#emergency-info)
18. [Inbox: Saved Links and Email Ingest](#inbox-saved-links-and-email-ingest)
19. [Trip Series](#trip-series)
20. [Year in Review](#year-in-review)
21. [Search](#search)
22. [Settings](#settings)
23. [Calendar Feed](#calendar-feed)
24. [Push Notifications](#push-notifications)
25. [Mobile Companion App](#mobile-companion-app)
26. [Offline Use and Installing the App](#offline-use-and-installing-the-app)
27. [Backups](#backups)
28. [Keyboard Shortcuts](#keyboard-shortcuts)

---

## Getting Started

### Creating Your Account

1. Navigate to the application URL
2. Click **Register**
3. Enter your username, email, and password
4. Click **Create Account**

### First Login

After logging in, you land on **Today**, which shows what is happening now and next
across your trips. If you're new, it will be mostly empty until you create a trip.

### Single Sign-On

If your administrator has enabled single sign-on, the login page shows an extra button
(its text is set by the administrator) that signs you in through your identity provider.
Depending on how the server is configured, the password form may be hidden, and
registration may be closed, in which case the login page says so and accounts are
created by invitation (see **Settings > Invites**). If sign-in fails you will see a
message such as "Single sign-on was cancelled" or "No account exists for this sign-in.
Contact your administrator."


### Setting Up Your Profile

1. Open **Settings**
2. On the **Account** tab, configure:
   - **Name** and **Change Password**
   - **Timezone**: Your home timezone for dual-timezone display
   - **Home Currency**
   - **Dietary Preferences**
   - **Appearance**: Light or Dark mode
3. Connect services such as Immich and weather on the **Integrations** tab

---

## Managing Trips

### Creating a Trip

1. From the **Trips** page, click **+ New Trip**
2. Enter trip details:
   - **Title**: Give your trip a name
   - **Dates**: Start and end dates (optional for dream trips)
   - **Status**: Dream, Planning, Planned, etc.
   - **Description**: Trip overview
   - **Trip currency**: What new costs on the trip start in (totals stay in your home currency)
3. Click **Create**

### Trip Statuses

| Status | Description |
|--------|-------------|
| **Dream** | Wishlist trip you'd like to take someday |
| **Planning** | Actively researching and planning |
| **Planned** | All details finalized, ready to go |
| **In Progress** | Currently on the trip |
| **Completed** | Trip finished |
| **Cancelled** | Trip cancelled |

### Cloning a Trip

Want to reuse a trip's structure?

1. Open the trip
2. Click the **⋮** menu
3. Select **Duplicate Trip**
4. A copy is created with all places, activities, etc.

---

## Places

A place is somewhere on the map: a restaurant, a hotel, a sight. Every activity, stay and
transport leg has one place. There is no separate Places list; you pick or add a place on the
item it belongs to, and see all of them grouped by city.

### Adding a place

1. Open an activity, stay or transport form (or its Details panel in the Chronicle)
2. In the **Place** field, search the trip's places by name or city
3. To add a new one, search for it or paste an address. The place is saved to the trip with its
   coordinates and city

### Seeing places by city

Choose **Places** in the switch at the top of the trip page (**Days**, **Places**, **Photos**,
**Budget**, **Essentials**). Places are grouped by city, and each city lists its places and the items at each one. A place that
nothing points at yet appears under **Saved places**; use **Saved place** to add one without an item.
Older links that say `?tab=locations` open this view.

### Place categories

Create custom categories in **Settings > Tags & Categories**:
- Add categories with custom icons and colors
- Categories help organize and filter places

---

## Photos & Albums

### Uploading Photos

1. Choose **Photos** in the switch at the top of the trip page
2. Click **Add photos**, or drop files anywhere on the page
3. Photos are automatically:
   - Geotagged (if EXIF data present)
   - Timestamped
   - Thumbnailed

### Batch Upload

Upload multiple photos at once:
1. Select multiple files
2. Photos upload in parallel
3. Progress shown for each file

### Creating Albums

1. In **Photos**, open the albums list (the **Albums** button on a phone)
2. Click **+ New Album**
3. Give it a name and description
4. Add photos to the album

### Immich Integration

If you use Immich for photo management:

1. Go to **Settings > Integrations** and find the Immich section
2. Enter your Immich server URL and API key
3. In a trip's **Photos** view, click **Import from Immich**
4. Select photos to import

---

## Transportation

### Adding Transportation

1. Click **Add to Day** in the trip page
2. Choose **Transport**
3. Select type:
   - Flight, Train, Bus, Ferry, Car, Rideshare, Walk, Bike

### Flight-Specific Features

For flights:
- Enter flight number for tracking
- Gate and terminal information
- Baggage claim details
- Real-time status updates (if API configured)

### Connected Segments

For trips with connections (e.g., multi-leg flights):
1. Create the first segment
2. Create additional segments
3. Link them using **Connection Group**

### Distance Calculation

For car, bike, and walking:
- Distances are calculated automatically
- Uses OpenRouteService for road distances
- Falls back to straight-line if not configured

---

## Lodging

### Adding Accommodations

1. Click **Add to Day** in the trip page
2. Choose **Stay**
3. Enter:
   - **Type**: Hotel, Airbnb, Hostel, Camping, etc.
   - **Name**: Property name
   - **Check-in/out dates**
   - **Confirmation number**
   - **Cost**

### Multi-Day Display

Lodging automatically appears on the timeline for each day from check-in to check-out.

---

## Activities

### Adding Activities

1. Click **Add to Day** in the trip page
2. Choose **Activity**
3. Enter:
   - **Name**: Activity name
   - **Category**: Sightseeing, Dining, Adventure, etc.
   - **Time**: Start and end time
   - **Cost**: If applicable
   - **Booking details**

### Activity Categories

Default categories include:
- Sightseeing, Dining, Adventure, Entertainment
- Shopping, Recreation, Cultural, Sports
- Wellness, Tour, Other

Customize categories in **Settings > Tags & Categories**.

### Sub-Activities

Create hierarchical activities:
1. Create a parent activity
2. Create child activities linked to the parent
3. Useful for multi-part experiences

---

## Journal Entries

### Trip-Level Journals

For overall trip reflections:
1. Click **Add to Day** in the trip page
2. Choose **Journal**
3. Leave the day as **No day yet** for a note about the whole trip
4. Write your entry

### Daily Journals

For day-by-day documentation:
1. Select the day, then click **Add to Day**
2. Choose **Journal**
3. Add:
   - Content (rich text supported)
   - Mood
   - Weather notes

### Rich Text Editor

The journal supports:
- **Bold**, *italic*, ~~strikethrough~~
- Headings and lists
- Links and images
- Quote blocks

---

## Timeline View

The day-by-day view of a trip is the **Days** view, described under [Trip Page and Itinerary Views](#trip-page-and-itinerary-views).

### Viewing a trip over time

1. Open a trip and stay on **Days**
2. Pick a day in the day list, or choose **Whole trip** to see every day under its own heading, or **Board** (on a wide screen) to see the days side by side

### Dual Timezone Display

Events show times in:
- **Trip timezone**: Local time at the destination
- **Home timezone**: Your configured timezone, when you turn on **Show home time**

This helps when planning across time zones.

### Filtering

Use the filter row above the day's items to show only one kind of item (for example Transport, Stays,
Activities, Meals, Journal or Custom). In the whole-trip view the filter is kept in the address.

### Printable Itinerary

1. Click **Print** and choose this day or the whole trip, with or without maps
2. A print-friendly version opens
3. Print or save as PDF

---

## Entity Linking

### What is Entity Linking?

Connect any item to any other item:
- Link photos to places where they were taken
- Link activities to their places
- Link journal entries to what they describe

### Creating Links

1. Open any item (photo, activity, etc.)
2. Click the **Link** icon
3. Select what to link to
4. Choose relationship type

### Relationship Types

| Type | Use For |
|------|---------|
| Related | General connection |
| Taken At | Photo at location |
| Occurred At | Activity at location |
| Part Of | Sub-items |
| Documents | Journal about something |
| Featured In | Photo in album |

---

## Tags & Companions

### Using Tags

Organize trips with tags:
1. Go to **Settings > Tags & Categories**
2. Create tags (e.g., "Beach", "City", "Road Trip")
3. Assign tags to trips from the trip settings

### Travel Companions

Track who you travel with:
1. Open **Library > Companions**
2. Add companions (family, friends, etc.). Click a card to open that person's page; the menu in its corner has their trips, Edit and Delete
3. Assign companions to trips (a trip's **Companions** section, under **Essentials**, lists who is on it)

---

## PDF Import

Travel Life can extract trip details directly from PDF documents such as airline
booking confirmations, hotel reservations, and itineraries, so you don't have to
type everything in by hand.

### Importing a PDF

1. Open a trip and click **Import PDF** in the trip header (on a phone, it is in the
   trip's **⋮** menu)
2. Select or drag in a PDF document (e.g. a booking confirmation or itinerary)
3. The application uploads the PDF and uses AI to extract structured data such
   as flights, lodging, activities, and dates

### Reviewing Extracted Data

Before anything is saved, you review what the AI found:

1. The extracted items are shown grouped by type (transportation, lodging,
   activities, etc.)
2. Check each item for accuracy and edit any fields that need correcting
3. Deselect any items you don't want to import
4. Choose the trip to import into (or create a new trip)
5. Click **Import** to add the reviewed items to your trip

Extracted bookings that you have not accepted or rejected yet wait in the **Inbox**
(see [Inbox](#inbox-saved-links-and-email-ingest)), where the Inbox badge counts them.

> Booking import relies on the AI/LLM service being configured. If AI features are
> disabled or no LLM API key is set, booking import will be unavailable. See the
> **AI / LLM** entry under [External Services](#external-services).

---

## Today and the Library

### Today

**Today** (the first item in the navigation) is the landing page. It shows an agenda,
upcoming trips, booking deadlines that are due soon, an "on this day" memory and a Year in
Review card, with a map beside the agenda on large screens. On a phone the map sits above
the agenda and can be made larger or smaller with the **Larger map** / **Smaller map**
button. Pending trip invitations also appear here.

### Navigation

The app has four main destinations: **Today**, **Trips**, **Library** and **Inbox**. On a
phone the bottom bar shows Today, Trips, **Log**, Library and Inbox. **Log** opens a quick
capture sheet for adding photos, a place, a journal entry, a stay or transport.

### Library

**Library** collects everything that spans trips: albums, Places Visited, the Food Log
("Best Meals"), checklists, travel stats, the trip calendar, Year in Review, trip series
and companions. On desktop it is a dropdown; on a phone it opens a hub page. The hub page starts with
your newest photos and, on wider screens, the latest places from your completed trips. Each card shows how much is in it.

---

## Trip Page and Itinerary Views

### One layout

A trip page is the Chronicle: the trip as one story, a day at a time, with a side panel. A switch at
the top of the page changes the view: **Days**, **Places**, **Photos**, **Budget** and **Essentials**.
**Photos**, **Budget** and **Essentials** use the whole width of the page. A link from an older
version of Travel Life (one with `?tab=` in it) opens the matching part of the trip page.

### The Chronicle

The header is compact: title, status and dates, a **Trip details** button that shows the description,
tags, checklists and jet lag calculator, and a **More trip actions** menu.

- **Plan, Go and Relive.** These change what the panel beside the days offers: items to place on a day, a pocket
  reference for the road, and trip memories. The right one is picked from the trip's dates. To look at another,
  open the small menu that shows the current one (**Plan**, **Go** or **Relive**). It is highlighted while you
  are off the automatic one; choose the option marked **From the trip's dates** to go back.
- **Days and Places.** The day list sits beside the day's items. Photos, Budget and Essentials have no day list. Each row shows the time, an icon for
  what it is, the title and small facts such as the place, rating or confirmation number. Items with
  no time of day are grouped under **Also today**. Days are numbered from the trip's first day; a day
  outside the trip's dates is **Before the trip** or **After the trip**. **Places** shows places
  grouped by city.
- **Day, Board or Whole trip.** Show one day, or the whole trip with every day under its own heading, or on a wide screen a **Board** with the days side by side and a **No day yet** column on the left. On the Board, in any phase, drag an item to another day, or onto **No day yet** to take it off its day (activities, custom items and travel only), then use Undo if needed. Click a card to open its details over the board. Printing from the Board prints the whole trip.
- **Details.** Click a row to open **Details**: the item's fields, editable in place. On a phone
  it opens under the row. If you click another item with unsaved edits, you are asked before they
  are discarded.
- **Add to Day.** Adds an activity, transport leg, stay, meal and more to the selected day.
- **Select.** Pick several items to move them to another day or delete them.
- **Print.** Print this day or the whole trip.
- **Side panel.** **Map**, **Details**, **Spend** (the day's spend, with a link to the full budget and settle-up) and **Checklists** (your first checklists and quick links to deadlines, links, companions and more).

The address in your browser records the day, open item, Days or Places view and phase, so you can
copy it, bookmark it, or come back to it with the browser's back button.

### Views and sections

| View | What is in it |
|------|---------------|
| Days | The day's items (or the whole trip) with the map and **Details** beside them |
| Places | Places grouped by city, with the items at each |
| Photos | The photo workspace: gallery, by day, map, highlights and albums |
| Budget | The budget, expenses and settle-up |
| Essentials | Checklists, deadlines, links, companions, the emergency card and local norms, one tab each |

**No day yet** lists the items that have no day: activities and custom items with no start, transport
with no start time, meals and expenses with no date, and journal entries not tied to a day. It sits in
the Plan panel (and under a **No day yet** count in Go and Relive), and each item has a way to put it on
a day.

The Day plan, Day by day, Timeline and per-type list tabs are gone: the Chronicle shows one day beside a
map, or the whole trip day by day, and the filter row narrows it to one kind of item. Old links to them
open the matching part of the trip page.

---

## Food Log

Record dishes you ate and rate them.

1. Open a trip, click **Add to Day** and choose **Meal** (to see every meal, choose **Food log** in **Essentials** quick access)
2. Add an entry: **Restaurant**, **Dish**, **Rating**, an **Order again** checkbox,
   optional **Notes** and photos
3. Optionally link the entry to one of the trip's activities or places

To browse every rated dish across all trips, open **Library > Food Log** ("Best Meals").
You can search by dish, restaurant or note, set a **Minimum rating**, or show only dishes
marked order again.

---

## Deadlines

Track dates you must not miss, such as the end of free cancellation.

1. Open a trip and choose **Essentials**, then **Deadlines**
2. Click **Add Deadline**
3. Choose the **Type**: Free cancellation ends, Online check-in opens, Payment due, or
   Other deadline
4. Set the due date and time, an optional **Title** and **Note**, and optionally attach it
   to a lodging, transportation or activity booking (a deadline can also stand alone)

Deadlines that are due soon, including overdue ones, appear on **Today**. On the trip page, **Plan** lists the next
three, and **Go** shows one only when it is due within two days.

---

## Emergency Info

The **Emergency** section (under **Essentials**) is a printable card for when something goes wrong.

- **Local emergency numbers** for the destination country. The country is worked out from
  the trip's places and can be changed. Numbers are only listed when known
- **Travel insurance**: provider, policy number and 24-hour assistance phone
- **Embassy or consulate**: name, phone and address
- **Notes**, and per-companion **allergies** and **medical** details

Click **Print** for a paper version. The insurance, embassy and companion details are
saved on your device after you view them, so the card still opens with no signal, and it
tells you how old the saved copy is.

---

## Inbox: Saved Links and Email Ingest

The **Inbox** holds things that are not on a trip yet:

- **Saved links.** Paste a URL (and optional notes) into the add-link form. Travel Life
  fetches a preview. Assign a link to a trip when you are ready, or delete it. There is
  also an action to delete all unassigned links
- **Imported bookings** parsed from PDFs that still need review (see
  [PDF Import](#pdf-import))

The Inbox badge counts links waiting to be filed plus bookings waiting for review.

### Saving links by email

If the administrator has set up the mailbox, you can forward a link to it and it appears in
the Inbox. In **Settings > Integrations**, the **Link Ingest** section shows the address
to forward to and a **Trusted senders** list. Mail is accepted only from trusted senders;
your account email is always trusted. If the section says email ingest is not configured,
the server has no mailbox set up.

### Saving links from Chrome

The Travel Life browser extension saves the page you're on, or any link you right-click, to
the Inbox or to a trip.

1. Load it in Chrome from the `extension` folder (see
   [its README](../../extension/README.md#install))
2. In Travel Life, go to **Settings > Integrations > Browser extension**, choose
   **Connect a browser** and copy the connection code
3. Paste it into the extension's options and click **Connect**

Then click the toolbar button and **Save**, press **Alt+Shift+S**, or right-click a page or
link. Choose a trip under **Save to** and the extension remembers it until you change it.
Links that couldn't be saved (no connection, say) wait in the popup so you can try again.

---

## Trip Series

A trip series groups related trips into one longer journey.

1. Open **Library > Trip Series** and create a series, or pick or create one from the
   **Trip Series** field when you edit a trip
2. On a series page, add trips that are not already in a series, move them up or down to
   set their order, or remove them
3. Trips in a series show a badge that links to the series page, and the trip page
   includes navigation within the series

---

## Year in Review

**Library > Year in Review** summarises a calendar year of travel: headline totals, a
**Travel by month** bar, **Highlights** photos, a **Where You Went** map and the year's
trips. Pick the year from the selector, and tick **Include trips still being planned** to
count trips that are not yet completed.

---

## Search

### Global Search

Press **Ctrl+K** (or **Cmd+K** on Mac) to open global search.

Search across:
- Trip names
- Places
- Activities, transport, stays, custom items, meals and expenses
- Journal entries

### Dashboard Filters

Filter trips by:
- Status
- Tags
- Date range

---

## Settings

On a wide screen, the sections are in a list on the left:

- **Profile:** Account
- **Travel data:** Tags and categories, Travel documents
- **Connections:** Integrations, Invite users
- **System & storage:** Backup and restore, Offline & storage

On a phone or small tablet, the same sections are tabs across the top.

### Account

Name, password, timezone, home currency (what trip totals are shown in), dietary preferences and appearance (light or
dark). Choices save as soon as you make them. Your name and password have their own buttons.

### Tags & Categories

Tags, custom place categories (with icons and colors) and activity categories. Changes save as you make them.

### Integrations

Configure the following (several are typically set up by the administrator):

- **Email (SMTP)**
- **Maps app** preference
- **Link Ingest**, **Browser Extension** (see
  [Saving links from Chrome](#saving-links-from-chrome)), **Calendar Feed**, **Mobile App**
  and **Push Notifications**, described in their own sections below

External services:

- **Immich**: Self-hosted photo library
- **OpenWeatherMap**: Weather data
- **AviationStack**: Flight tracking
- **OpenRouteService**: Road distances
- **AI / LLM**: Powers PDF Import and AI-assisted suggestions. Configure the LLM
  API key, base URL, and model in the **LLM (AI) Settings** section of the
  Settings page (typically administered via backend environment variables)

### Backup & Restore

See [Backups](#backups).

---

## Calendar Feed

Subscribe to your trips from Google Calendar, Apple Calendar, Outlook or any calendar app.
The feed is a read-only iCal (.ics) URL with your trips, flights and other transportation,
and lodging stays.

1. Go to **Settings > Integrations > Calendar Feed**
2. Click **Enable Calendar Feed**
3. Click **Copy URL**, then add it in your calendar app (for example Google Calendar:
   Settings, Add calendar, From URL)

**Keep the URL private**: anyone who has it can see your trip schedule. **Rotate Feed URL**
makes the old URL stop working immediately, and **Disable Feed** turns it off.

---

## Push Notifications

Get notified on a device about upcoming trips and tracked flight status changes, even when
the app is closed.

1. Go to **Settings > Integrations > Push Notifications**
2. Click **Enable Push Notifications** and allow notifications in your browser when asked
3. Use **Send Test Notification** to check it works

This is per device and browser. If the section says push is not configured, the
administrator has not set the server's VAPID keys; if it says notifications are blocked,
allow them for the site in your browser settings.

---

## Mobile Companion App

Sign in to the Travel Life companion app by scanning a code instead of typing a password.

1. Install the app on your Android phone from the
   [latest release](https://github.com/dsbaciga/travel-life/releases/latest) (the `.apk` file
   under **Assets**)
2. On the web app, go to **Settings > Integrations > Mobile app**
3. Click **Pair mobile app** to show a QR code
4. Scan it in the companion app. It sets the server address and signs you in

The code works once and expires after 5 minutes (a countdown is shown). **Generate new
code** replaces it and **Hide code** hides it. Treat the code like a password. If it won't
connect, see [the README](../../README.md#if-it-wont-connect).

---

## Offline Use and Installing the App

Travel Life is a progressive web app (PWA), so it can be installed to your home screen.

- On iPhone and iPad in Safari, an install prompt explains how to use **Add to Home Screen**
  (it can be dismissed and stays quiet for a week)
- When you lose your connection, a banner tells you that you are offline
- Changes made offline are queued and synced when you reconnect. If the same item changed
  both on your device and on the server, a conflict list lets you keep your version or the
  server's
- Search keeps working offline against data saved on the device, and the
  [Emergency card](#emergency-info) is kept for offline use

---

## Backups

In **Settings > Backup**:

- **Create Backup** downloads your data as a JSON file: trips with full details, photo
  metadata (not the photo files themselves), journal entries and albums, tags, companions
  and custom categories, and your settings. Immich photo references are preserved
- **Restore from Backup** imports a backup file
- **Backup Best Practices** lists recommendations

Because photo files are not in the JSON, back those up separately.

---

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+K` (`Cmd+K` on Mac) | Open global search |
| `Ctrl+S` (`Cmd+S` on Mac) | Save, while an add or edit form is open |
| `Escape` | Close modal/panel |
| `?` | Show keyboard shortcuts help |
| `[` / `]` | Previous / next day, in the Trip Chronicle |
| `t` | Go to today, when today is a day of the trip |
| `a` | Add to the day shown |

Single-key shortcuts do nothing while you are typing in a field or a dialog is open.

---

## Tips & Tricks

### Planning a Trip

1. Start with status **Dream** or **Planning**
2. Add places you want to visit
3. Research and add activities
4. Book transportation and lodging
5. Update status to **Planned**

### During the Trip

1. Change status to **In Progress**
2. Upload photos as you go
3. Write daily journal entries
4. Update activities with actual times

### After the Trip

1. Change status to **Completed**
2. Organize photos into albums
3. Write a trip journal
4. Link photos to places

### Using Places Visited Map

After completing trips, view all your visited places on a global map:
1. Go to **Library > Places Visited**
2. See pins for all places from completed trips

---

## Getting Help

- **In-app help**: Click `?` for keyboard shortcuts
- **Documentation**: You're reading it!
- **Issues**: Report bugs on GitHub

---

## Related Documentation

- [docs/README.md](../README.md) - Documentation index
- [Backend Architecture](../architecture/BACKEND_ARCHITECTURE.md) - Technical documentation
