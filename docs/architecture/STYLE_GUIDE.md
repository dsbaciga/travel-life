# Travel Life UI Style Guide

This document defines the visual design system and UI conventions used throughout the Travel Life application. Follow these guidelines to maintain consistency when building or modifying UI components.

## Table of Contents

1. [Design Philosophy](#design-philosophy)
2. [Color System](#color-system)
3. [Typography](#typography)
4. [Spacing & Layout](#spacing--layout)
5. [Components](#components)
6. [Dark Mode](#dark-mode)
7. [Animations & Transitions](#animations--transitions)
8. [Icons](#icons)
9. [Responsive Design](#responsive-design)
10. [Accessibility](#accessibility)
11. [Print Styles](#print-styles)
12. [Utility Classes](#utility-classes)
13. [Quick Reference](#quick-reference)

---

## Design Philosophy

Travel Life uses a **warm, adventure-inspired design** with these core principles:

- **Compass Gold Theme**: Warm amber/gold tones evoke exploration and adventure
- **Dual-Mode Excellence**: Both light and dark modes are first-class citizens. Dark mode sits on a cool grey that is much less blue than the navy it replaced (the tokens are still named `navy`)
- **Subtle Depth**: Use shadows, glows, and backdrop effects for depth without heaviness
- **Smooth Interactions**: Consistent animations make the UI feel polished and responsive
- **Travel-Centric**: Serif display font (Crimson Pro) adds an elegant, journalistic quality befitting a travel log

---

## Color System

### Primary Colors (Compass Gold)

Light mode primary palette - warm amber tones:

| Token | Hex | Usage |
|-------|-----|-------|
| `primary-50` | `#fef3c7` | Lightest backgrounds, subtle highlights |
| `primary-100` | `#fde68a` | Light backgrounds, skeleton loaders |
| `primary-200` | `#fcd34d` | Hover states, borders |
| `primary-300` | `#fbbf24` | Active states |
| `primary-400` | `#f59e0b` | Medium emphasis |
| `primary-500` | `#D97706` | **Primary actions, buttons** |
| `primary-600` | `#B45309` | Button gradients, hover states |
| `primary-700` | `#92400e` | Strong emphasis |
| `primary-800` | `#78350f` | Text on light backgrounds |
| `primary-900` | `#451a03` | Darkest text |

### Accent Colors

| Token | Hex | Usage |
|-------|-----|-------|
| `accent-50` | `#fffbeb` | Faintest tinted backgrounds, light text on dark accent fills |
| `accent-100` | `#fef3c7` | Light tinted backgrounds, gradient ends |
| `accent-200` | `#fde68a` | Soft highlights, light borders |
| `accent-300` | `#fcd34d` | Light accents |
| `accent-400` | `#fbbf24` | Dark mode primary |
| `accent-500` | `#f59e0b` | Emphasis |
| `accent-600` | `#D97706` | Dark mode gradients |
| `accent-700` | `#B45309` | Strong emphasis, text on light tints |
| `accent-800` | `#92400e` | Dark accent text on light backgrounds |
| `accent-900` | `#78350f` | Darkest accent, dark-mode tinted backgrounds |
| `gold` | `#fbbf24` | Dark mode highlights, glows |

### Neutral Colors

| Token | Hex | Usage |
|-------|-----|-------|
| `cream` | `#faf8f5` | Light mode background (warm paper) |
| `parchment` | `#f2efe9` | Secondary light background (warm). Text links on it use `primary-700`: `primary-600` is only 4.38:1 |
| `warm-gray` | `#e3e5ea` | Borders, dividers (light). Same value as `dusk-200` |
| `charcoal` | `#1e293b` | Primary text (light mode) |
| `slate` | `#526071` | Secondary text (5.6:1 on `parchment`) |

### Dark Mode Colors

| Token | Hex | Usage |
|-------|-----|-------|
| `navy-950` | `#0b0d12` | Darkest chrome (top bar, bottom nav) |
| `navy-900` | `#151820` | Page background |
| `navy-800` | `#242830` | Card backgrounds |
| `navy-700` | `#3b404b` | Elevated surfaces, borders |
| `gold` | `#fbbf24` | Primary accent, highlights |
| `sky` | `#7dd3fc` | Secondary accent (bare `text-sky`, `border-sky`) |
| `warm-gray` | `#e3e5ea` | Body text (dark mode) |

`navy` is no longer navy. It is an alias of the `dusk` ramp, which is defined once as `DUSK`
at the top of `tailwind.config.js`; `warm-gray` reads from the same ramp. Retuning the dark
theme means editing that one scale, nothing else.

| Step | Hex | Step | Hex |
|------|-----|------|-----|
| `dusk-50` | `#f9fafb` | `dusk-500` | `#6d7280` |
| `dusk-100` | `#f3f4f6` | `dusk-600` | `#4e5360` |
| `dusk-200` | `#e3e5ea` | `dusk-700` | `#3b404b` |
| `dusk-300` | `#d1d4db` | `dusk-800` | `#242830` |
| `dusk-400` | `#9da2af` | `dusk-900` | `#151820` |
| | | `dusk-950` | `#0b0d12` |

Raw dark-mode neutrals use `dark:*-dusk-N` (`dark:text-dusk-400`, `dark:border-dusk-700`).
Never use `dark:*-gray-N`, `stone`, `slate` or `zinc` in a `dark:` variant: those bypass the
ramp, and the theme then cannot be retuned in one place.

The ramp is a cool grey, one third of the way from Tailwind's `zinc` to `slate`, and that is
deliberate. Warm greys (`stone`), near-neutral greys and `zinc` were each tried in the app
and read as brown next to the gold accent. The original `slate` read as blue.

`sky` is both a single accent value and the full Tailwind `sky-50`…`sky-950` scale:
`tailwind.config.js` spreads the default scale and adds `DEFAULT`. Define any future flat
accent the same way. A bare `sky: '#7dd3fc'` inside `extend.colors` **replaces** the scale
rather than adding to it, and every `bg-sky-500` / `text-sky-800` in the app then silently
emits no CSS — which is exactly how the Planned status badge ended up rendering with no
background at all.

The related trap: a flat colour token has no numeric steps. `cream`, `parchment`, `charcoal`,
`slate` and `gold` are single values, so `bg-cream-50` or `text-slate-600` emit no CSS and
fail silently. Use the bare name (`bg-cream`, `text-slate`), or a `dusk-N` step for a
neutral. About 100 such dead usages were removed when the dark palette was retuned.

### Status Colors

Trip status has two treatments, both in `src/utils/statusColors.ts`. Use the subtle one
by default. The ribbon is the high-contrast chip used where status has to carry across a
dense scan or sit on a cover photo — `TripCard` (cover ribbon and compact row) and
`TripListView`.

**Subtle** (`tripStatusColors`, via `getTripStatusColor` / `getTripStatusBadgeClasses`):

| Status | Light BG | Dark BG | Text |
|--------|----------|---------|------|
| Dream | `purple-100` | `purple-900` | `purple-800` / `purple-300` |
| Planning | `blue-100` | `blue-900` | `blue-800` / `blue-300` |
| Planned | `sky-100` | `sky-900` | `sky-800` / `sky-300` |
| In Progress | `amber-100` | `amber-900` | `amber-800` / `amber-300` |
| Completed | `green-100` | `green-900` | `green-800` / `green-300` |
| Cancelled | `red-100` | `red-900` | `red-800` / `red-300` |

**Ribbon** (`tripStatusRibbonColors`, via `getTripStatusRibbonColor`) — a solid fill with
white text, same in both themes:

| Status | Background |
|--------|------------|
| Dream | `purple-700` |
| Planning | `blue-700` |
| Planned | `sky-700` |
| In Progress | `amber-700` |
| Completed | `green-700` |
| Cancelled | `red-700` |

Ribbons use the `-700` step, not `-500`. The label is 10-12px uppercase white text, so it
needs 4.5:1, and at `-500` every one of these failed — In Progress 2.15:1, Completed
2.28:1, Planning 3.68:1, Cancelled 3.76:1, Dream 3.96:1. Keep new status colors at `-700`
or darker whenever the fill carries white text.

---

## Typography

### Font Families

```css
font-display: 'Crimson Pro', serif   /* Headings, trip titles */
font-body: 'Manrope', sans-serif     /* UI text, body content */
```

### Usage Guidelines

| Element | Font | Weight | Size |
|---------|------|--------|------|
| Hero titles | `font-display` | `font-bold` | `text-4xl` to `text-7xl` |
| Card titles | `font-display` | `font-bold` | `text-xl` to `text-2xl` |
| Section headings | `font-body` | `font-semibold` | `text-lg` |
| Body text | `font-body` | `font-normal` | `text-base` |
| Labels | `font-body` | `font-medium` | `text-sm` |
| Captions | `font-body` | `font-normal` | `text-xs` |

### Responsive Trip Titles

Use clamp-based sizing for fluid typography:

```css
.trip-title-hero { font-size: clamp(2rem, 5vw, 3.5rem); }
.trip-title-card { font-size: clamp(1.25rem, 3vw, 1.75rem); }
.trip-title-compact { font-size: clamp(1rem, 2vw, 1.25rem); }
```

### Gradient Text

For emphasis on headings:

```html
<span class="text-gradient">Featured Trip</span>
```

Light mode: `from-primary-500 to-accent-400`
Dark mode: `from-gold to-accent-400`

---

## Editorial typography

Crimson Pro (display, serif) and Manrope (body, sans) are paired so the app reads like a travel journal. Three rules apply on web and mobile.

### Type scale

| Role | Web | Mobile (`AppText` variant) |
| ---- | --- | -------------------------- |
| Title | `font-display` 700, `text-2xl`+ | `title`: Crimson Pro 700, 31/36 |
| Heading | `font-display` 600 | `heading`: Crimson Pro 600, 22/27 |
| Body | `font-body` 400, `text-sm`/`text-base` | `body`: Manrope 400, 15/22 |
| Label | `font-body` 500-600, `text-sm` | `label`: Manrope 600, 13/18 |
| Caption | `font-body` 400, `text-xs` | `caption`: Manrope 400, 13/18 |
| Eyebrow | `.eyebrow`: Manrope 600, 11px, tracking 0.08em, uppercase | `eyebrow`: Manrope 600, 12/16, letterSpacing 1, uppercase |
| Place / journal | `.place-name`, `.journal-prose`: Crimson Pro italic 400 | `place`: Crimson Pro Italic 400, 16/22 |

### 1. Eyebrow labels

Section headers, stat captions and "Next up" style labels are small, tracked caps, not bold uppercase. Use `.eyebrow` (`frontend/src/index.css`) and do not combine it with `text-xs`, `uppercase` or `tracking-*`; set only the colour and margin. Manrope has no true small caps, so `.eyebrow` is uppercase at a reduced size rather than `font-variant-caps`, which would synthesize them. On mobile use `<AppText variant="eyebrow">` (`SectionHeader` already does).

### 2. Italic serif for places and journal text

Place names in secondary positions (location lines under an activity, restaurant names; never a category such as "sightseeing", which is a plain subtitle) use `.place-name` (web) or `variant="place"` (mobile). Journal bodies and excerpts use `.journal-prose` (web) or `variant="place"` (mobile). Primary titles stay in the upright display face.

### 3. Tabular numbers

Times, durations, countdowns, currency amounts and budget figures take `tabular-nums` (web) or `fontVariant: ['tabular-nums']` (mobile) so columns of figures line up and live clocks do not jiggle.

---

## Spacing & Layout

### Container

Standard page container:

```html
<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
```

### Spacing Scale

Use Tailwind's spacing scale consistently:

| Size | Value | Usage |
|------|-------|-------|
| `gap-2` | 0.5rem | Tight spacing (inline elements) |
| `gap-4` | 1rem | Standard spacing |
| `gap-6` | 1.5rem | Card content, sections |
| `gap-8` | 2rem | Page sections |
| `p-4` | 1rem | Small component padding |
| `p-6` | 1.5rem | Standard card padding |
| `p-8` | 2rem | Large section padding |

### Grid Layouts

Responsive grids for card displays:

```html
<!-- Trip cards grid -->
<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
```

### Border Radius

| Element | Radius |
|---------|--------|
| Buttons | `rounded-xl` |
| Cards | `rounded-2xl` |
| Inputs | `rounded-lg` |
| Badges/chips | `rounded-full` |
| Modals | `rounded-xl` |

---

## Components

### Buttons

**Primary Button** (`.btn-primary`):

```html
<button class="btn-primary">Save Trip</button>
```

- Gradient: `from-primary-600 to-primary-700` (light) / `from-accent-400 to-accent-500` (dark)
- Text: white (light) / `navy-900` (dark)
- Small shadow (`shadow-sm`), slightly deeper on hover. The button does not move
- Hover: the gradient goes one step darker (light) or lighter (dark), plus a faint gold glow in dark mode

The gradient starts at `primary-600`, not `primary-500`, and dark mode puts dark text on
gold rather than white: white on `primary-500` is 3.19:1 and white on `accent-400` is
1.67:1, both under the 4.5:1 this label needs. The current pairs are 5.02:1 (light) and
11.9:1 (dark). See [Color Contrast](#color-contrast).

**Secondary Button** (`.btn-secondary`):

```html
<button class="btn-secondary">Cancel</button>
```

- Light: `bg-white`, `text-charcoal`, `border border-charcoal/15`
- Dark: `bg-navy-800`, `text-warm-gray`, `border-dusk-600`
- Hover: `bg-parchment` / `dark:bg-navy-700` and a gold-tinted border. No lift

All three variants are `px-5 py-2.5 rounded-lg`, not `rounded-xl`. A bare `.btn` class
(`px-4 py-2 rounded-lg`, no colours) is the base for buttons that bring their own
variant, as in `PageHeader` (`btn btn-primary`).

**Danger Button** (`.btn-danger`):

```html
<button class="btn-danger">Delete</button>
```

- Flat `bg-red-600`, `bg-red-700` on hover
- White text
- Small red-tinted shadow

### Inputs

**Standard Input** (`.input`):

```html
<input type="text" class="input" placeholder="Trip name" />
```

- Border: a quiet hairline at rest, `border-primary-500/20` (light) / `border-navy-600` (dark). The accent colour is kept for focus
- Background: `bg-white` (light) / `bg-navy-900` (dark)
- Focus: `border-primary-500` / `border-gold` with a ring
- Dark mode focus: gold glow effect
- A native `<select class="input">` gets an opaque `navy-900` option list in dark mode (set in `index.css`); do not override it with a translucent background
- Currency fields always use `CurrencySelect`, never a free-text `.input` (see [Currency Picker](#currency-picker))

**Labels** (`.label`):

```html
<label class="label">Trip Name</label>
<label class="label label-required">Required Field</label>
```

### Form Validation

**Error State** (`.input-error`):

```html
<input type="text" class="input input-error" />
<p class="error-message">This field is required</p>
```

- Red border replaces primary border
- Use with `.error-message` for validation text

**Floating Labels** (`.input-float`, `.label-float`):

```html
<div class="input-group">
  <input type="text" class="input-float" placeholder=" " />
  <label class="label-float">Trip Name</label>
</div>
```

- Label floats up on focus or when input has value
- Requires placeholder=" " for CSS :placeholder-shown detection

**Button Loading State** (`.btn-loading`):

```html
<button class="btn-primary btn-loading">
  <span class="btn-text">Save</span>
  <span class="btn-spinner"><LoadingSpinner.Inline /></span>
</button>
```

### Cards

**Standard Card** (`.card`):

```html
<div class="card">
  <!-- Card content -->
</div>
```

- `rounded-2xl`, `p-5 sm:p-6`, a 1px neutral border (`border-charcoal/10`, `border-dusk-700` in dark) and a soft shadow
- No hover effect: a card that reacts to the pointer reads as clickable. Use `.card-interactive` for one that is

**Interactive Card** (`.card-interactive`):

```html
<div class="card-interactive" onClick={handleClick}>
  <!-- Clickable card content -->
</div>
```

- Same as `.card` with `cursor-pointer`
- Hover: a slightly deeper shadow and a gold-tinted border. No lift

### Modals

Use the `Modal` component from `src/components/Modal.tsx`:

```tsx
<Modal
  isOpen={isOpen}
  onClose={onClose}
  title="Edit Trip"
  icon={<EditIcon />}
  maxWidth="lg"  // sm, md, lg, xl, 2xl, 4xl (default), 6xl
  footer={<button className="btn btn-primary">Save</button>}
>
  {/* Modal content */}
</Modal>
```

| Prop | Default | Notes |
|------|---------|-------|
| `maxWidth` | `'4xl'` | `sm` to `6xl`. The prop is `maxWidth`, not `size` |
| `icon` | none | Any `ReactNode` |
| `footer` | none | Rendered in a bordered strip below the body |
| `showCloseButton` | `true` | 44x44 touch target |
| `closeOnBackdropClick`, `closeOnEscape` | `true` | |
| `zIndex` | `80` | See the z-index table at the top of `index.css` |
| `formId` | none | Enables Ctrl+S / Cmd+S to submit that form |
| `focusFirstInput` | `false` | Focus the first field on open |
| `animate` | `false` | Zoom-in on desktop, slide-up on phones |

- Backdrop: `bg-black bg-opacity-50 backdrop-blur-sm`
- Panel: `bg-white dark:bg-navy-800 shadow-2xl`; `.modal-panel` caps height at `92dvh`
- Below `sm` the panel is a bottom sheet (`rounded-t-2xl`, drag-handle bar); from `sm` up it is `rounded-xl`
- Focus is trapped while open and returned to the trigger on close; ESC closes the topmost modal
- An overlay that does not use `Modal` must `createPortal` into `useOverlayRoot()`: rendered in place, a sticky, blurred or transformed (`.card-interactive` on hover) parent traps it under the navbar or inside the card

### Form Modals

Add and edit forms use `FormModal` (`src/components/FormModal.tsx`), a thin wrapper over
`Modal` with `focusFirstInput`, `animate`, backdrop click and ESC all switched on. It
takes `isOpen`, `onClose`, `title`, `icon` (an emoji **string**, unlike `Modal`),
`footer`, `maxWidth` (default `4xl`), `formId` and `zIndex`.

Put the buttons in `shared/FormModalFooter` rather than hand-writing them:

```tsx
<FormModal isOpen={open} onClose={close} title="Add Lodging" formId="lodging-form"
  footer={
    <FormModalFooter
      onCancel={close}
      formId="lodging-form"
      isSubmitting={isSubmitting}
      submitLabel={editingId ? 'Update Lodging' : 'Add Lodging'}
      isEditMode={!!editingId}
      onSaveAndAddAnother={handleSaveAndAddAnother}
      leftContent={<span>Saved on this device</span>}
    />
  }
>
  <form id="lodging-form" onSubmit={handleSubmit}>...</form>
</FormModal>
```

- Renders Cancel (`btn btn-secondary`) and a submit button (`btn btn-primary`) wired to the form by `form={formId}`
- `onSaveAndAddAnother` adds a third button, hidden in edit mode and below `sm`
- `submittingLabel` defaults to "Saving..."; `leftContent` (such as a short status note) switches to a two-column footer

### Confirm Dialogs

Use `ConfirmDialog` (`src/components/ConfirmDialog.tsx`) for destructive or irreversible
choices instead of `window.confirm`:

```tsx
<ConfirmDialog
  isOpen={!!pendingDelete}
  onClose={() => setPendingDelete(null)}
  onConfirm={handleDelete}
  title="Delete trip?"
  message="This cannot be undone."
  confirmLabel="Delete"
  variant="danger"  // danger (default), warning, info
  isLoading={isDeleting}
/>
```

- Fixed `z-[100]`, `max-w-md`, `rounded-2xl` card with a round icon badge (red, amber or primary by variant)
- Buttons stack full width on phones; `isLoading` disables both

### Page Headers

`PageHeader` (`src/components/PageHeader.tsx`) is the standard page title block:
`title`, `subtitle`, `backLink` (`{ label, href }`), `action` and `secondaryActions`
(each `{ label, onClick | href, variant: 'primary' | 'secondary' | 'danger', icon, disabled, title }`)
and `rightContent`. The title is `text-2xl sm:text-3xl font-bold` in the display face; actions render as
`btn btn-primary` / `btn-secondary` / `btn-danger`. `PageHeader.Section` is the compact
variant for cards and sections.

### Breadcrumbs

`Breadcrumbs` (`src/components/Breadcrumbs.tsx`) takes `items: { label, href?, onClick? }[]`.
The last item is plain text with `aria-current="page"`; earlier items with an `href` are
links (`text-primary-600 dark:text-gold`). The row scrolls horizontally instead of wrapping.
`useTripBreadcrumbs(tripId, tripTitle, extraItems)` builds the usual `Trips > Trip > ...` chain.

### Currency Picker

Every currency field is a `CurrencySelect` (`src/components/CurrencySelect.tsx`), never a
free-text input. Props: `value`, `onChange(code)`, `id`, `className` (default `input`),
`allowEmpty` (default `true`, shows `emptyLabel`), `disabled`, and `aria-*`. The options
are `CONVERTIBLE_CURRENCIES`; a stored code outside that list stays selectable as a labelled
legacy option so editing does not change it. Put it next to the amount field it belongs to.

### Tabs

Tabs are a `SegmentedControl` with `variant="tabs"` (`src/components/ui/SegmentedControl.tsx`); the trip page's side panel (Map, Details, Spend, Checklists) is one:

```tsx
<SegmentedControl
  variant="tabs"
  idBase="side-panel"
  ariaLabel="Side panel"
  value={tab}
  onChange={setTab}
  options={[
    { value: 'map', label: 'Map' },
    { value: 'details', label: 'Details' },
  ]}
/>
<div role="tabpanel" id={segmentedPanelId('side-panel', tab)} aria-labelledby={segmentedTabId('side-panel', tab)}>…</div>
```

- Keep tab names different from the names of page views that sit beside them (the side panel says Spend and Checklists because the page has Budget and Essentials views)
- The active tab is tinted, never solid. A `fullWidth` strip that is wider than its container scrolls sideways and keeps the active tab in view
- To switch between views of the same content that are not panels, use the default `toggle` variant; see [Workspace density](#workspace-density-chronicle)
- The lower-level `.tab` / `.tab-active` classes in `index.css` give a hover/active gradient underline for hand-built tab rows

### Empty States

Use `EmptyState` component (`src/components/EmptyState.tsx`):

```tsx
// With emoji icon
<EmptyState
  icon="🗺️"
  message="No trips yet"
  subMessage="Start planning your first adventure!"
  actionLabel="Create Trip"
  onAction={handleCreate}
/>

// With link action instead of button
<EmptyState
  icon="✈️"
  message="No trips yet"
  actionLabel="Create your first trip"
  actionHref="/trips/new"
/>

// With SVG illustration
<EmptyState
  icon={<EmptyIllustrations.NoPhotos />}
  message="No photos yet"
  subMessage="Upload your first photo"
/>

// Compact inline variant
<EmptyState.Compact icon="📭" message="No items found" />
```

**Available SVG Illustrations** (`EmptyIllustrations`):

- `NoTrips`, `NoPhotos`, `NoActivities`, `NoTransportation`
- `NoLodging`, `NoJournalEntries`, `NoCompanions`, `NoTags`, `NoLocations`

Features:

- Bouncing icon animation (`animate-bounce-slow`)
- Centered layout in a `rounded-2xl` card, `role="status"`
- The action renders only when `actionLabel` plus `onAction` or `actionHref` is given. `actionHref` renders a plain `<a>` (full page load), so use `onAction` with `navigate()` for in-app routes
- Compact variant for inline use

### Loading States

**Spinner** (`src/components/LoadingSpinner.tsx`):

```tsx
// Basic spinner with size and color
<LoadingSpinner size="md" color="primary" />

// With accessible label text
<LoadingSpinner size="lg" label="Loading trips..." />

// Full page centered loading
<LoadingSpinner.FullPage message="Loading your data..." />

// Inline spinner for buttons/small areas
<LoadingSpinner.Inline />
```

| Prop | Values | Default |
|------|--------|---------|
| `size` | `'sm'`, `'md'`, `'lg'`, `'xl'` | `'md'` |
| `color` | `'primary'`, `'white'`, `'current'` | `'primary'` (`primary-500`, `dark:gold`) |
| `label` | string | undefined |

**Skeleton Loaders** (`src/components/Skeleton.tsx`). The base `Skeleton` takes `className` and `animate`:

```tsx
// Card skeleton with optional image and custom line count
<SkeletonCard hasImage lines={3} />

// List item with optional icon
<SkeletonListItem hasIcon />

// Form field (label + input)
<SkeletonFormField />

// Text line with custom width
<SkeletonText width="w-2/3" />

// Title/heading skeleton
<SkeletonTitle width="w-1/2" />

// Avatar/image placeholder
<SkeletonAvatar size="md" />

// Grid of skeleton cards
<SkeletonGrid count={6} columns={3} hasImage />
```

Or use the default export for compound component pattern:

```tsx
import Skeleton from '@/components/Skeleton';

<Skeleton.Card lines={3} />
<Skeleton.ListItem />
<Skeleton.FormField />
<Skeleton.Grid count={6} columns={3} />
```

`Skeleton.Base`, `.Text`, `.Title` and `.Avatar` also exist. A second set in
`src/components/SkeletonLoader.tsx` offers
`<SkeletonLoader variant="card | list | grid | text | avatar | image | button | input" />`
and the ready-made `TripCardSkeleton`, `PhotoGallerySkeleton`, `TimelineEventSkeleton` and
`ListItemSkeleton`. Prefer whichever already matches the shape you are loading.

### Floating Action Button

```html
<button class="fab">
  <PlusIcon class="w-6 h-6" />
</button>
```

- Fixed bottom-right position (`bottom-6 right-6`, `z-40`)
- 56px circular
- Gradient background (`primary-500` to `primary-600`; `accent-400` to `accent-600` in dark mode)
- Scale + glow on hover

### Workspace density (Chronicle)

Planning surfaces (the Trip Chronicle, its Details panel, the Add to Day composer, the trip header)
are denser than the rest of the app. The rules:

- Body text is `text-sm`. Captions, chips and metadata are `text-xs`. A row's title is the one larger
  size (display face, `text-base`).
- Surfaces are flat, 1px-bordered and `rounded-2xl`. Use `.panel` (`p-4`) or `.panel-tight` (`p-3`)
  instead of hand-writing the border, background and dark-mode pair.
- The classes live in `frontend/src/index.css` (search "Workspace density"):

| Class | Use |
| ----- | --- |
| `.panel`, `.panel-tight` | Flat bordered surface; the tight one has `p-3` |
| `.btn-sm` | Shrinks `.btn-primary`, `.btn-secondary` or `.btn-danger` to workspace size (36px minimum height). Put it last in the class list |
| `.btn-ghost-sm` | Neutral bordered small button for secondary actions in toolbars and rows |
| `.btn-link-sm` | Text-only action (gold in dark mode) |
| `.btn-link-danger-sm` | The one Delete treatment: a red text action that opens a confirm dialog whose button is `.btn-danger` |
| `.chip`, `.chip-active` | Rounded-full filter chip; the active state is a tint, not a fill |
| `.focus-ring` | The shared visible keyboard focus ring. Put it on any custom clickable element |

**Gold budget.** Solid gold (`.btn-primary`) is for the single primary action on a screen. Anything
that shows a selected state (a switch, a filter chip, the selected row) uses a tint or an outline
instead: gold text on a gold wash, `.chip-active`, a gold border.

**Switches.** Use `components/ui/SegmentedControl.tsx`, not a hand-built row of buttons. It takes
`options` (`value`, `label`, and optionally `icon`, `title`, `iconOnly`, `hiddenBelow`), `value`,
`onChange`, a required `ariaLabel`, and optionally `size` (`sm` or `md`) and `fullWidth`.

- `variant="toggle"` (the default) is a radio group: a setting or a view mode (Days / Places, the
  layout choice).
- `variant="tabs"` is a tablist that switches panels. Give each panel
  `id={segmentedPanelId(idBase, value)}`, `role="tabpanel"` and
  `aria-labelledby={segmentedTabId(idBase, value)}` (helpers in `components/ui/segmentedIds.ts`).
- `look="underline"` drops the box and underlines the active segment. It is for a page's main view
  switch, so that it does not read as one more setting beside the boxed controls.
- Arrow keys, Home and End move between segments. The active segment is tinted or underlined, never solid.

The trip page's view switch (Days, Places, Photos, Budget, Essentials) is a `toggle` in the toolbar (`look="underline"` from `lg`); the side panel's tabs are the `tabs` variant ([Tabs](#tabs)).

**Where it applies.** Workspace density now also covers the Library pages and Settings, not only the
trip workspace. Those pages use the same `.panel`, `.btn-sm` and `.chip` classes and the shared pieces below.

#### Shared building blocks

- `ActionsMenu` (`components/ui/ActionsMenu.tsx`) is the "⋮" menu for one record. A card shows at most one
  visible action; Edit, Delete and the rest go in this menu (`TripCard`, `CompanionsPage`).
- `PageHeader` (`components/PageHeader.tsx`) takes `size="compact"` to render its `action` and
  `secondaryActions` as `btn-sm` buttons with 16px icons. The title is the same size either way. Its back link
  matches `LibraryBackLink`.
- `Notice` (`components/ui/Notice.tsx`) is a flat, tinted inline message: `tone` is `info`, `warning`,
  `success` or `error`, with an optional bold `title`. Success has `role="status"` and error has
  `role="alert"` by default; info and warning have none. A passed `role` wins.
- `Switch` (`components/ui/Switch.tsx`) is a labelled on/off setting: `checked`, `onChange(next)`,
  `label`, optional `description`, `disabled` and `id`. It has a 44px touch target and the on state is
  primary (gold in dark mode), matching the old hand-built switches.
- `SettingsPanel` (`components/settings/SettingsPanel.tsx`) is a `.panel` section labelled by its
  heading (`title`, optional `description`, `headingLevel` 2 or 3). `status` (`{ label, tone: 'on' | 'off' | 'warning' }`)
  renders a small non-interactive pill and `actions` sits beside it. `split` puts the title and
  description in a left column and the controls in a right one from `lg` (the Account tab). A panel's
  own save button is `.btn-secondary .btn-sm`: with one per panel, none of them is the primary action.
  Choices (selects, toggles, tag pickers, ordered lists) have no save button: they save on change through
  `useAutoSavedSetting`. Keep a button for typed text (name, password, API keys).
  Pass `collapsible` (or wrap a list of panels in `SettingsPanelCollapsibleContext`, as the
  Integrations tab does) to draw it as a row that opens on click: title and status stay visible, the
  description and body show when open. The body stays mounted while closed.

**Chronicle row anatomy** (`components/chronicle/ChronicleBlockRow.tsx`), left to right:

1. Time column: the time on one line, with the zone beneath it when it is not the trip's. The map
   pin number sits under the time and shows only for an item that has a map pin; an item with no
   place gets no number.
2. Type icon in a tinted round badge. Icon, label and badge colours for each kind come from
   `CHRONICLE_TYPES` in `components/chronicle/chronicleTypes.ts`. Do not restyle a kind elsewhere.
3. Title, then a subtitle that leaves out what the row already says (`chronicleSubtitle`), then a
   line of small facts: rating, confirmation number, overlap warning, place chip, flight status.
4. Cost on the right, when there is one.

Items with no time of day (expenses, meals with only a date, a stay you are staying at) follow the
timed ones under an "Also today" heading (`splitAlsoToday`).

**Details panel** (`components/chronicle/ChronicleInspector.tsx`; "Details" in the UI). A side panel
beside the day on desktop and an inline panel under the row on a phone. It opens on the first click
on a row and shows the item's fields as editable controls. Selecting another row while the form has
unsaved edits asks before discarding them.

---

## Dark Mode

### Implementation

Dark mode uses Tailwind's class-based strategy:

1. `darkMode: 'class'` in `tailwind.config.js`
2. `.dark` class toggled on `<html>` element
3. State managed by Zustand store (`useThemeStore`)
4. Persisted to localStorage

### Pattern

Always pair light/dark classes:

```html
<div class="bg-white dark:bg-navy-800 text-charcoal dark:text-warm-gray">
```

### Key Dark Mode Conventions

| Element | Light | Dark |
|---------|-------|------|
| Page background | `bg-cream` | `bg-gradient-to-br from-navy-900 to-navy-800` |
| Card background | `bg-white/95` | `dark:bg-navy-800` |
| Secondary text | `text-slate` or `text-gray-600` | `dark:text-dusk-400` |
| Neutral borders | `border-charcoal/10` | `dark:border-dusk-700` |
| Primary accent | `text-primary-600` | `text-gold` |
| Accent borders (hover / active) | `border-primary-300/60` | `dark:border-gold/35` |
| Shadows | `shadow-sm` (subtle) | `shadow-sm` (gold glow on `.btn-primary` hover only) |
| Focus rings | `ring-primary-500` | `ring-gold` |
| Text links and text-only actions | `text-primary-600` | `dark:text-gold` |
| Hairline borders on new surfaces | `border-charcoal/10` | `dark:border-dusk-700` |

**Where gold goes in dark mode.** Gold is for the brand mark, the active
navigation item or tab, numbered map pins, text links and text-only actions
(`dark:text-gold`), and one solid gold primary action per screen (`btn-primary`).
Hover on inactive navigation goes to white, not gold, and card borders are neutral.
Do not add `teal` or `sky` as an accent: they are kept for meaning, such as a trip
status, an entity type, the weather or an info notice.

### Gold Glow Effects

Dark mode uses subtle gold glows for depth:

```css
/* Custom shadow utilities */
shadow-glow-gold-sm: 0 0 15px rgba(251, 191, 36, 0.15)
shadow-glow-gold: 0 0 20px rgba(251, 191, 36, 0.15)
shadow-glow-gold-lg: 0 0 30px rgba(251, 191, 36, 0.2)
```

---

## Animations & Transitions

### Standard Durations

| Duration | Usage |
|----------|-------|
| `duration-200` | Fast micro-interactions |
| `duration-300` | Standard transitions |
| `duration-500` | Emphasis animations |

### Available Animations

| Class | Effect | Duration |
|-------|--------|----------|
| `animate-fade-in` | Fade in + slide up | 0.3s |
| `animate-scale-in` | Scale up + fade | 0.2s |
| `animate-slide-in-right` | Slide from right | 0.3s |
| `animate-slide-in-left` | Slide from left | 0.3s |
| `animate-bounce-slow` | Gentle float | 3s loop |
| `animate-pulse-subtle` | Subtle opacity pulse | 2s loop |
| `animate-spin` | Rotation (loaders) | 1s loop |
| `animate-pulse` | Skeleton loading | built-in |

### Hover Effects

```html
<!-- Lift effect -->
<div class="hover:-translate-y-0.5 transition-transform duration-200">

<!-- Scale effect -->
<div class="hover:scale-110 transition-transform duration-300">

<!-- Combined card hover -->
<div class="hover:shadow-xl hover:-translate-y-1 transition-all duration-300">
```

**Match the transition to what actually changes.** `transition-colors` covers only colour
properties and `transition-shadow` only `box-shadow`; neither covers `transform`. A lift
or shadow declared under one of those does not animate — it snaps, with no warning at
build time. If a hover changes more than colour, use `transition-all`. This caught
the shared button and card classes, which once declared a lift they never animated. They no
longer move at all, so keep lifts for one-off elements.

### Stagger Delays

For sequential animations:

```css
.stagger-1 { animation-delay: 0.1s; }
.stagger-2 { animation-delay: 0.2s; }
.stagger-3 { animation-delay: 0.3s; }
.stagger-4 { animation-delay: 0.4s; }
.stagger-5 { animation-delay: 0.5s; }
```

### Feedback Animations

**Success Flash** (`.success-flash`):

```html
<div class="card success-flash">Saved successfully!</div>
```

- Green background tint with pulse animation
- Use for successful form submissions

**Error Shake** (`.error-shake`):

```html
<div class="input-group error-shake">...</div>
```

- Horizontal shake animation (0.5s)
- Use for validation errors

**Scroll Highlight** (`.scroll-highlight`):

```html
<div class="card scroll-highlight">Navigated item</div>
```

- Blue pulse glow (light mode) / Gold pulse glow (dark mode)
- 2-second animation for drawing attention to navigated elements
- Respects `prefers-reduced-motion` with static outline fallback

**Additional Animations**:

| Class | Effect |
|-------|--------|
| `animate-fade-in-up` | Fade in + slide up (0.6s) |
| `animate-float` | Gentle floating motion (6s loop) |
| `animate-slide-in` | Slide from left (0.4s) |
| `animate-slide-in-down` | Slide from top (0.3s) |
| `page-enter` | Page transition fade + slide (0.3s) |

---

## Icons

### Rule: Material Symbols outlined only, by meaning

Every icon is a Material Symbols (outlined, weight 400) glyph drawn with the `Icon` component, the same family the Android app uses (`mobile/src/components/iconGlyphs.ts`). Pick an icon by what it means, never by glyph.

- **No emoji as UI icons.** Type badges, buttons, headers, tabs, toasts, empty states, weather and transport markers all use `Icon`. Emoji stay only where they are content: user-entered text, a user-chosen trip type or category emoji, journal mood faces, country flags.
- **No `@heroicons/react`, `lucide-react` or hand-written `<svg>` icons.** If a meaning has no name, add one to `src/components/ui/iconRegistry.ts` (semantic name to a `material-symbols` `*-outline` glyph, imported through `~icons/material-symbols/...`) instead of drawing a new one. Spinners, logos, charts, maps and illustrations are not icons and may stay SVG.
- **Names mirror mobile** where they overlap (`today`, `map`, `trip`, `place`, `stay`, `parking`, `receipt`, `chevronRight`, ...). Entity types (`activity`, `transportation`, `lodging`, `location`, `journal`, `expense`, `photo`, `document`, `checklist`), transport modes (`flight`, `train`, `bus`, `car`, `ferry`, `bike`, `walk`), weather (`weatherRain`, ...) and status (`success`, `alert`, `error`, `info`) are all names.
- Data that used to hold an emoji holds an `IconName` (`ENTITY_TYPE_CONFIG[type].icon`, `getWeatherIcon()`, `getTransportationIcon()`). Anything persisted to the backend keeps its stored value.
- **Dietary needs are words, never icons.** Use `DietaryBadges`. The glyph set has nothing for nuts, soy or shellfish, and a food icon next to "-free" reads as "contains it".

### Usage

```tsx
import Icon from '@/components/ui/Icon';

<Icon name="flight" />                                   {/* 20px inline with text, decorative */}
<Icon name="alert" size={16} className="text-amber-600" /> {/* 16px in dense chips */}
<Icon name="delete" size={24} title="Delete trip" />     {/* 24px in buttons/headers; title makes it role="img" */}
```

- Sizes: 20 inline with text (default), 16 in dense chips, 24 in buttons and headers. A `size-*` / `w-* h-*` class overrides.
- Colour is `currentColor`: set it with a text colour class.
- Decorative by default (`aria-hidden`); pass `title` only when the icon is the only label, and keep `aria-label` on icon-only buttons.
- Props that take an icon (`EmptyState`, `FormSection`, `Modal`, `FormModal`, `PageHeader` actions) take an `IconName`, not an emoji.
- Glyphs are bundled at build time by `unplugin-icons` (custom compiler in `frontend/vite.icons.ts`), so they work offline. Non-React consumers (Leaflet divIcons) use `iconSvgString(name)`.
- `components/icons/index.tsx` keeps the old named wrappers (`CloseIcon`, `PlusIcon`, ...) around `Icon` for existing call sites; use `Icon` in new code.

### Icon Colors

| Context | Light | Dark |
|---------|-------|------|
| Primary action | `text-primary-500` | `text-gold` |
| Secondary | `text-slate` | `text-warm-gray` |
| On colored bg | `text-white` | `text-white` |
| Destructive | `text-red-500` | `text-red-400` |

---

## Responsive Design

### Breakpoints

Using Tailwind's mobile-first breakpoints:

| Breakpoint | Min-width | Usage |
|------------|-----------|-------|
| Default | 0px | Mobile phones |
| `sm:` | 640px | Large phones |
| `md:` | 768px | Tablets |
| `lg:` | 1024px | Laptops |
| `xl:` | 1280px | Desktops |

### Mobile Patterns

```html
<!-- Stack on mobile, side-by-side on desktop -->
<div class="flex flex-col md:flex-row gap-4">

<!-- Hidden on mobile, visible on desktop -->
<div class="hidden md:block">

<!-- Full width on mobile, contained on desktop -->
<div class="w-full md:w-auto">
```

### Component Adaptations

| Component | Mobile | Desktop |
|-----------|--------|---------|
| Navigation | Bottom bar (below `md`) + drawer | Horizontal nav (from `lg`) |
| Tabs | Horizontally scrolling strip | Horizontal tabs |
| Today | Short map above the agenda, expandable | Work column beside a sticky map |
| Trip Day Plan | List / Map switch | List beside a sticky map |
| Pagination | "Page X of Y" | Full page numbers |
| Grids | 1 column | 2-4 columns |

### App Navigation

The shell has four destinations. Nothing else gets a top-level slot; a new
collection-style page goes under Library.

| Item | Route | Also active for |
|------|-------|-----------------|
| Today | `/dashboard` | |
| Trips | `/trips` | |
| Library | `/library` (dropdown on desktop) | `/albums`, `/places-visited`, `/food-log`, `/checklists`, `/travel-stats`, `/trip-calendar`, `/year-in-review`, `/trip-series`, `/companions` |
| Inbox | `/inbox` | |

- Desktop (`Navbar.tsx`): Library is a dropdown listing its pages, with
  "All of Library" linking to the hub.
- Mobile (`MobileBottomNav.tsx`): Today, Trips, **Log**, Library, Inbox. Log is
  the capture action and keeps the centre slot. Library opens the hub page.
- The Inbox badge is saved links waiting to be filed plus imported bookings
  waiting for review.
- When you add a page under Library, add it in three places: the `children`
  of the Library entry in `Navbar.tsx`, `LIBRARY_PATHS` in
  `MobileBottomNav.tsx`, and `SECTIONS` in `pages/LibraryPage.tsx` (with a `count` or `detail` if
  `/api/library/summary` has one for it).

### Logo

Use `components/BrandLogo.tsx` (`variant="full"` or `"mark"`). It renders the
light and on-dark artwork and lets the theme class choose. The source files
are in `branding/logo`; the copies the app serves are in
`frontend/src/assets/brand` and `frontend/public`. In all of them the
dotted bar is `M14 22H70.2`, not `M14 22H70`: browsers do not draw a zero-length
dash that lands exactly on the end of a path, and the last dot goes missing. Keep
that when refreshing the artwork. The browser tab icon (`frontend/public/favicon.svg`)
is the mark in a square with both color sets in one file. When an icon changes, raise
`?v=` in `frontend/index.html`, `frontend/vite.config.ts` and `frontend/src/sw.ts`, because
nginx caches icons as immutable.

The logo's gold is `#E38B06`, a little yellower than `primary-500` on purpose, and "Life"
on light is `#B25D08`. Use them only in the logo and icons; everything else keeps the
palette above.

---

## Accessibility

### Touch Targets

Minimum 44x44px for interactive elements on touch devices:

```css
@media (pointer: coarse) {
  .input, button { min-height: 44px; }
}
```

### Focus Indicators

All interactive elements have visible focus states:

```html
<button class="focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:focus-visible:ring-gold/50">
```

### Color Contrast

- Body text: Minimum 4.5:1 contrast ratio
- Large text (≥24px, or ≥18.66px bold): Minimum 3:1 contrast ratio
- Interactive elements: Clear visual distinction

Two habits break this repeatedly, and both have in this codebase:

- **White on a mid-tone fill rarely passes.** Against white, the `-500` step of most hues
  lands between 1.8:1 and 4:1 — `amber-500` is 2.15:1, `green-500` 2.28:1, `primary-500`
  3.19:1. For white text on a solid fill, start at `-700`. For gold (`accent-400`,
  1.67:1 against white) use `navy-900` text instead.
- **Opacity on a text colour silently breaks it.** `text-slate` is 6.42:1 on white but
  `text-slate/70` is 3.25:1, and `text-white/80` on `primary-600` drops to 3.80:1. Get
  de-emphasis from size and weight, or pick a lighter token — not from an alpha suffix on
  text that still has to be read.

Both the thresholds and the composited colour matter, so check the rendered pair rather
than the token name: a semi-transparent card over a gradient is not the colour its class
says it is.

### Keyboard Navigation

- All modals trap focus
- ESC key closes modals/dropdowns
- Tab navigation follows logical order

---

## Route line and contours

A day's itinerary is drawn as a journey, not a stack of cards.

- **Route line.** A continuous line runs down the left of the day with a stop marker at each item. Items have no card chrome (no border, shadow or fill; only a faint hover wash on web), so the line carries the structure.
- **Stop markers.** Colour comes from the item type (web: the type's entry in `components/chronicle/chronicleTypes.ts`; mobile: `typeColors`). All-day items (a mid-stay night) list first, show "All day" instead of a clock time, keep the type colour, and never take the gold marker (`RouteTimes.allDay`). The current or next stop is a filled gold marker (`accent-500` light, `gold` dark; `palette.primary` on mobile) with a soft 4px halo. Finished stops are muted grey with 70% content opacity. Mobile draws upcoming stops outlined in their type colour with a wash fill; web fills them with the type colour.
- **Line.** Solid gold, 2px, up to the current or next stop; dashed after it (2px wide, 4px dash, 5px gap, muted grey at about 50%). On a day that is not today there is no gold stop and the line is dashed (or solid for days already finished). The rule lives in `packages/shared/src/brand/routeProgress.ts` (`computeRouteProgress`); never re-implement it per screen.
- **Not for print.** `ChroniclePrintable` keeps its own layout.

**Contour backdrop.** `ContourBackdrop` (web `components/brand/`, mobile `components/`) draws 6 to 10 closed, wobbly iso-lines from a seed (`generateContours` in `packages/shared/src/brand/contours.ts`). Same seed, same terrain: use the trip id, or `contourSeed({ id, latitude, longitude })`. Stroke 1.25px, gold at about 8% on dark, charcoal at about 10% on light. It is `aria-hidden` and takes no pointer events.

- Use it as the first child of a `relative overflow-hidden` container (web) or an `overflow: 'hidden'` View (mobile), and give the content above it `relative` so text paints over the lines.
- Empty states already include it. For a hero, drop it into the hero container with the trip's seed; do not stack it on top of photos.
- Keep it faint. Raising the opacity turns decoration into noise.

## Print Styles

### Printable Itinerary

The timeline export uses print-optimized styles:

```css
@media print {
  /* Hide everything except printable content */
  body > *:not(.print-itinerary-wrapper) { display: none; }

  /* Optimize for paper */
  .print-itinerary { font-size: 11pt; }
  .print-title { font-size: 24pt; }

  /* Prevent page breaks inside items */
  .print-day-item { page-break-inside: avoid; }
}
```

### Print Guidelines

- Use grayscale-friendly colors
- Avoid dark backgrounds
- Ensure adequate contrast
- Set appropriate page breaks
- Test with actual print preview

---

## Utility Classes

### Responsive Typography

```html
<!-- Hero text (3xl to 7xl) -->
<h1 class="text-responsive-hero">Welcome</h1>

<!-- Title text (xl to 3xl) -->
<h2 class="text-responsive-title">Section Title</h2>

<!-- Subtitle text (base to xl) -->
<p class="text-responsive-subtitle">Description</p>
```

### Visual Effects

| Class | Effect |
|-------|--------|
| `.text-gradient` | Gradient text (primary to accent) |
| `.glass` | Glassmorphism with backdrop blur |
| `.shimmer` | Loading shimmer animation |
| `.ripple` | Click ripple effect |

### Scrolling & Layout

| Class | Effect |
|-------|--------|
| `.scrollbar-hide` | Hide scrollbar while keeping scroll functionality |
| `.safe-area-inset-bottom` | Padding for notched devices (iOS) |
| `.safe-area-bottom` | Alias for safe area padding |
| `.safe-area-bottom-nav` | Safe area + nav height padding |

`MobileBottomNav` is `h-16` plus a 2px top border **plus** its own
`.safe-area-inset-bottom`, so anything scrolling beneath it needs that same inset in its
bottom padding. A flat `pb-16` is short by 2px on an ordinary phone and by roughly 36px on
one with a home indicator. `App.tsx` uses
`pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0`; use that, or
`.safe-area-bottom-nav`, rather than a bare spacing class.

### CSS Variable Utilities

These classes use CSS custom properties for dynamic values:

```html
<!-- Dynamic map height -->
<div class="map-container-dynamic" style="--map-height: 400px">

<!-- Cover photo background -->
<div class="cover-photo-bg" style="--cover-photo-url: url(...)">

<!-- Tag with custom colors -->
<span class="tag-colored" style="--tag-bg-color: #3B82F6; --tag-text-color: #FFF">

<!-- Progress bar -->
<div class="progress-bar" style="--progress-width: 75%">
```

### Accessibility

**Skip Link** (`.skip-link`):

```html
<a href="#main-content" class="skip-link">Skip to main content</a>
```

- Hidden by default, visible on focus
- Allows keyboard users to skip navigation

**Reduced Motion Support**:

All animations respect `prefers-reduced-motion: reduce`:
- Animation durations reduced to near-zero
- Scroll behavior set to auto
- `.scroll-highlight` uses static outline instead of animation

---

## Quick Reference

### CSS Classes Cheat Sheet

**Buttons & Forms**:

| Purpose | Class |
|---------|-------|
| Primary button | `.btn-primary` |
| Secondary button | `.btn-secondary` |
| Danger button | `.btn-danger` |
| Button loading state | `.btn-loading` |
| Form input | `.input` |
| Input error state | `.input-error` |
| Floating input | `.input-float` |
| Form label | `.label` |
| Floating label | `.label-float` |
| Required label | `.label-required` |
| Error message | `.error-message` |

**Layout & Cards**:

| Purpose | Class |
|---------|-------|
| Card | `.card` |
| Interactive card | `.card-interactive` |
| FAB | `.fab` |
| Tab | `.tab` |
| Active tab | `.tab-active` |
| Badge | `.badge` |
| Tooltip | `.tooltip` |
| Tooltip trigger | `.tooltip-trigger` |
| Skip link | `.skip-link` |

**Visual Effects**:

| Purpose | Class |
|---------|-------|
| Gradient text | `.text-gradient` |
| Glass effect | `.glass` |
| Loading shimmer | `.shimmer` |
| Click ripple | `.ripple` |
| Hide scrollbar | `.scrollbar-hide` |

**Animations**:

| Purpose | Class |
|---------|-------|
| Success feedback | `.success-flash` |
| Error shake | `.error-shake` |
| Scroll highlight | `.scroll-highlight` |
| Page transition | `.page-enter` |
| Fade in up | `.animate-fade-in-up` |
| Float | `.animate-float` |
| Slide in | `.animate-slide-in` |
| Slide in down | `.animate-slide-in-down` |

**Responsive Typography**:

| Purpose | Class |
|---------|-------|
| Hero text | `.text-responsive-hero` |
| Title text | `.text-responsive-title` |
| Subtitle text | `.text-responsive-subtitle` |
| Trip hero title | `.trip-title-hero` |
| Trip card title | `.trip-title-card` |
| Trip compact title | `.trip-title-compact` |

### Files Reference

| File | Purpose |
|------|---------|
| `tailwind.config.js` | Color palette, animations, fonts |
| `src/index.css` | Global styles, component classes |
| `src/store/themeStore.ts` | Dark mode state management |
| `src/components/icons/index.tsx` | SVG icon components |
| `src/utils/statusColors.ts` | Status color mappings |
| `src/components/Modal.tsx` | Modal component |
| `src/components/FormModal.tsx`, `shared/FormModalFooter.tsx` | Form modal and its standard footer |
| `src/components/ConfirmDialog.tsx` | Confirmation dialog |
| `src/components/PageHeader.tsx`, `Breadcrumbs.tsx` | Page title block, breadcrumb trail |
| `src/components/CurrencySelect.tsx` | Currency picker |
| `src/components/SkeletonLoader.tsx` | Variant-based skeletons |
| `src/components/Skeleton.tsx` | Loading skeletons |
| `src/components/LoadingSpinner.tsx` | Spinner component |
| `src/components/EmptyState.tsx` | Empty state component |
| `src/components/ui/SegmentedControl.tsx` | Segmented switch and tabs |
| `src/components/Pagination.tsx` | Pagination controls |
