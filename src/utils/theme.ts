import { useSyncExternalStore } from "react"
import { flushSync } from "react-dom"
import { resampleSafariChrome } from "./safariChrome"
import { transitionTheme } from "./themeTransition"

export type Theme = "light" | "dark"

const KEY = "jk:theme"
const CHROME: Record<Theme, string> = { light: "#5b8592", dark: "#2d454e" }

const system = (): Theme =>
  window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"

// The script in index.html has already set this by the time React runs
const current = () => (document.documentElement.dataset.theme as Theme) ?? "light"

const saved = () => {
  try { return localStorage.getItem(KEY) } catch { return null }
}

const listeners = new Set<() => void>()

const apply = (theme: Theme, origin?: Element) => {
  if (theme === current()) return
  transitionTheme(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", CHROME[theme])
    // Rendered before the new page is captured
    flushSync(() => listeners.forEach(fn => fn()))
  }, origin).then(resampleSafariChrome)
}

// Only a choice that differs from the system is kept, so switching back
// returns the visitor to following their device. The new theme spreads out from
// `origin`, the control that asked for it.
export const setTheme = (theme: Theme, origin?: Element) => {
  try {
    if (theme === system()) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, theme)
  } catch { /* private mode: the choice lasts for this visit */ }
  apply(theme, origin)
}

const subscribe = (fn: () => void) => {
  const media = window.matchMedia("(prefers-color-scheme: dark)")
  const follow = () => { if (!saved()) apply(system()) }
  listeners.add(fn)
  media.addEventListener("change", follow)
  return () => {
    listeners.delete(fn)
    media.removeEventListener("change", follow)
  }
}

export const useTheme = () => useSyncExternalStore(subscribe, current, () => "light" as Theme)
