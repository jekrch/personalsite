import { CSSProperties, FC } from "react"
import { Link, useLocation } from "react-router"
import { orderedProjects, shotVars, toneOf } from "../utils/projects"
import { useWarm } from "../utils/useWarm"

// At the end of a project's page, the way on to the next one, round to the
// first after the last. Its picture and name grow into that page's banner
// (data-vt-src and data-vt-text, see utils/routeTransition.ts).
const NextProject: FC = () => {
  const { pathname } = useLocation()
  const { warm, late } = useWarm()
  const at = orderedProjects.findIndex(p => p.slug === pathname.replace(/^\/+|\/+$/g, ""))
  if (at < 0) return null
  const next = orderedProjects[(at + 1) % orderedProjects.length]

  return (
    <Link
      to={`/${next.slug}`}
      className="next-project"
      style={{ "--tone": toneOf(next), ...shotVars(next) } as CSSProperties}
    >
      {warm && <span aria-hidden data-vt-src={next.imageUrl} className={`next-project__picture ${late ? "is-late" : ""}`} />}
      <span className="next-project__words">
        <span className="next-project__label">Next project</span>
        <span className="next-project__name" data-vt-text={next.slug}>{next.name}</span>
        <span>{next.description}</span>
      </span>
      <svg className="next-project__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 12h16m-6-6 6 6-6 6" />
      </svg>
    </Link>
  )
}

export default NextProject
