# Seyn Desktop Design System

Status: approved visual direction and implementation specification. This document is design-only. It does not authorize production UI changes, playback changes, provider changes or new dependencies.

## 1. Design philosophy

Ambient Expressive is the approved production direction for Seyn. Expanded
Now Playing is an artwork-led listening environment; the compact player remains
a browsing affordance only. This supersedes the earlier dashboard-like
assumption that the persistent player bar is also the primary listening view.

Seyn is a focused desktop music application: quiet when the user is browsing, expressive when music is playing, and dense enough to remain useful on a laptop. The visual language is premium and atmospheric without becoming decorative.

The reference direction establishes five principles:

1. **Playback is the visual center.** Album art, title, artist and transport controls receive the strongest hierarchy.
2. **Dark surfaces are tonal, not flat.** Near-black layers separate navigation, content, detail panels and the player without heavy borders or shadows.
3. **Accent colour belongs to the current song.** Artwork-derived colour should tint controls and selected states, not paint every surface. The neutral environment remains dominant.
4. **Desktop density is intentional.** The application uses a persistent sidebar, a wide content region and an optional right detail panel rather than a stretched mobile layout.
5. **Motion communicates state.** Transitions explain navigation, selection, buffering and panel changes; they do not compete with the music.

The result should feel like a native music workspace, not a generic dashboard, web landing page or Spotify imitation.

## 2. Existing frontend audit

### Existing structure

- `index.html` contains the application shell, sidebar navigation, top search bar, view containers, detail panel, bottom playback bar and playlist picker dialog.
- `src/renderer/styles/style.css` contains the complete visual system. It currently has an initial token block followed by a later reference-inspired override block; the redesign should consolidate these into one authoritative token layer.
- `renderer.js` owns global UI state, rendering, DOM lookup, event binding, navigation, playlists, lyrics, recommendations and playback orchestration.
- `preload.js` exposes a narrow Electron capability bridge for settings, library, metadata, cache, playback resolution and cancellation.
- `src/renderer/state/store.js` exists as a future state boundary but is not currently the owner of the active renderer state.

### Reusable functionality

The following behavior should be preserved and visually re-skinned rather than rewritten:

- Navigation between home, songs, videos, search, playlists, liked songs, history and settings.
- Search result rows with artwork, title, artist, duration, like and playlist actions.
- Local library loading through `loadLocalFolder()`.
- Playlist creation, deletion, ordering and song removal.
- Likes and first-play history persistence.
- Lyrics rendering, synchronized line highlighting and static fallback.
- Native audio controls: play, pause, seek, volume, mute, previous, next and repeat-one.
- Cache information and cache clearing.
- Renderer-to-main performance metrics.

### Architectural limitations

- `renderer.js` is a large module containing both presentation and application behavior.
- The active state object is global and includes playback, metadata, navigation, settings and playlist concerns.
- `renderAll()` rerenders multiple views after unrelated state changes.
- `playbackList` is an implicit current list, not a first-class queue model.
- Repeat-one exists; repeat-all and shuffle playback do not currently exist.
- Similar songs update recommendations but do not create an autoplay queue.
- The current detail panel is lyrics-focused; queue is not yet a peer panel.
- CSS tokens are duplicated and later declarations override earlier values.
- Theme support is static dark/light. Artwork-derived dynamic colour is not implemented.

The redesign should introduce presentation boundaries incrementally while leaving playback, provider, cache and IPC contracts unchanged.

## 3. Approved visual direction

The supplied reference shows a 1680 × 940 desktop composition with:

- A left navigation rail approximately 210–220 px wide.
- A central workspace occupying roughly 58–62% of the window.
- A right now-playing/lyrics or queue region approximately 370–400 px wide.
- A compact fixed player bar along the bottom while browsing; expanded Now Playing removes this duplicate transport surface.
- A rounded search field in the top workspace header.
- Near-black background surfaces with a restrained purple/pink artwork accent.
- Large square or slightly landscape album artwork in the centerpiece view.
- Rounded controls with a filled expressive primary play button.
- Compact row-based search and library results.
- A spacious Lyrics / Queue contextual panel integrated into the listening environment.

These measurements are visual proportions from the reference, not fixed pixel requirements. The layout must preserve the relationships at other desktop sizes.

### Visual hierarchy

1. Current artwork and current track identity.
2. Play/pause and seek controls.
3. Lyrics or queue content.
4. Search and primary navigation.
5. Secondary actions such as like, playlist and settings.
6. Supporting counts, durations and status text.

### Surface treatment

- Use tonal separation before borders.
- Use borders only where adjacent regions need a clear boundary.
- Avoid large drop shadows except for dialogs and floating overlays.
- Keep artwork-derived gradients behind or around the centerpiece, never behind dense text without contrast protection.
- Use one active accent family at a time.

## 4. Design tokens

Tokens should be defined as CSS custom properties on `:root`, with theme scopes on `body[data-theme]`. Runtime artwork updates should set a small set of derived variables on the application root rather than rewrite component styles.

### Colour tokens

```css
:root {
  --color-primary: #e9a6c8;
  --color-on-primary: #321b2a;
  --color-primary-container: #543649;
  --color-on-primary-container: #ffd9e9;

  --color-secondary: #c9b9d7;
  --color-on-secondary: #302b36;
  --color-secondary-container: #443b4b;

  --color-background: #08080b;
  --color-surface: #0d0d12;
  --color-surface-container: #14141a;
  --color-surface-container-high: #1b1a22;
  --color-surface-elevated: #22212a;

  --color-text-primary: #f4eef4;
  --color-text-secondary: #c4bdc6;
  --color-text-tertiary: #8c858e;
  --color-outline: rgba(244, 238, 244, .16);
  --color-outline-strong: rgba(244, 238, 244, .28);
  --color-hover: rgba(255, 255, 255, .075);
  --color-pressed: rgba(255, 255, 255, .12);
  --color-selected: color-mix(in srgb, var(--color-primary-container) 82%, transparent);
  --color-error: #ffb4ab;
  --color-on-error: #690005;

  --artwork-glow: rgba(130, 92, 140, .18);
  --artwork-glow-strong: rgba(130, 92, 140, .30);
}
```

The exact initial values are fallback values only. The active primary and container colours should be derived from artwork when possible.

### Theme modes

#### Dynamic dark

- Default mode.
- Background remains near-black.
- Artwork influences primary, primary-container and subtle glow only.
- Text must remain neutral enough to preserve readability across artwork changes.

#### OLED black

- `--color-background` and the deepest surfaces become `#000000`.
- Do not remove tonal distinction from selected rows, controls or dialogs.
- Artwork glow is reduced, not eliminated.

#### Dynamic light

- Use a light neutral background generated from the same source palette.
- Keep artwork accent for primary controls and selected states.
- Use dark on-primary and text values selected for contrast.

#### Neutral fallback

When artwork is missing, invalid or still loading, use a muted mauve/blue neutral palette. Do not flash between unrelated palettes during loading.

### Dynamic colour extraction

The implementation should first evaluate Material Color Utilities as the reference algorithm for quantization, seed selection and contrast. No dependency is to be added in this documentation phase.

The future adapter should have this contract:

```text
extractTheme(imageBitmap, mode) -> semantic palette
```

Rules:

- Prefer a stable dominant or vibrant seed, not the brightest pixel.
- Reduce saturation when the source would produce unreadable text.
- Generate light and dark roles from the same seed.
- Validate contrast for text/icon pairs before applying the palette.
- Debounce extraction and cancel obsolete artwork jobs when the track changes.
- Animate token changes over 240–360 ms using CSS transitions.
- Never include image bytes, URLs or credentials in performance logs.

### Typography

Use the platform UI stack first:

```css
font-family: "Noto Sans", "Liberation Sans", Arial, sans-serif;
```

Typography scale:

| Role | Size | Weight | Use |
|---|---:|---:|---|
| Display | 32–40 px | 700 | Now-playing title only at wide sizes |
| Page title | 26–32 px | 700 | Home, Library, Search headings |
| Section title | 17–20 px | 650 | Recommendation and queue sections |
| Track title | 14–16 px | 600 | Rows and player metadata |
| Body | 14 px | 400–500 | Supporting content |
| Lyrics | 22–28 px | 400–600 | Expanded synchronized or static lyrics |
| Label | 11–12 px | 600 | Tabs, metadata labels, status |
| Supporting | 12–13 px | 400 | Artist, duration, counts |

Use tight tracking only for large headings. Do not use all-caps for ordinary navigation labels.

### Spacing

Use a 4 px base grid:

```text
4, 8, 12, 16, 20, 24, 32, 40, 48, 64
```

Recommended desktop layout values:

- Sidebar horizontal padding: 16–20 px.
- Main workspace padding: 24–32 px.
- Region gap: 24 px.
- Search field height: 44–48 px.
- Standard row height: 56–64 px.
- Compact row height: 48–52 px.
- Player bar height: 88–96 px.
- Detail panel inner padding: 20–24 px.

### Shape

- Small controls: 10–12 px radius.
- Rows and search: 14–18 px radius where they are presented as surfaces.
- Dialogs and major panels: 20–24 px radius.
- Primary play button: circular.
- Sliders: pill track with circular thumb.
- Artwork: 12–18 px radius; never use excessive rounding that makes it resemble a card thumbnail.

### Elevation

Use three levels:

1. Tonal surface change, no shadow.
2. Thin outline for dialogs, selected panels and focus.
3. Soft shadow only for modal overlays and floating menus.

## 5. Iconography

- Use one consistent rounded-line icon family.
- Existing `iconSvg()` is reusable as an interim source, but its icon set should be normalized before modularization.
- Icons should be 18–20 px in navigation, 16–18 px in rows and 20–24 px in prominent controls.
- Use text labels or tooltips for unfamiliar actions.
- Never use emoji as UI icons.
- Every icon-only button requires an accessible name and visible focus state.

Required playback icons:

```text
play, pause, previous, next, repeat-one, repeat-all, shuffle,
volume, mute, queue, lyrics, like, add-to-playlist, more, close
```

Repeat-all and shuffle are future functionality; documenting their icon slots does not authorize implementation.

## 6. Component specifications

### Application shell

```text
AppShell
├── Sidebar
├── Workspace
│   ├── Topbar
│   └── RouteView
├── NowPlayingPanel (optional at narrow widths)
└── PlayerBar
```

The shell owns layout and theme attributes only. It must not resolve media, call providers or mutate playlists directly.

### Sidebar

- Persistent at desktop widths.
- Brand mark and Seyn wordmark at the top.
- Main navigation grouped as Home, Search, Library.
- User collections grouped as Playlists, Likes, History.
- Settings anchored at the bottom.
- Active item uses a rounded tonal container and accent icon, not a bright pill with heavy shadow.
- At compact desktop widths, collapse to an icon rail with tooltips; do not switch to a bottom mobile navigation bar.

### Topbar and search

- Search field is the primary topbar element.
- Use a 44–48 px rounded surface with a search icon, placeholder and clear action when populated.
- Search button should not compete visually with the field; Enter remains supported.
- Category controls appear below the search field or within the search view, not in the global sidebar.
- Only expose categories supported by the existing application: Songs and Videos. Albums, Artists and Playlists remain future UI until backed by data paths.

### Song row

```text
[art] [title / artist] [duration] [like] [more]
```

- 48–52 px artwork for standard rows.
- 72–96 px artwork for video rows where aspect ratio matters.
- Title is primary; artist is secondary.
- Duration is right-aligned and visually quiet.
- Actions appear on hover/focus but remain keyboard reachable.
- Current track uses a tonal selected state and accent marker; do not rely on colour alone.

### Home

The home view should use a vertical hierarchy, not a dashboard grid:

1. Greeting or contextual heading.
2. Continue listening / recently played horizontal strip.
3. Personal recommendations.
4. Liked songs and existing playlists.

Horizontal collections use large enough artwork to communicate content but avoid excessive card decoration. Existing recommendations, history and playlist data remain the source of truth.

### Search

- Search heading and status/count on one line.
- Songs and Videos segmented controls use a compact Material expressive segmented button group.
- Results are dense rows with artwork, title, artist, duration and contextual actions.
- Loading, empty, provider failure and cancellation states must occupy the result region without shifting the whole layout.
- Repeated search should preserve the existing metadata cache behavior.

### Now Playing

At wide desktop sizes, the now-playing view is a three-area composition:

```text
[sidebar] [large artwork + identity + controls] [lyrics / queue panel]
```

The center is strictly vertical at every desktop width. Its order is square
artwork, title with like/more actions, artist, seek control with timestamps,
transport controls, then compact volume. The center must not switch to an
artwork-and-controls row at larger widths or ultrawide resolutions.

Center region:

- Artwork is the dominant visual element, occupying approximately 480–560 px at 1920 × 1080 and shrinking responsively when needed.
- Track title is prominent but not oversized.
- Artist sits below with secondary contrast.
- Like and playlist actions sit near identity, not mixed into transport.
- Seek slider spans the control region with elapsed and remaining time.
- Primary play/pause is a 56–68 px circular expressive control.
- Previous and next are 24–32 px controls.
- Repeat and shuffle are separate stateful controls when implemented.

Background:

- Use a restrained radial or linear artwork glow behind the content, transitioning over approximately 400–700 ms when the track changes.
- Keep the central content on a stable dark tonal layer for contrast; do not wrap the composition in a large card.
- Do not animate a fake waveform unless it is explicitly labelled as decorative and does not imply audio analysis.

### Lyrics panel

- Panel header uses a Lyrics / Queue segmented switch.
- Lyrics use 22–28 px text in the expanded now-playing view with comfortable vertical spacing.
- Active lines use medium or semibold emphasis and artwork-derived colour influence without a bright rectangular highlight.
- Timestamped lines are independently scrollable and seekable when the existing playback controller can safely seek.
- Static lyrics use readable paragraphs without pretending to be synchronized.
- Loading, unavailable and empty states are explicit.
- Keep scroll position stable when metadata refreshes unless the current line changes.

### Queue panel

The contextual panel uses the existing queue model and playback callbacks:

- Current item at the top with selected treatment.
- Upcoming items in compact rows.
- Clear distinction between queued items and recommendation suggestions.
- Per-item Play next, Add to queue and Remove actions.
- Drag handle and drop target states for reordering.
- Queue header actions for shuffle, repeat and clear.
- Empty queue state with a clear path back to search or library.

Do not create a second queue implementation. Reordering, remove, clear-upcoming and current-track actions remain backed by the existing model.

### Bottom player bar

Persistent while browsing at desktop widths:

```text
[thumbnail + title + artist] [transport + progress] [lyrics / like / volume / queue]
```

- Height: 88–96 px.
- Left identity area has a 52–60 px thumbnail.
- Center transport stays visually centered in the window, not merely centered in the remaining flex space.
- Progress row includes elapsed and duration labels.
- Right actions remain compact and do not collapse into tiny targets.
- When no song is active, show a quiet empty state rather than disabled-looking clutter. Hide the bar in expanded Now Playing so controls appear exactly once.

### Library, playlists, likes and history

- Library uses the same dense song-row grammar as Search.
- Playlists use a collection header plus a sortable song list; avoid large folder cards as the primary desktop interaction.
- Likes and History use list-first layouts with clear counts and empty states.
- Playlist ordering controls should be discoverable without making every row visually noisy.

### Settings

Use a single-column settings content region with grouped sections:

- Appearance: theme mode and future dynamic colour preference.
- Playback: volume and existing repeat-one setting.
- Lyrics: synchronized lyrics preference.
- Library: music folder refresh.
- Storage: cache status and cache clearing.

Settings cards should be tonal containers, not dashboard widgets. Preserve existing settings semantics and validation.

## 7. Responsive desktop behavior

The app remains desktop-first. The minimum usable window should remain approximately 1024 × 700; exact minimums must be validated before implementation.

| Viewport | Layout |
|---|---|
| 1920 × 1080 | Full sidebar, artwork-led workspace, right lyrics/queue panel; no duplicate player bar in Now Playing |
| 1366 × 768 | Full sidebar, reduced right panel, compact artwork and controls |
| 1280 × 800 | Full sidebar, right panel if content permits; otherwise collapsible detail drawer |
| 1024 × 768 | Narrow sidebar, responsive artwork and controls; right panel becomes a toggleable drawer |
| Ultrawide | Cap content measure; do not stretch rows and lyrics across the full window |

Rules:

- Sidebar collapse happens before content becomes unusably narrow.
- Right panel can collapse into a drawer below the detail breakpoint.
- The mini-player remains available throughout browsing; expanded Now Playing owns its transport controls.
- Search and transport controls retain minimum hit targets.
- Do not introduce a mobile bottom navigation pattern.
- Long titles truncate with accessible full text via tooltip or title attribute.

## 8. Motion and interaction

### Timing

```text
Micro feedback: 100–140 ms
Hover/focus: 140–180 ms
Panel open/close: 220–280 ms
Artwork and theme transition: 400–700 ms
Modal entrance: 180–240 ms
```

Use `transform` and `opacity` for motion wherever possible. Avoid layout-triggering animations during playback.

### Required interactions

- Rows brighten on hover and use a stronger state on keyboard focus.
- Play/pause swaps icon with a short opacity/scale transition.
- Primary play button has pressed feedback without bouncing continuously.
- Lyrics and Queue panel switching uses a short horizontal or fade transition.
- Artwork loading uses a tonal placeholder and crossfade; never flash white.
- Navigation changes preserve scroll position per view where practical.
- Dynamic colours transition once per track, not on every artwork decode event.

### Reduced motion

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 1ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 1ms !important;
    scroll-behavior: auto !important;
  }
}
```

Reduced motion must not remove state communication; selected, playing, loading and error states still require non-motion visual cues.

## 9. Accessibility requirements

- Maintain visible keyboard focus with contrast against every dynamic surface.
- Minimum interactive target: 40 × 40 px for desktop controls; 44 × 44 px for primary controls where space permits.
- Text and icon contrast must meet WCAG AA against the active dynamic palette.
- Never communicate playing, liked, selected or error state by colour alone.
- Use semantic headings and landmarks for sidebar, main content, detail panel and player.
- Announce playback errors and loading failures through an accessible status region.
- Give every icon-only control an accessible name.
- Preserve keyboard access to search, rows, transport, lyrics, queue and dialogs.
- Support high zoom without clipping the player controls.
- Avoid autoplaying sound from a navigation or visual transition.

## 10. Proposed frontend component architecture

This is a presentation architecture for incremental migration. It must not alter playback or provider contracts.

```text
src/renderer/
├── app/
│   ├── AppShell.js
│   ├── routes.js
│   └── themeController.js
├── state/
│   ├── store.js
│   ├── selectors.js
│   └── actions.js
├── playback/
│   ├── PlaybackController.js       # existing playback behavior adapter
│   ├── playbackSelectors.js
│   └── playbackMetrics.js
├── queue/
│   ├── QueueModel.js                # future queue semantics
│   ├── QueuePanel.js
│   └── queueSelectors.js
├── metadata/
│   ├── metadataController.js        # existing preload/IPC calls
│   └── metadataSelectors.js
├── views/
│   ├── HomeView.js
│   ├── SearchView.js
│   ├── LibraryView.js
│   ├── PlaylistView.js
│   ├── LikesView.js
│   ├── HistoryView.js
│   └── SettingsView.js
├── components/
│   ├── SongRow.js
│   ├── Artwork.js
│   ├── SearchField.js
│   ├── SegmentedControl.js
│   ├── LyricsPanel.js
│   ├── NowPlayingPanel.js
│   ├── PlayerBar.js
│   └── EmptyState.js
└── icons/
    └── iconSvg.js
```

Responsibilities:

- **Presentation components:** receive data and callbacks; do not call `window.electronAPI` directly.
- **Playback controller:** owns existing playback lifecycle, source validation, cancellation and recovery.
- **Queue model:** future owner of queue order, current index, repeat and shuffle semantics; do not invent it as part of visual redesign.
- **Metadata controller:** adapts existing preload/IPC operations and stale-response behavior.
- **Store:** owns normalized application state and dispatches actions.
- **Theme controller:** derives and applies semantic CSS variables; does not own playback.
- **Selectors:** derive view-specific data without mutating global state.

Migration sequence:

1. Extract icon and primitive control rendering without changing behavior.
2. Extract `PlayerBar` and `NowPlayingPanel` behind the existing playback callbacks.
3. Extract `SongRow` and list views.
4. Move navigation and settings state into the store.
5. Introduce a first-class queue model only after its semantics are approved.
6. Add dynamic theme derivation behind a feature flag or fallback-safe controller.

## 11. Existing versus proposed functionality

### Existing and must remain supported

- Local music playback.
- Supported online native streaming.
- Cache-first playback.
- Search for Songs and Videos.
- Recommendations, lyrics and similar-song metadata.
- Likes, first-play history and playlists.
- Playlist ordering and song removal.
- Volume, mute, seek, previous, next and repeat-one.
- Settings, cache management and theme light/dark mode.
- Playback and metadata cancellation/error handling.

### Proposed visual or architectural improvements

- Dynamic artwork-derived colour roles.
- OLED black theme.
- Dedicated Now Playing centerpiece.
- Peer Lyrics / Queue panel.
- More expressive segmented controls.
- Presentation component extraction.
- First-class queue model.
- Repeat-all and shuffle controls.
- Play-next and add-to-queue operations.
- Queue drag-and-drop ordering.
- Explicit playback error/status surfaces.

Proposed functionality must not be shown as operational UI until its underlying behavior exists.

## 12. Implementation roadmap

### Phase UI-A: primitives and tokens

- Consolidate duplicate CSS token blocks.
- Introduce semantic colour, type, spacing and shape tokens.
- Normalize icon sizing and focus styles.
- Preserve existing selectors and behavior during migration.

### Phase UI-B: shell and playback centerpiece

- Recompose sidebar, topbar, main workspace, detail panel and player bar to match the reference proportions.
- Extract `PlayerBar`, `Artwork`, `NowPlayingPanel` and `LyricsPanel`.
- Preserve existing playback callbacks and metrics.

### Phase UI-C: browsing views

- Extract SongRow, SearchView, HomeView, LibraryView, LikesView and HistoryView.
- Maintain existing metadata caching and category-aware search.
- Add loading, empty and error states without changing provider behavior.

### Phase UI-D: theme controller

- Evaluate Material Color Utilities integration.
- Implement artwork seed extraction, contrast validation and fallback palette.
- Add dynamic dark, OLED and dynamic light modes.
- Measure colour extraction overhead before enabling by default.

### Phase UI-E: queue model and queue UI

- Audit and approve queue semantics.
- Implement current/upcoming queue, add-next, remove, reorder, repeat-all and shuffle.
- Add automated queue transition and cancellation tests.
- Do not couple queue preparation to remote media retention without a separate provider-permission decision.

### Phase UI-F: polish and verification

- Validate all target desktop sizes.
- Run keyboard, contrast, reduced-motion and long-content audits.
- Compare against the approved reference at 1024, 1280, 1366, 1920 and ultrawide widths.
- Measure renderer performance and memory after modularization.

## 13. Acceptance criteria for the future prototype

- The visual hierarchy matches the supplied reference without copying unsupported controls.
- Existing playback and metadata behavior remains intact.
- No provider, cache, security or IPC changes are required for the first visual prototype.
- Dynamic colour transitions preserve contrast and do not cause visible layout or playback stalls.
- The right panel can represent Lyrics now and Queue later without a second competing layout system.
- The player bar remains usable at 1024 × 768.
- Keyboard navigation, reduced motion and screen-reader labels are present before visual polish is considered complete.

## 14. Final production refinement rules

These rules supersede earlier prototype copy and spacing decisions where they conflict. They describe the production presentation grammar and are mandatory for future UI work.

### Typography

- Use the installed `"Noto Sans", "Liberation Sans", Arial, sans-serif` stack as the production family. Do not depend on a remote font CDN.
- Define semantic roles: display 32–40px/700, page heading 30–38px/700, section heading 18–20px/650, track title 14–15px/600, body 14px/400–500, caption 12px/400–500.
- Apply `font-variant-numeric: tabular-nums` only to timestamps, durations, counts and other aligned numeric values.
- Typography must be verified from computed/rendered styles. A declaration containing `Inter` is insufficient if the active font is unavailable.
- Form controls inherit the UI font. Monospace is reserved for technical diagnostics, never for the application interface.

### Spacing and alignment

- Use the shared 4px scale: `4, 8, 12, 16, 24, 32, 48`.
- Page headings, collection grids and song lists share one content boundary. Do not separate a heading from its action with an unrelated descriptive toolbar.
- Use 24–32px page padding, 24px region gaps, 12–16px row/card gaps and 8–12px control gaps.
- Prefer one layout gap over stacked arbitrary margins. Avoid oversized empty hero regions and nested decorative containers.

### Icons and controls

- Standard icons render at 20px; prominent playback icons may use 22–24px; row and secondary icons use 16–18px.
- SVGs must have explicit width, height and flex-basis. Never allow a generic `.icon { width: 100%; height: 100% }` rule to size standalone icons inside buttons.
- Buttons retain at least 40×40px interaction areas, with 44–48px for primary playback controls. Visible artwork and icon geometry remain smaller than the hit area.
- Use one rounded-line icon family, explicit accessible labels and visible focus states.

### Interface copy

- Use direct page headings: `Search`, `Library`, `Playlists`, `Liked songs`, `History`, `Settings`.
- Remove decorative eyebrow labels, status slogans, promotional descriptions and invented product voice. Keep copy only when it communicates an action, count, loading/error state or useful instruction.
- The Home greeting is one short sentence selected once per application session; it must not change during rerenders or navigation. Do not add a profile system for greetings.

### Playlist presentation

- The playlist page has one header row: `Playlists` on the left and a compact `New playlist` button on the right.
- Existing playlists use a responsive, consistently sized square-artwork grid. Each card contains artwork, name and track count with a quiet hover state.
- The create action is a compact button with a 20–24px plus icon, never a large empty card or full-height icon tile.
- Missing artwork uses the neutral application placeholder and never fake production data.

### Contextual panel and colour

- Lyrics/Queue is an optional contextual panel. With no selected track it starts collapsed and must not reserve a large empty region; explicit Lyrics or Queue controls open it.
- Lyrics prioritize 22–28px readable text, approximately 1.25 line height, spacious vertical rhythm and clear active-line treatment. Queue rows use the same artwork/title/artist grammar as the main list.
- Surfaces stay neutral near-black (or intentional light/OLED equivalents). Artwork-derived colour is limited to primary controls, selection, progress and a restrained Now Playing glow.
- No permanent page-wide purple/pink radial glow. Neutral fallback is used until eligible artwork is available.

### Artwork interaction and collection geometry

- Artwork cards use the shared SVG play icon, never emoji or Unicode playback glyphs.
- Hover and keyboard focus dim the artwork and reveal a compact 36px circular
  play action with a 150–200ms opacity/transform transition.
- Artwork grids use bounded square cards (`150–240px` depending on context),
  stable gaps and start alignment. One or two items must never stretch to fill
  the entire content width.
- Expanded artwork may prefer a distinct high-resolution provider variant;
  lists and queue rows use the compact variant. Low-resolution artwork remains
  an immediate fallback while a higher-resolution image loads.

### Keyboard playback

- When focus is not in a typing control, Right/Left Arrow seek by ±5 seconds
  through the playback controller. Space toggles playback in the same context.
- Seeking clamps to known duration and remains safe before media metadata is
  available. Native input, button and slider interactions take precedence.

### Focus and horizontal collections

- Only interactive controls and seekable lyric lines are keyboard-focusable.
  Layout wrappers, scroll regions and the main content root must not use
  `tabindex` for route changes.
- Mouse focus does not produce a visible ring. Keyboard focus uses a subtle
  artwork-accented ring with a neutral separation halo; never use a global
  `*:focus { outline: none; }` reset.
- Continue listening and similar artwork collections remain single-row,
  horizontally scrollable collections with bounded square cards. Five items
  must not wrap into a second row or stretch to fill the page.

### Artwork resolution

- Search providers may expose multiple thumbnail sizes. Preserve the highest
  returned artwork for expanded Now Playing and use the same provider result
  for list thumbnails unless a distinct lightweight field already exists.
- Never invent an image URL, use an unrestricted proxy, upscale artwork or
  replace missing artwork with generated content.

### Prohibited patterns

- Monospace as the interface font.
- `width: 100%` or `height: 100%` as a generic SVG sizing rule.
- Decorative all-caps eyebrow labels, marketing copy, status slogans or redundant subtitles.
- Oversized create cards, giant plus icons, inconsistent card widths or detached page actions.
- Large decorative banners, excessive gradients/glass effects, persistent colour washes or fake recommendations.
- A permanently open empty Lyrics/Queue panel, duplicate playback controls or a second audio element.

