import { CSSProperties, FC, useLayoutEffect, useRef } from "react"
import { Link } from "react-router"
import type { Project } from "../data/site"
import { orderedProjects, shotVars, toneOf } from "../utils/projects"
import { arrivedByTransition } from "../utils/routeTransition"
import { useWarm } from "../utils/useWarm"

// How far along the row was when last seen
let leftAt: number | null = null

// The home page's strips laid flat above a project's page, to go straight from
// one project to another. Between projects the row holds still (data-vt-bar).
const ProjectSwitcher: FC<{ current: Project }> = ({ current }) => {
  const { warm, late } = useWarm()
  const row = useRef<HTMLElement>(null)

  // Where they don't all fit, the current one goes in the middle. From another
  // project the row starts where it was left and glides over.
  useLayoutEffect(() => {
    const el = row.current
    const cell = el?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!el || !cell) return
    const left = cell.offsetLeft - (el.clientWidth - cell.offsetWidth) / 2
    if (!arrivedByTransition() || leftAt === null) {
      el.scrollLeft = left
    } else {
      el.scrollLeft = leftAt
      el.scrollTo({ left, behavior: "smooth" })
    }
    const keep = () => {
      leftAt = el.scrollLeft
      const more = [
        el.scrollLeft > 1 && "start",
        el.scrollLeft + el.clientWidth < el.scrollWidth - 1 && "end",
      ].filter(Boolean).join(" ")
      if (more) el.dataset.more = more
      else delete el.dataset.more
    }
    keep()
    el.addEventListener("scroll", keep, { passive: true })
    window.addEventListener("resize", keep, { passive: true })
    return () => {
      el.removeEventListener("scroll", keep)
      window.removeEventListener("resize", keep)
    }
  }, [current])

  return (
    <nav ref={row} data-vt-bar="" className="switcher scrollbar-hide" aria-label="Projects">
      {orderedProjects.map(project => (
        <Link
          key={project.slug}
          to={`/${project.slug}`}
          aria-current={project === current ? "page" : undefined}
          className="switcher__cell"
          style={{ "--tone": toneOf(project), ...shotVars(project) } as CSSProperties}
        >
          {warm && <span aria-hidden className={`switcher__shot ${late ? "is-late" : ""}`} />}
          <span className="switcher__name">
            {project.name}
            {project === current && <span aria-hidden className="switcher__mark" />}
          </span>
        </Link>
      ))}
    </nav>
  )
}

export default ProjectSwitcher
