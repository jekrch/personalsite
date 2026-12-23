import { endRouteTransition } from "./routeTransition"

type ViewTransition = { ready: Promise<void>; finished: Promise<void> }
type TransitionDocument = Document & {
  startViewTransition?: (update: () => void) => ViewTransition
}

const DURATION_MS = 560
// Slow at both ends, so it starts gently and settles rather than stopping
const EASING = "cubic-bezier(0.65, 0, 0.35, 1)"

let running: ViewTransition | null = null

/**
 * Changes the theme while the page as it was stays on screen, with the new one
 * revealed over it: in a circle growing from `origin` until it covers the
 * window, or a crossfade when nothing on the page caused the change (the device
 * switching to dark). `update` has to finish the change before it returns.
 *
 * The change is immediate without view transitions, and a short crossfade with
 * reduced motion. Resolves once it's over. The styles are in App.css.
 */
export function transitionTheme(update: () => void, origin?: Element): Promise<void> {
  const doc = document as TransitionDocument
  if (!doc.startViewTransition || doc.visibilityState === "hidden") {
    update()
    return Promise.resolve()
  }
  endRouteTransition()

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  const circle = reduced ? undefined : origin?.getBoundingClientRect()
  const html = doc.documentElement
  html.dataset.themeVt = circle ? "reveal" : "fade"
  html.style.setProperty("--theme-vt-ms", `${reduced ? 150 : DURATION_MS * 0.6}ms`)

  const t = doc.startViewTransition(update)
  running = t
  t.ready
    .then(() => {
      if (!circle) return
      const x = circle.left + circle.width / 2
      const y = circle.top + circle.height / 2
      const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
      html.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: DURATION_MS, easing: EASING, pseudoElement: "::view-transition-new(root)" },
      )
    })
    // Rejects when skipped (a quick second press); the theme still changes
    .catch(() => {})

  const done = () => {
    // A second change took over and will clean up after itself
    if (running !== t) return
    running = null
    delete html.dataset.themeVt
    html.style.removeProperty("--theme-vt-ms")
  }
  return t.finished.then(done, done)
}
