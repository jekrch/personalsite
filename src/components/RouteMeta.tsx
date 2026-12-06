import { useEffect } from "react"
import { useLocation } from "react-router-dom"
import { SITE_URL, pageMeta } from "../data/site"

// Each page ships its own prerendered head (see seo.ts); this keeps <title>,
// the description, and the canonical URL in step as the visitor navigates
// client-side, so tabs, bookmarks, history, and crawlers that run JS see the
// page they're on.
const RouteMeta = () => {
  const { pathname } = useLocation()

  useEffect(() => {
    const slug = pathname.replace(/^\/+|\/+$/g, "")
    const { title, description } = pageMeta(slug)
    const url = `${SITE_URL}/${slug}`
    document.title = title
    const set = (selector: string, attr: string, value: string) =>
      document.querySelector(selector)?.setAttribute(attr, value)
    set('meta[name="description"]', "content", description)
    set('link[rel="canonical"]', "href", url)
    set('meta[property="og:url"]', "content", url)
    set('meta[property="og:title"]', "content", title)
    set('meta[property="og:description"]', "content", description)
  }, [pathname])

  return null
}

export default RouteMeta
