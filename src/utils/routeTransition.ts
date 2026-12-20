import { flushSync } from "react-dom"

/**
 * Route changes as one continuous move, via the View Transitions API
 * (feature-detected; elsewhere, and under reduced motion, the page swaps in
 * as before with its CSS enter animation).
 *
 * App's router hands every location change here (links, the navbar, back and
 * forward) and this decides how the new page arrives:
 *
 * - The outgoing page drifts and fades while the incoming one rises in. The
 *   two are captured on their own (`vt-page-out` / `vt-page-in`), so the
 *   chrome around them (header, background, social bar) holds still.
 * - A screenshot on screen in both pages (`data-vt-src`: the home carousel's
 *   hero and the same image in a project page's carousel) morphs from one
 *   spot to the other, and so does a matching caption (`data-vt-text`, the
 *   carousel's URL and the project header's link).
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

type ViewTransition = { finished: Promise<void>; skipTransition: () => void }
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
// The page most recently navigated away from, so the home carousel can open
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

const inViewport = (el: Element) => {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight
}

const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter(inViewport)

const name = (el: HTMLElement | null | undefined, value: string) => {
  el?.style.setProperty("view-transition-name", value)
}

const timeout = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

const decodeImage = (img: HTMLImageElement) =>
  Promise.race([img.decode().catch(() => {}), timeout(DECODE_WAIT_MS)])

// A video hero (a demo slide) shows its poster until it plays, so wait on that
const decoded = (el: HTMLElement) => {
  if (el instanceof HTMLImageElement) return decodeImage(el)
  if (el instanceof HTMLVideoElement && el.poster) {
    const poster = new Image()
    poster.src = el.poster
    return decodeImage(poster)
  }
  // A box around a picture (the home carousel's clip over its poster)
  const img = el.querySelector("img")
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

export function transitionRoute(from: RouteLocation, update: RouteUpdate, apply: () => void) {
  const to = update.location
  // Same page (?section and the like): no transition, scroll left alone
  if (from.pathname === to.pathname) {
    apply()
    return
  }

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

  const root = document.documentElement
  root.style.setProperty("--vt-dir", depth(to.pathname) < depth(from.pathname) ? "-1" : "1")
  // Read by PageTransition, so the incoming page skips its own enter animation
  root.dataset.vt = ""

  // Name the outgoing half now; it's captured before the callback runs
  const oldHeroes = visible("[data-vt-src]")
  const oldTexts = visible("[data-vt-text]")
  name(document.querySelector<HTMLElement>("[data-vt-page]"), "vt-page-out")
  // One pair each: a second element with the same name aborts the transition
  const oldHero = oldHeroes[0]
  const oldText = oldTexts[0]
  name(oldHero, "vt-hero")
  name(oldText, "vt-title")

  const t = doc.startViewTransition(async () => {
    commit()
    // The old page is unmounted by now; only the new one is named from here
    name(document.querySelector<HTMLElement>("[data-vt-page]"), "vt-page-in")
    const hero = oldHero ? pairUp([oldHero], "data-vt-src", "vt-hero") : null
    if (oldText) pairUp([oldText], "data-vt-text", "vt-title")
    // Capture the new hero painted, not as an empty box
    if (hero) await decoded(hero)
  })
  running = t

  t.finished.finally(() => {
    // A newer transition took over and will clean up after itself
    if (running !== t) return
    running = null
    delete root.dataset.vt
    root.style.removeProperty("--vt-dir")
    document
      .querySelectorAll<HTMLElement>("[data-vt-page], [data-vt-src], [data-vt-text]")
      .forEach(el => el.style.removeProperty("view-transition-name"))
  })
}
