import { FC } from "react"
import { NavSection, SectionHeading } from "./SectionNav"

export interface Integration {
  name: string
  url: string
  // what the project gets from it
  provides: string
  // which part of the pipeline makes the call
  calledFrom: string
}

export interface StackLayer {
  layer: string
  tech: string
}

// the sections this component renders, for each page's SectionNav
export const projectSourceSections: NavSection[] = [
  { id: "integration-sources", label: "Integration sources" },
  { id: "tech-stack", label: "Tech stack" },
]

interface ProjectSourcesProps {
  integrations: Integration[]
  stack: StackLayer[]
}

// shared with other tables on project pages (e.g. SqlQuery results)
export const tableClass = "w-full border-collapse text-left text-[14px] leading-normal"
export const thClass = "border-b border-gray-300 py-2 pr-6 text-[13px] font-normal text-gray-500 whitespace-nowrap"
export const tdClass = "border-b border-gray-200 py-2.5 pr-6 align-top"

const ProjectSources: FC<ProjectSourcesProps> = ({ integrations, stack }) => {
  return (
    <section className="mt-10 clear-both">
      <SectionHeading id="integration-sources" title="Integration sources" />
      <div>
        <table className={`${tableClass} sources-table`}>
          <thead>
            <tr>
              <th className={thClass}>Source</th>
              <th className={thClass}>Provides</th>
              <th className={thClass}>Called from</th>
            </tr>
          </thead>
          <tbody>
            {integrations.map(i => (
              <tr key={i.name}>
                <td className={`${tdClass} whitespace-nowrap font-medium`}>
                  <a href={i.url} target="_blank" rel="noopener noreferrer">{i.name}</a>
                </td>
                <td className={tdClass}>{i.provides}</td>
                <td className={`${tdClass} text-gray-500`}>{i.calledFrom}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <SectionHeading id="tech-stack" title="Tech stack" className="mt-12" />
      <table className={`${tableClass} sources-table`}>
        <tbody>
          {stack.map(s => (
            <tr key={s.layer}>
              <th scope="row" className={`${tdClass} w-[9rem] font-normal text-gray-500`}>{s.layer}</th>
              <td className={tdClass}>{s.tech}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export default ProjectSources
