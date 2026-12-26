import { flushSync } from "react-dom"

/**
 * Route changes as one continuous move, via the View Transitions API
 * (feature-detected; elsewhere, and under reduced motion, the page swaps in
 * as before with its CSS enter animation).
 *
 * App's router hands every location change here (links, the navbar, back and
 * forward) and this decides how the new page arrives:
 *
 * - The outgoing page clears quickly, then the incoming one rises in block by
 *   block (`vt-in-1`, `vt-in-2`, ...). Both are captured apart from the root,
 *   so the chrome around them (header, background, social bar) holds still.
 * - An object on screen in both pages (`data-vt-src`: a project's picture in
 *   its band and at the top of its page) morphs from one spot to the other, and so does a matching
 *   caption (`data-vt-text`, the project's name in its band and on its page).
 * - Between projects, the row of projects (`data-vt-bar`), the banner
 *   (`data-vt-banner`) and the section tabs (`data-vt-tabs`) stay put and only
 *   their contents change. From elsewhere the row slides into place.
 * - The logo (`data-vt-logo`) dances through the change, live and in one piece.
 *
 * It also owns scrolling across routes: a new page opens at the top, and back
 * or forward returns to where that page was left.
 */

interface RouteLocation {
  pathname: string
  key: string
}

export interface RouteUpdate {
  action: "POP" | "PUSH" | "REPLACE"
  location: RouteLocation
}

type ViewTransition = { ready: Promise<void>; finished: Promise<void>; skipTransition: () => void }
type TransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void> | void) => ViewTransition
}

// Scroll positions of pages navigated away from, by history entry, so back and
// forward land where the reader was. The browser's own restoration can't do
// this for a client-rendered page: it fires before the page is back.
const scrollPositions = new Map<string, number>()
if (typeof window !== "undefined" && "scrollRestoration" in history) {
  history.scrollRestoration = "manual"
  // A reload or a return from another site should still restore natively
  window.addEventListener("pagehide", () => { history.scrollRestoration = "auto" })
  window.addEventListener("pageshow", () => { history.scrollRestoration = "manual" })
}

let lastLeft: string | null = null
// The page most recently navigated away from, so the home page can open
// on the project the reader just came back from.
export const previousPathname = () => lastLeft

// True while a page mounts as the new half of a transition: it has been
// animated in already, so its own entrance animations should start finished.
export const arrivedByTransition = () =>
  typeof document !== "undefined" && "vt" in document.documentElement.dataset

let running: ViewTransition | null = null

// Longest the transition holds the old page while the new hero image decodes
const DECODE_WAIT_MS = 350

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false

// "/" is depth 0, "/plantyj" depth 1; deeper is forward, shallower is back
const depth = (pathname: string) => pathname.split("/").filter(Boolean).length

// The router numbers its history entries, which tells back from forward
const historyIndex = (): number => window.history.state?.idx ?? 0
let lastIndex = typeof window === "undefined" ? 0 : historyIndex()

// Blocks of the incoming page that get their own staggered entrance; the rest
// comes in with the page. Matches the vt-in-* rules in App.css.
const MAX_BLOCKS = 5
const BLOCKS = [
  "[data-vt-page] > .container > *",
  "[data-vt-page] > .App > .project-hero",
  "[data-vt-page] > .App > .container > *",
  "[data-vt-page] > .home > *",
].join(", ")

const inViewport = (el: Element) => {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight
}

const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter(inViewport)

const name = (el: HTMLElement | null | undefined, value: string) => {
  el?.style.setProperty("view-transition-name", value)
}

// Two elements sharing a name abort the transition, so nothing stale may stay
const clearNames = () => {
  document
    .querySelectorAll<HTMLElement>('[style*="view-transition-name"]')
    .forEach(el => el.style.removeProperty("view-transition-name"))
}

// Whether an element belongs to the page being opened: one inside a link only
// does if that link leads there (the home page has several candidates)
const leadsTo = (pathname: string) => (el: HTMLElement) => {
  const link = el.closest("a")
  return !link || link.pathname === pathname
}

const timeout = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

const decodeImage = (img: HTMLImageElement) =>
  Promise.race([img.decode().catch(() => {}), timeout(DECODE_WAIT_MS)])

// A hero is either a picture or a box around one (a clip under its still)
const decoded = (el: HTMLElement) => {
  const img = el instanceof HTMLImageElement ? el : el.querySelector("img")
  return img ? decodeImage(img) : Promise.resolve()
}

// Pairs each element in `before` with one in the new page carrying the same
// attribute value, and names both halves of the pair.
const pairUp = (before: HTMLElement[], attr: string, vtName: string) => {
  const values = new Set(before.map(el => el.getAttribute(attr)))
  const match = visible(`[${attr}]`).find(el => values.has(el.getAttribute(attr)))
  if (!match) return null
  name(match, vtName)
  return match
}

// Cuts a route change short, for a theme change about to start its own
// transition. Its names have to go now: anything still named would be captured
// apart from the page and left out of the theme's reveal.
export const endRouteTransition = () => {
  if (!running) return
  running.skipTransition()
  running = null
  delete document.documentElement.dataset.vt
  document.documentElement.style.removeProperty("--vt-dir")
  clearNames()
}

export function transitionRoute(from: RouteLocation, update: RouteUpdate, apply: () => void) {
  const to = update.location
  // Same page (?section and the like): no transition, scroll left alone
  if (from.pathname === to.pathname) {
    apply()
    return
  }

  const index = historyIndex()
  const back = (update.action === "POP" && index < lastIndex) || depth(to.pathname) < depth(from.pathname)
  lastIndex = index

  scrollPositions.set(from.key, window.scrollY)
  lastLeft = from.pathname
  const scrollTop = update.action === "POP" ? scrollPositions.get(to.key) ?? 0 : 0

  const commit = () => {
    flushSync(apply)
    window.scrollTo({ top: scrollTop, behavior: "instant" })
  }

  const doc = document as TransitionDocument
  if (!doc.startViewTransition || prefersReducedMotion()) {
    commit()
    return
  }

  running?.skipTransition()
  // End a smooth scroll still under way, or it carries on into the new page
  window.scrollTo({ top: window.scrollY, behavior: "instant" })

  const root = document.documentElement
  root.style.setProperty("--vt-dir", back ? "-1" : "1")
  // Read by PageTransition, so the incoming page skips its own enter animation.
  // "across" goes from one project to another, which is a calmer change.
  root.dataset.vt = depth(from.pathname) && depth(to.pathname) ? "across" : ""

  // Name the outgoing half now; it's captured before the callback runs
  clearNames()
  const oldBar = visible("[data-vt-bar]")[0]
  const oldTabs = visible("[data-vt-tabs]")[0]
  name(visible("[data-vt-logo]")[0], "vt-logo")
  name(oldBar, "vt-bar")
  name(oldBar?.querySelector<HTMLElement>("[data-vt-bar-content]"), "vt-bar-content")
  name(oldTabs, "vt-tabs")
  name(oldTabs?.querySelector<HTMLElement>("[data-vt-tabs-content]"), "vt-tabs-content")
  name(document.querySelector<HTMLElement>("[data-vt-page]"), "vt-page-out")
  // Between projects the banner holds its place and its contents dissolve
  const oldBanner = to.pathname !== "/" ? visible("[data-vt-banner]")[0] : undefined
  name(oldBanner, "vt-banner")
  name(oldBanner?.querySelector<HTMLElement>("[data-vt-banner-text]"), "vt-banner-text")
  // One pair each: a second element with the same name aborts the transition
  const oldHero = oldBanner ? undefined : visible("[data-vt-src]").find(leadsTo(to.pathname))
  const oldText = oldBanner ? undefined : visible("[data-vt-text]").find(leadsTo(to.pathname))
  name(oldHero, "vt-hero")
  name(oldText, "vt-title")
  // The open band's details lie on its picture, so they go over it here too
  name(visible("[data-vt-info]")[0], "vt-info")

  const t = doc.startViewTransition(async () => {
    commit()
    // Superseded before it was captured: the newer transition does the naming
    if (running !== t) return
    // The old page is unmounted by now; only the new one is named from here
    clearNames()
    name(visible("[data-vt-logo]")[0], "vt-logo")
    name(visible("[data-vt-bar]")[0], "vt-bar")
    // Contents come apart from their bar only when there's one to swap with
    if (oldBar) name(visible("[data-vt-bar-content]")[0], "vt-bar-content")
    const tabs = oldTabs && visible("[data-vt-tabs]")[0]
    if (tabs) {
      name(tabs, "vt-tabs")
      name(visible("[data-vt-tabs-content]")[0], "vt-tabs-content")
    }
    name(document.querySelector<HTMLElement>("[data-vt-page]"), "vt-page-in")
    const banner = visible("[data-vt-banner]")[0]
    name(banner, "vt-banner")
    name(banner?.querySelector<HTMLElement>("[data-vt-banner-text]"), "vt-banner-text")
    const hero = oldHero ? pairUp([oldHero], "data-vt-src", "vt-hero") : null
    if (oldText) pairUp([oldText], "data-vt-text", "vt-title")
    name(visible("[data-vt-info]")[0], "vt-info")
    visible(BLOCKS)
      .filter(el => el !== hero && el !== tabs && el !== banner)
      .slice(0, MAX_BLOCKS)
      .forEach((el, i) => name(el, `vt-in-${i + 1}`))
    // Capture the new hero painted, not as an empty box
    if (hero) await decoded(hero)
  })
  running = t
  // Rejects when skipped (a quick second click, a hidden tab); not an error
  t.ready.catch(() => {})

  t.finished.finally(() => {
    // A newer transition took over and will clean up after itself
    if (running !== t) return
    running = null
    delete root.dataset.vt
    root.style.removeProperty("--vt-dir")
    clearNames()
  })
}
