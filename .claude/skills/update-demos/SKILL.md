---
name: update-demos
description: Record, refresh or author short animated demos (MP4 + poster for the project pages' carousels, short boomerang clips for the home carousel; animated WebP or GIF on request) of a project's key features, captured from its live website with a smooth drawn cursor, eased scrolling, zooms and minimal captions. Use when the user runs /update-demos or asks to make, record, refresh or re-record a demo, animated preview, GIF, screen recording or walkthrough video of one of their projects, or says a demo is out of date because the UI changed.
argument-hint: <project or demo id> [more...]
---

# Update project demos

Record short, polished demo loops from the live sites. Everything is driven by
[demos.json](demos.json); the scripts live in [scripts/](scripts/). A demo is a list of
declarative steps (click, type, scroll, caption, zoom), so refreshing after a UI change means
re-running it, and fixing a selector if one broke. You never write new recording code.

Arguments: `$ARGUMENTS`: project names (matched loosely against keys, names and aliases) or
demo ids. With no arguments, run `--list` and ask which to record.

## How it works

1. **Record** ([lib/browser.mjs](scripts/lib/browser.mjs), [lib/director.mjs](scripts/lib/director.mjs)):
   Chromium starts with a *real* device scale factor (2×), so the CDP screencast delivers
   2560×1600 frames. That's only ~10–13 frames per real second, so the page runs on a
   **dilated clock** ([lib/overlay.js](scripts/lib/overlay.js)) while recording: `performance.now`,
   `Date.now`, rAF, timers and CSS/Web Animations all run at `timeScale` (0.35×). Frames are
   timestamped and compressed back to page time, which gives ~28–30 fps at full resolution.
   A drawn cursor glides along eased arcs and ripples on click (it's a top-layer popover, so
   it stays above modal dialogs), and real mouse and keyboard events follow it. WebGL apps
   set `gpu: true` to render on the real GPU (see [WebGL apps](#webgl-apps)).
2. **Compose** ([lib/compose.mjs](scripts/lib/compose.mjs)): resamples to a constant frame rate,
   applies zooms by cropping the 2× frames (so a 1.6× zoom stays sharp), draws captions
   (rendered with HTML/CSS in Chromium, never zoomed), optionally sets the page in a window or
   browser frame, and crossfades the end into the start so loops are seamless. Writes a
   lossless `master.mkv`.
3. **Encode** ([lib/encode.mjs](scripts/lib/encode.mjs)): from the master to `mp4` (H.264, BT.709)
   and `poster` (jpg), which is what the site's pages use. `webp` (animated, works in `<img>`),
   `gif` and `webm` are off by default; ask for them with `--formats` when the user wants a
   file to post elsewhere. They write into the same `outDir`, so send them to `--out
   <scratchpad>` unless they belong in the repo.

The project's `site`, `aliases`, `localStorage` seeds and `hide` list come from
[../update-thumbs/thumbs.json](../update-thumbs/thumbs.json) (same key, or `"extends": "<key>"`),
so a project's setup lives in one place. Set any of them in demos.json to override.
fonts.conf (Windows fonts under WSL) is shared with update-thumbs too.

## 1. Setup (first run only)

```bash
cd .claude/skills/update-demos/scripts && [ -d node_modules ] || npm install
```

Playwright is pinned to 1.61.1 to match the cached Chromium, like update-thumbs.
`ffmpeg-static` brings an ffmpeg with libx264/libwebp/libvpx (the system has none), and
`sharp` does the compositing.

## 2. Refresh an existing demo

```bash
node .claude/skills/update-demos/scripts/record.mjs --all --check            # every demo, steps only
node .claude/skills/update-demos/scripts/record.mjs juxtaglobe --check       # one project's demos
node .claude/skills/update-demos/scripts/record.mjs juxtaglobe-tour          # record + compose + encode one demo
```

A project name means all of its demos (most have a `-tour` and a `-hero`); pass a demo id, or
`--only <id,id>`, to do fewer. After a site's UI changes, start with `--all --check` (or that
project's `--check`): it runs the steps at real speed without capturing, about as long as the
demos themselves. A failure names the step (or "setup step") and selector. It also warns when a
`hide`/`remove` selector is invalid or matches nothing, which usually means the site changed
and the UI that selector hid is back on screen. When a step fails, re-probe the page (see §3),
fix that step, and check again. If a feature moved or was renamed, keep the demo's intent (its
`note`), update the caption if the wording no longer fits, and tell the user.

A recording goes to `scripts/.work/<id>.tmp` and replaces the last one only when it finishes,
so a failed run still leaves the previous recording for `--compose`/`--encode`.

A full run takes about the demo's length ÷ `timeScale` plus a minute to compose and encode
(a 52 s DOM-page demo at 0.35×: ~3.5 min; 39 s JuxtaGlobe at 0.6×: ~2.5 min). Each run
prints the step log with page-time offsets, the effective frame rate (warns if below `fps`),
and the size of each output.

Before overwriting, check `git status public/demos`. If the targets have uncommitted
changes, ask first.

## 3. Author a new demo

1. **Pick the story.** 30–60 seconds, 4–8 beats, one caption per beat (the user preferred the
   longer cuts over a 24 s one). Each beat should show something the project is *for*, its
   signature interaction, not a tour of every page: the user dropped a Criterion Club demo
   that walked through pages (home → film → search → sort → log → profile → almanac). Show
   the features that make the project worth a look, in a natural path through the app: land, open something,
   use the signature interaction, end on a satisfying view. Read the project's page component
   in `src/components/` and its `Home.tsx` card description to learn what the user highlights.
2. **Probe** the live pages for selectors. update-thumbs' probe prints headings, buttons and
   sections with y-ranges, plus same-site links:
   ```bash
   node .claude/skills/update-thumbs/scripts/probe.mjs https://example.com/#/page --max-y 2500
   ```
   For buttons without text, read their `aria-label` (in the page or the source). The
   update-thumbs [Project notes](../update-thumbs/SKILL.md#project-notes) list recipes per
   site (URL state, localStorage seeds, inner scroll containers) that apply here too.
3. **Write the demo** under the project's `demos` in demos.json, with a `note` saying what it
   shows. Run `--check` until it passes, then record.
4. **Verify state through the DOM**, not by looking: a `waitFor` after each click that
   navigates or opens something, and an `assert` where a step should produce visible state
   (e.g. `"assert": "document.querySelectorAll('.vf-stavenote').length === 16"`).

### Demo schema

```jsonc
{
  "id": "juxtaglobe-tour",      // output file stem: public/demos/juxtaglobe-tour.mp4 …
  "note": "what it shows",      // for humans; used when re-authoring
  "path": "/#/",                // start page, resolved against the project's site
  "waitFor": "text=…",          // must appear before recording starts
  "localStorage": {}, "hide": [],   // merged with the project's; hide keeps the space
  "remove": [],                 // CSS selectors collapsed with display:none (busy or niche UI)
  "setup": [ /* steps run before recording starts (dismiss a dialog, set state) */ ],
  "settle": 800,                // real ms to wait after setup before recording
  "steps": [ /* see below */ ],
  // any default can be overridden per project or per demo:
  "viewport": {…}, "gpu": false, "timeScale": 0.35, "pace": 700, "style": { "frame": "browser" }, "formats": {…},
  "boomerang": false            // play forward, then backward to the opening frame (replaces loopFade)
}
```

### Steps

Each step does at most one action, plus optional `caption`, `waitFor`, `waitForHidden`
(e.g. a dialog finishing its exit animation), `assert` and `wait`.
Times are page milliseconds. `wait` is the pause after the step (default `pace`, 700).

| Step | Does |
|---|---|
| `{ "caption": "Search everything" }` | Shows a caption until the next caption or `"caption": null`. Can ride on any step. |
| `{ "click": "sel" }` | Scrolls the target into view if needed, glides the cursor there, presses. `offset: [fx, fy]` aims within the box (default center); `moveMs`, `dwell` (pause before the press). |
| `{ "hover": "sel" }` | Glides there; real hover state applies. |
| `{ "drag": "sel", "by": [dx, dy] }` | Glides to the target (or `[x, y]`), presses, drags with real pointer moves every frame, releases. `to: "sel"` or `to: [x, y]` instead of `by`; `duration` (1500), `linear: true` for constant speed. Rotates globes and maps, moves sliders. |
| `{ "wheel": "sel", "by": -3000 }` | Glides to the target, then spreads that much wheel delta over `duration` (1500), paced by the clock. Negative zooms in on most maps and globes. `"wheel": true` wheels wherever the cursor is. |
| `{ "type": "text", "into": "sel" }` | Clicks `into` (optional; else types into the focused field), then types with human jitter. `delay` per char (65), `clear: true`. |
| `{ "press": "Enter" }` | Key press. |
| `{ "select": "sel", "value": "x" }` | Clicks a `<select>` and picks a value. |
| `{ "scroll": "sel" }` | Eased scroll to an element. `block` start/center/end (start), `offset` px, `duration` (1200). Finds the element's scroll container itself. Hover is off while it scrolls (no tooltips flickering under the resting cursor) and settles once at the end; `keepHover: true` leaves it live. The auto-scroll before a click or hover works the same way. |
| `{ "scroll": 0 }` / `{ "scroll": { "by": 600 } }` | Absolute or relative; `within: "sel"` for an inner scroll container. |
| `{ "zoom": 1.5, "on": "sel" }` | Eases the camera to that scale centered on the element (`at: [x, y]` for a point). `"zoom": "fit"` frames the element's box (`pad` 32, `max` 2). `{ "zoom": 1 }` zooms back out. Zoom persists, and the camera pans by itself when a later target falls outside it. |
| `{ "click": "sel", "zoom": "fit" }` | `zoom` on click, hover or type zooms toward the target while the cursor travels. |
| `{ "goto": "/#/route" }` | Navigates (prefer clicking links, which reads better). |
| `{ "cursor": "hide" }` | Fades the cursor out or back in (`"show"`). |
| `{ "eval": "js" }` / `{ "assert": "js" }` | Runs JS in the page; `assert` fails the step if falsy. |
| `{ "wait": 1500 }` | Hold. |

Selector gotchas are the same as update-thumbs: use `:has-text()` or `>> text=` for buttons
whose label sits in a child `<span>`, match source-case text (not CSS-uppercased), and prefer
`a[href='#/route']` or `aria-label` over position.

### WebGL apps

Set `"gpu": true` on the project for canvas/WebGL apps (three.js, maps). Without it Chromium
falls back to SwiftShader software rendering at ~4 fps at 2×. With it, ANGLE renders on the
real GPU (under WSL: D3D12 via `/dev/dxg`) and the capture runs at ~50 fps, so `timeScale`
can go up to 0.6–1. On ordinary DOM pages it varies, so benchmark before turning it on: it
doubled Modal Chord Buildr (23 → 45 fps at 1.25×; 52 at 1.5×), did nothing for PlantyJ's
photo wall (17 vs 18) and was erratic on Criterion Club. To benchmark, start a screencast
on the page with and without the GPU flags (lib/browser.mjs) during a scripted scroll and
count frames per second.

### Style

`defaults.style` controls the look. `frame` is `none` (just the page, the default for site
carousels), `window` (rounded window with shadow on a gradient) or `browser` (window plus a slim
title bar with traffic lights and the site's host; good for social posts). `width` is the output
canvas width (1600; must stay ≤ viewport × scale or the zoom goes soft).

`caption.*` sets the captions ([lib/captions.mjs](scripts/lib/captions.mjs)), sized in CSS px
for a 1280-wide frame whatever the demo's viewport, so captions match across demos (Eurovision
sets its own `size`, since its 1.35 slide is drawn smaller on the page). The default follows the personal site. A near-square block
(`radius` 3) of translucent teal glass: the video behind it blurred (`glass.blur` 14), a teal
`background` gradient at ~64% over that, and a faint inset highlight (`border`). Text is white
Helvetica (`font`, `size` 24, `weight` 600) after a teal diamond (`marker: "diamond"`, color
`accent`) like the site's section headings. Behind the block, a thin outline `frame` (`offset` 5,
`color`, `width`) is offset to the lower right: the layered-frames motif of the logo and
carousels. It's clipped so it never shows through the glass. `frame: null`, `marker: null` or
`glass: null` drops each.

Motion: a caption **enters** by rising `rise` px (8) into place on an expo ease-out over
`enter` ms (460), its text a beat behind and its frame sliding out last. When the next caption
follows straight on (each step's caption ends where the next begins), the block stays and
**morphs** over `morph` ms (560). Its width eases to the new line while the old text lifts out
and the new one rises in. A caption with nothing after it **exits** over `exit` ms (280),
fading and settling down. `bottom` (0.09 of the height) clears the carousel's indicator bars. A
caption too wide for 86% of the frame wraps onto balanced lines, and compose warns so you can
shorten it. Each distinct caption moment is drawn once in Chromium and cached. Captions are
drawn at compose time, so restyling them needs only `--compose`, not a new recording. Try a style without re-recording:

```bash
node .claude/skills/update-demos/scripts/record.mjs juxtaglobe-tour --compose --frame browser --out <scratchpad>/try
node .claude/skills/update-demos/scripts/record.mjs juxtaglobe-tour --encode --formats gif     # formats only
```

Caption copy: sentence case, no trailing period, about 3–7 words, naming what the viewer
sees, not marketing ("Search films, people and reviews", not "Blazing-fast search!").

### Time dilation caveats

- `<video>`, YouTube embeds and audio aren't slowed, so they play ~3× fast in the output.
  Avoid them, or set `"timeScale": 1` on that demo. At 1× the capture drops to ~12 fps at
  scale 2, so pair it with `"scale": 1.25` (~30 fps) and a `style.width` of 1600 or less.
- **Apps driven by the Web Audio clock** (sequencers, metronomes: anything timed with
  `AudioContext.currentTime` or a worker tick) can't be slowed, so their playback would run
  ~3× fast in the output. Record them at `"timeScale": 1`, and get the frame rate from `gpu`
  and/or a lower `scale` (Modal Chord Buildr: `gpu`, `scale: 1.5`).
- Network responses arrive ~3× faster in page time, which reads as a snappy app. Make
  loading-dependent steps wait with `waitFor`, not a fixed `wait`.
- If a page misbehaves only under recording (passes `--check`, fails recording), suspect its
  timers and try `--time-scale 0.5`.
- An animation that sits on its first frame only in recordings (it ran fine in `--check`) is
  a clock mismatch. CDP's playback rate also slows Chrome's native rAF timestamps, so the
  overlay hands rAF callbacks the dilated `performance.now()` instead. Recharts' line draw-in
  stalled until that change (GB Meter's temperature line never appeared). If another library
  stalls, compare its clock (`document.timeline`, `event.timeStamp`) with `performance.now()`
  under `--time-scale 0.35`, and keep any fix in overlay.js, not in the site.

## Project notes

Recipes the manifest depends on that aren't obvious from the live site:

- **Tour viewports** are smaller than the page's screenshots (1040 to 1180 wide, Eurovision 800)
  at the same aspect ratio, so the app's own text reads larger in the carousel. Heroes keep the
  screenshot's viewport.
- **JuxtaGlobe** (`gpu: true`, `timeScale: 0.6`): the user finds Compare Sizes and Lock Globes
  (relative space and dimensions) the most interesting part, so the tour is built on them.
  Picking a landmark **unlocks** the globes, so click *Lock Globes* again after choosing a pair.
  Manhattan at its own span shows seams in the imagery along the Hudson. Don't use Dubai (the
  user's call). The Hollywood Sign doesn't read from straight above, since its letters stand upright. The primary globe is `canvas >> nth=1`.
  Location buttons are `button[aria-label^='Primary view']` and open a combobox with place
  options (`[role=option]:has-text('…')`). *Compare Sizes* switches to dual-point and opens the
  secondary search with famous places. Picking a landmark **auto-zooms both globes to
  ~alt 0.00008**, so don't wheel in after it (the tiles go blurry); wheel *out* a little
  (+2600) for a pull-back. Getting back to the whole globe from there takes ~+21000, so do
  globe-scale beats (antipodes, prehistoric) before the comparison. Each 1000 of wheel
  scales altitude by ~0.6. Escape doesn't close *Options & Info*; click
  `div:has(> h2:has-text('Options & Info')) > button`. Dragging the primary globe also moves the
  primary point, so a later *Compare Sizes* compares wherever the drag left it.
- **GB Meter** (`gbmeter-tour`): setup clicks *Try the Demo* (unrecorded). The demo dataset
  ships a sample time-of-use schedule; the user finds it busy and niche, so setup turns its
  bands off with a JS click (`eval`, since the chip is collapsed) and `remove` collapses the
  chip (`div:has(> button > svg.lucide-calendar-clock)`) and the Peak Rate Split card
  (`div[class='rise-in'][style*='420ms']`). Keep TOU out of GB Meter demos. *Temp* opens a
  location prompt (`input[placeholder^='Zip code']`, then `Set`, then Escape to close);
  use a city (Minneapolis, which the site already names), not a ZIP. The guided-questions
  modal is `button:has-text('Answer Questions About Your Usage')`; its *Top Rankings* tab is
  `[role=tab]`. Filters sit below the chart, so filter, then scroll back to
  `button:has-text('Analysis')` to show the result. A question shows "Processing…" briefly.
- **ChordBuildr** (`chordbuildr-tour`, `timeScale: 0.28`; at 0.35 it captured 22 fps): chord
  type/root are Radix selects (`[aria-label='Chord type'] >> nth=N`); pick options with
  `role=option[name="9"s]` (exact), since `:text-is` doesn't match Radix items. Voicings are
  `button[aria-label='Voicing 2 of 4']`. The pencil (`Edit progression as text`) opens a
  textarea; `/` starts a section. Piano/Guitar/Ukulele, Full/Tab and Export are buttons below
  the cards; **piano has no Tab view**, so switch to guitar or ukulele before `Tab`. Switching
  format scrolls you to those buttons, so scroll up (`"scroll": 0`) to show the change.
- **PlantyJ** (`plantyj-tour`, viewport 1120×761 to match its 1.47 screenshots,
  `timeScale: 0.25`; `mp4` at 1280 wide, CRF 26, since the photo wall is costly to encode
  and ran 15 MB at the defaults). `plantyj:welcomed` comes from thumbs.json. A wall photo
  opens from its overlay's expand button (`button[aria-label='View <name> full screen']`;
  a first tap on the card only selects it), then `Details` opens `.info-modal-scroll`. The
  filter's search box is `input[placeholder^='name, taxa']`; the zone/species/tag sections
  are collapsed accordions. **Don't type a search on camera**: every key restarts the wall's
  420 ms reflow, so the cards hang mid-air until typing stops. Click one facet instead. Setup
  leaves Filter > Other expanded and opens the Monarch's details once, so on camera the panel
  opens in one go and the drawer doesn't stall decoding images. The details text is small, so
  zoom in and scroll to its section headings (`.info-modal-scroll p:text-is('Zone')`). The
  user doesn't want the sort feature shown, and wants plenty of the details. Web view nodes sit just above their name label: hover with
  `"text=Cardinal"` and `offset: [0.5, -1.05]`. Hovering lights up that species'
  relationships. The Telegram agent isn't on the site.
- **Modal Chord Buildr** (`modal-tour`, viewport 1180×867 to match its 1.36 screenshots,
  `timeScale: 1` for the audio clock, `gpu`, `scale: 1.5`). The thumbs recipes apply (seeded
  songs, Grid editor, `.vf-stavenote`). Setup clicks Both, Pin and chord 1, then calms the sequencer for the pattern beat: opens it,
  sets 92 BPM (an `eval` through the range input's native setter; the step asserts the `BPM(92)`
  label), 8th notes, and the "Up-down" preset (`button[title='Up, then back down']`) on C6, and
  hides it again. The user found the default 16-step pattern with double stops, and Vary,
  too fast and chaotic; the on-camera edit is Invert. The chord bar's
  Play doesn't draw notes, so tap chords (`button[aria-label^='Chord 2:']`) to show
  voicings. The sequencer's Play is `button >> text="Play" >> nth=0`; the chord bar's
  Play/Stop is `nth=-1` and stops everything. With Pin on, the pinned keyboard/score
  covers the top of the scroll area, so reveal sequencer and explorer controls with
  `block: "center"` or the click lands on the keyboard. Explorer add buttons are
  `[title='Add to sequence']` or `[aria-label=…]` depending on state. The mode picker
  options are `button:has(span:text-is('Lydian'))`. Song Sheets: `Sheet`, `Transpose up a
  semitone`, `button:visible:has-text('Step')` (a hidden "Steps" button also matches).
- **Eurovision Ranker** (`eurovision-tour`, viewport 800×592 to match its screenshots, aspect
  `1600 / 1184`). The categories URL (`c=vocals-1|song-1|staging-1` plus `r1`–`r3`;
  keep it as demos.json has it) opens on the Total tab, where dragging is disabled; switch to a category tab
  (`button:text-is('vocals')`) first. Cards are hello-pangea/dnd handles,
  `[data-rfd-drag-handle-draggable-id] >> nth=N`; `drag` with `to` another card's handle
  reorders. A step's `assert` runs before its `wait`, i.e. before the drop animation commits
  the new order, so check a drag in a following `{ "assert": …, "wait": 0 }` step (the demo
  stores the order in `window.__ids` with an `eval` before each drag). Heat map: the ellipsis
  menu (`button:has(svg[data-icon=ellipsis])`), then `[role=menuitem]:has-text('Heat Map')`.
  Setup seeds `er-song-modal-tab` in sessionStorage so a song opens on its votes. Sorter choices
  are `[aria-label^='Choose ']`; the pairs are random.
- **Comic Snaps** (`comicsnaps-tour`, viewport 1040×801, aspect `1600 / 1232`,
  `gpu`, which took it from 15 to 53 fps and removed a long stall while typing in the filter; `mp4` at 1280
  wide, CRF 26, since the art ran 6.3 MB at the defaults). Visual search asks before its model
  download unless `comic-snaps:visual-search` is `"on"` in localStorage. The model then
  takes ~7 s to load on first use and matches words until it's ready, so setup warms it with
  a throwaway query (an `eval` that resolves once the "Starting visual search…" note is gone)
  and clears it. The search field is `input.filter-search-input` inside the FILTER card; a
  visual query flips the sort header to `BY MATCH`. The full view's `Show details` and
  `Similarity graph` are aria-labelled buttons; the graph's metric dropdown is
  `button:visible:has(svg.lucide-chevron-down):has-text('SigLIP')`, and its options sit in that
  button's parent (the gallery's hidden sort menu has a CSD button too, and clicking that one
  changes nothing on screen). Wait for "Loading embeddings" to go, and assert on "nearest panels by CSD". Results depend
  on the live gallery, so the opened panel changes as panels are added.
- **Criterion Club** (`criterion-tour`, viewport 1120×772, aspect `1600 / 1102`): opens on the home
  page and goes through a film page, the log, the almanac and the connection graph. The log's
  filters open from `button[aria-label='Search the log']`; members and order are button groups
  labelled `Filter by member` and `Order`. The film page and graph node are tied to Alphaville
  (`tt0058898`), and `Show details for` picks an entry by position, so check both when the
  picks move on.

## 4. Report

- The user reviews the visuals. Don't open the outputs to judge how they look; rely on the
  step log, `waitFor` and `assert`. Do mention any step whose content differs from the `note`
  because the site changed.
- List the files written with sizes and duration. Expect ~4–6 MB of mp4 for 40 s at 1600 px.
  Animated WebP runs larger (~10 MB for 40 s at 1200 px), which is why it's off by default.
- `scripts/optimize-images.ts` only processes png/jpg under `public/images`, so files in
  `public/demos` are served as written.
- Say which pages show the demo (grep `src` for `/demos/<id>`). A new demo isn't on any page
  until it's added (§5, or `heroClip` in `src/data/site.ts` for a hero clip); offer that rather
  than doing it unasked.
- If you added or changed demos.json entries, say so. They're part of the skill and should be
  committed with it (`scripts/.work/` is gitignored).

## 5. Put a demo on a page

A demo is the **first slide** of the project page's screenshot carousel
([ImageCarousel](../../../src/components/ImageCarousel.tsx)), ahead of the image paths:

```tsx
// The demo leads; `heroOf` keeps the home card's screenshot morphing into it
const imagePaths: CarouselSlide[] = [
  {
    video: "/demos/juxtaglobe-tour.mp4",
    poster: "/demos/juxtaglobe-tour.poster.jpg",
    label: "JuxtaGlobe demo: …",          // what happens in it, for screen readers
    heroOf: "/images/juxtaglobe1.png",    // the project's imageUrl in src/data/site.ts
  },
  "/images/juxtaglobe1.png",
  …
]
```

`heroOf` must be the project's home card image (`imageUrl` in `src/data/site.ts`). The page
transition morphs the card into whichever visible element has that `data-vt-src`, so the video
slide carries it and the transition waits on its poster. Open the demo on a view close to that
card image so the morph reads as one picture.

How the slide behaves: it starts downloading when the carousel is within a screen of view
and plays once it's the active slide and half on screen. The poster is drawn as an image over
the video until a real frame is on screen, so mobile browsers don't blink between the two.
It plays once from the start each time it comes round, holds the carousel while it
plays, and moves to the next slide when it ends. A pause/play button sits bottom-left. Tapping
it opens the lightbox, which plays the video over its poster. Under reduced motion it waits on
the poster and turns like a screenshot unless the visitor presses play. `aspect` defaults to
1.6 (the 1600×1000 output of a 1280×800 viewport); pass the real ratio for any other
viewport or a framed style (PlantyJ `1600 / 1088`, Modal Chord Buildr `1600 / 1176`, `browser`
frame at 1600 wide 1600×1086). Match the viewport to the page's screenshots so the carousel
doesn't letterbox. Then run `npx tsc -b` (stricter than `tsc --noEmit -p .`; the
build runs it).

JuxtaGlobe, GB Meter, ChordBuildr, PlantyJ, Modal Chord Buildr, Eurovision Ranker, Comic Snaps and Criterion Club have one. Refreshing a demo updates the page with no
code change.

## 6. Home page clips (`<project>-hero`)

Each project also has a short `-hero` demo that plays in place of the
project's screenshot (`heroClip` in `src/data/site.ts`, rendered by
ProjectPicture.tsx) in its open band and at the top of its page. It plays, rests 2.5 s on the last
frame, and plays again.
These differ from the tours:

- No captions, one signature interaction, about 6 s forward. `boomerang: true` plays it back
  in reverse to the opening frame (≈12 s in all), so it loops without a cut and the rest frame
  is the poster. The compositor renders the backward half frame by frame, so length isn't
  limited by memory, and it skips the `loopFade` crossfade. Don't add steps that undo the action (closing, clicking back); the reverse
  half does that.
- Viewport matches the project's home screenshot (thumbs.json) so the clip shows the same view.
- Kept small: `style.width` 960 (the hero is at most 28rem, so 2× is ~900 px), mp4 CRF 28,
  poster as WebP at 960. Expect 0.03–0.6 MB per clip.
- `cursor.size` 52 (twice the tours'): the clip shows the page at a quarter of its width or less,
  so a normal cursor shrinks to a few pixels and the interaction can't be followed.
- Short cursor moves (`moveMs` 400–450) and, where the first target is far from the default
  start, a `cursor.start` near it, so the time goes to the interaction.

After replacing a hero's poster, redraw the picture shown when the page is shared (it uses the
poster): `node .claude/skills/update-demos/scripts/previews.mjs <slug> home`.
