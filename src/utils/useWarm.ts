import { useEffect, useState } from "react"
import { savesData } from "./projects"
import { arrivedByTransition } from "./routeTransition"

// Long enough for the page's own entrance to finish
const WARM_DELAY_MS = 600

// Whether to load the pictures a page can do without: shortly after it opens,
// so they don't hold up the first paint, and never for a visitor saving data.
// Coming from another page here, there's no first paint to hold up. `late` is
// for pictures that turn up after the page and should fade in.
export const useWarm = () => {
  const [late] = useState(() => !arrivedByTransition())
  const [warm, setWarm] = useState(!late && !savesData())
  useEffect(() => {
    if (savesData()) return
    const timer = window.setTimeout(() => setWarm(true), WARM_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [])
  return { warm, late }
}
