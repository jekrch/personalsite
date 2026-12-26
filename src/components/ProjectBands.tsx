import { CSSProperties, FC, useState } from "react"
import { Link } from "react-router"
import type { Project } from "../data/site"
import { preloadImage, responsiveImage } from "../utils/images"
import { host, shotVars, toneOf } from "../utils/projects"
import { previousPathname } from "../utils/routeTransition"
import { useMediaQuery } from "../utils/useMediaQuery"
import { useWarm } from "../utils/useWarm"
import ProjectPicture from "./ProjectPicture"

// From this width up the bands stand side by side; below it they're a stacked
// accordion. Matches the media query in site.css.
const SIDE_BY_SIDE = "(min-width: 1280px)"

// Fetch the still the project's page opens on once a visitor reaches for the
// link. update-demos names a project's clips <id>-hero and <id>-tour.
const warmTourPoster = ({ heroClip }: Project) => {
  if (heroClip) preloadImage(responsiveImage(heroClip.video.replace("-hero.mp4", "-tour.poster.jpg"), "700px"))
}

const ProjectBands: FC<{ projects: Project[] }> = ({ projects }) => {
  const wide = useMediaQuery(SIDE_BY_SIDE)
  // Side by side, exactly one band is open: the active one. Coming back from a
  // project's page, that's the project's own.
  const [active, setActive] = useState(() =>
    Math.max(0, projects.findIndex(p => `/${p.slug}` === previousPathname())))
  // Stacked, each opens and closes by itself. Closing one for another would
  // slide the tapped band up the screen as it opened.
  const [unfolded, setUnfolded] = useState(() => new Set([active]))

  // Every picture is there before its band opens
  const { warm, late } = useWarm()

  const pick = (i: number) => {
    if (window.matchMedia(SIDE_BY_SIDE).matches) {
      setActive(i)
      setUnfolded(new Set([i]))
      return
    }
    const next = new Set(unfolded)
    if (next.delete(i)) {
      setUnfolded(next)
      return
    }
    setUnfolded(next.add(i))
    setActive(i)
  }

  return (
    <section
      className="bands bands--projects"
      aria-label="Projects"
      style={{ "--closed": projects.length - 1 } as CSSProperties}
    >
      {["a", "b", "c", "d"].map(edge => (
        <span key={edge} aria-hidden className={`bands__edge bands__edge--${edge}`} />
      ))}
      <div className="bands__row">
        {projects.map((project, i) => {
          const isActive = i === active
          const isUnfolded = unfolded.has(i)
          const isOpen = wide ? isActive : isUnfolded
          return (
            <div
              key={project.slug}
              className={`band ${isActive ? "is-active" : ""} ${isUnfolded ? "is-unfolded" : ""}`}
              style={{
                "--tone": toneOf(project),
                ...shotVars(project),
                "--i": i,
                // Side by side, those after the open band sit past its width
                "--past": i > active ? 1 : 0,
              } as CSSProperties}
            >
              <div className="band__inner">
                {warm && !wide && <span aria-hidden className={`band__peek ${late ? "is-late" : ""}`} />}
                <h2 className="band__heading">
                  <button
                    type="button"
                    className="band__button"
                    aria-expanded={isOpen}
                    aria-controls={`band-${project.slug}`}
                    onClick={() => pick(i)}
                  >
                    <span className="band__name" data-vt-text={isOpen && !wide ? project.slug : undefined}>{project.name}</span>
                    <span className="band__year">{project.startYear}</span>
                      <svg className="band__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="m6 9.5 6 6 6-6" />
                      </svg>
                  </button>
                </h2>
                <div id={`band-${project.slug}`} className="band__panel">
                  <div className="band__content">
                    <Link
                      to={`/${project.slug}`}
                      className="band__picture"
                      // Side by side a closed band's picture still shows, and
                      // the pointer belongs to the button over it
                      tabIndex={isOpen ? undefined : -1}
                      aria-hidden={isOpen ? undefined : true}
                      aria-label={`How ${project.name} is built`}
                      onPointerEnter={() => warmTourPoster(project)}
                      onFocus={() => warmTourPoster(project)}
                    >
                      {(warm || isOpen) && <ProjectPicture project={project} active={isActive && isOpen} open={isOpen} />}
                    </Link>
                    <div className="band__info" data-vt-info={wide && isOpen ? "" : undefined}>
                      {warm && !wide && <span aria-hidden className={`backdrop ${late ? "is-late" : ""}`} />}
                      <div className="band__about">
                        {/* The strip's own label is what the open one is headed by
                            when stacked; side by side this takes over from it */}
                        <p className="band__title" aria-hidden data-vt-text={isOpen ? project.slug : undefined}>{project.name}</p>
                        <p className="band__description">{project.description}</p>
                        <p className="band__meta">Since {project.startYear}. {project.highlights.join(", ")}.</p>
                      </div>
                      <div className="band__links">
                        <a href={project.url} className="band__visit">{host(project.url)}</a>
                        <Link
                          to={`/${project.slug}`}
                          className="band__more"
                          onPointerEnter={() => warmTourPoster(project)}
                          onFocus={() => warmTourPoster(project)}
                        >
                          How it's built
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export default ProjectBands
