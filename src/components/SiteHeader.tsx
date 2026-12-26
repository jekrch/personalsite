import { FC, useLayoutEffect, useRef } from "react"
import { Link, useLocation } from "react-router"
import ThemeToggle from "./ThemeToggle"
import { person } from "../data/site"

const LINKS = [
  { to: "/music", text: "music" },
  { to: "/logiclectures", text: "lectures" },
]

// The logo's dance on the way to each page (keyframes in App.css). It bounces
// for home, and says hello with a tada on arrival.
const DANCES: Record<string, string> = {
  "/logiclectures": "side-to-side",
  "/music": "bouncy-dance",
  "/eurovision-ranker": "shiver",
  "/chordbuildr": "rotate-with-quiver",
  "/modal-chordbuildr": "bouncy-dance",
  "/criterion-club": "shiver",
  "/juxtaglobe": "side-to-side",
  "/gb-meter": "shiver",
  "/comic-snaps": "bouncy-dance",
  "/plantyj": "rotate-with-quiver",
}

const SiteHeader: FC = () => {
  const { pathname } = useLocation()
  // GitHub Pages can add a trailing slash
  const path = pathname.replace(/\/+$/, "") || "/"
  const home = path === "/"

  const mark = useRef<HTMLSpanElement>(null)
  const dance = (name: string) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const el = mark.current
    if (!el) return
    // Cleared and measured first, so the same dance can start over
    el.style.animation = "none"
    void el.offsetWidth
    el.style.animation = `${name} 1s`
  }

  const seen = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (seen.current === path) return
    dance(seen.current === null ? "tada" : DANCES[path] ?? "bouncy-zoom")
    seen.current = path
  }, [path])

  // From another page the route change opens home at the top; already home,
  // the logo scrolls back up.
  const handleLogo = () => {
    if (!home) return
    dance("bouncy-zoom")
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const links = home ? LINKS : [{ to: "/", text: "projects" }, ...LINKS]

  return (
    <header className={`site-header ${home ? "site-header--home" : ""}`}>
      <Link to="/" onClick={handleLogo} className="site-header__logo" aria-label={`${person.name}, home`}>
        {/* The drawing as a mask, so its lines take the theme's colour */}
        <span ref={mark} data-vt-logo="" className="site-header__mark" onAnimationEnd={e => { e.currentTarget.style.animation = "" }} />
      </Link>

      {home && <h1 className="site-header__tagline">{person.tagline}</h1>}

      <nav className="site-header__nav" aria-label="Main">
        {links.map(link => (
          <Link
            key={link.to}
            to={link.to}
            aria-current={path === link.to ? "page" : undefined}
            className="site-link"
          >
            {link.text}
          </Link>
        ))}
        <ThemeToggle />
      </nav>
    </header>
  )
}

export default SiteHeader
