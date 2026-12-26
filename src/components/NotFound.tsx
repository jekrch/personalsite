import { FC } from "react"
import { orderedProjects } from "../utils/projects"
import ProjectBands from "./ProjectBands"

const NotFound: FC = () => (
  <div className="home">
    <div className="not-found">
      <h1 className="page-title">There's no page here</h1>
      <p>The address may have changed. All of the projects are below.</p>
    </div>
    <ProjectBands projects={orderedProjects} />
  </div>
)

export default NotFound
