import { FC } from "react"
import { elsewhere, person } from "../data/site"

const SiteFooter: FC = () => (
  <footer className="site-footer">
    <div className="site-footer__group">
      <a href={person.links.github} className="site-link">GitHub</a>
      <a href={person.links.linkedin} className="site-link">LinkedIn</a>
    </div>
    <div className="site-footer__group">
      {elsewhere.map(link => (
        <a key={link.url} href={link.url} className="site-link">{link.name}</a>
      ))}
    </div>
  </footer>
)

export default SiteFooter
