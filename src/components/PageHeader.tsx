import { CSSProperties, FC } from "react"
import { useLocation } from "react-router"
import { projects } from "../data/site"
import { shotVars, toneOf } from "../utils/projects"
import { useWarm } from "../utils/useWarm"
import ProjectPicture from "./ProjectPicture"
import ProjectSwitcher from "./ProjectSwitcher"

interface PageHeaderProps {
  mainLink: string,
  mainLinkText: string,
  githubLink: string,
  // year the project started; omit to leave the years out
  startYear?: number,
  // omit for ongoing projects
  endYear?: number
}

const years = (start: number, end?: number) => {
  if (end === undefined) return `Since ${start}`
  return start === end ? `${start}` : `${start} to ${end}`
}

// The top of a project's page: the band it was opened from, at rest. Its name
// and links in one, the site in use in the next.
const PageHeader: FC<PageHeaderProps> = ({ mainLink, mainLinkText, githubLink, startYear, endYear }) => {
  const { pathname } = useLocation()
  const { warm, late } = useWarm()
  const project = projects.find(p => p.slug === pathname.replace(/^\/+|\/+$/g, ""))
  const facts = [startYear && years(startYear, endYear), project?.highlights.join(", ")].filter(Boolean)

  return (
    <>
      {project && <ProjectSwitcher current={project} />}
      <header
        className="project-hero"
        data-vt-banner=""
        style={project && { "--tone": toneOf(project), ...shotVars(project) } as CSSProperties}
      >
        <div className="project-hero__text">
          {project && warm && <span aria-hidden className={`backdrop ${late ? "is-late" : ""}`} />}
          <div className="project-hero__words" data-vt-banner-text="">
            <h1 className="project-hero__title" data-vt-text={project?.slug}>{project?.name ?? mainLinkText}</h1>
            {project && <p className="project-hero__description">{project.description}</p>}
            <p className="project-hero__facts">{facts.map(fact => `${fact}.`).join(" ")}</p>
            <div className="band__links">
              <a href={mainLink} target="_blank" rel="noopener noreferrer" className="band__visit">{mainLinkText}</a>
              {githubLink && (
                <a href={githubLink} target="_blank" rel="noopener noreferrer" className="band__more">GitHub</a>
              )}
            </div>
          </div>
        </div>
        {project && (
          <div className="project-hero__picture">
            <ProjectPicture project={project} active open />
          </div>
        )}
      </header>
    </>
  )
}

export default PageHeader
