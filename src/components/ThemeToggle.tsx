import { FC } from "react"
import { setTheme, useTheme } from "../utils/theme"

// A square like the menu button's, half filled along the site's diagonal. The
// filled half turns over when the theme does.
const ThemeToggle: FC = () => {
  const dark = useTheme() === "dark"
  return (
    <button
      type="button"
      onClick={e => setTheme(dark ? "light" : "dark", e.currentTarget)}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className="theme-toggle my-auto ml-auto flex h-10 w-10 items-center justify-center border-0 bg-transparent p-0 text-white/80 transition-colors duration-200 hover:text-white"
    >
      <svg viewBox="0 0 20 20" className={`h-5 w-5 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${dark ? "rotate-180" : ""}`} aria-hidden>
        <rect x="1" y="1" width="18" height="18" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.25" />
        <path d="M19 1v18H1z" fill="currentColor" />
      </svg>
    </button>
  )
}

export default ThemeToggle
