import { renderToString } from "react-dom/server"
import { StaticRouter } from "react-router-dom/server"
import { pages } from "./routes"

// Build-time only (loaded by seo.ts through Vite's SSR loader): the markup of
// one page, for crawlers that don't run JS. Effects don't run here, so
// anything that touches the DOM has to stay inside useEffect or a handler.
export function renderPage(slug: string): string {
  const Page = pages[slug]
  if (!Page) throw new Error(`no page for "${slug}"`)
  return renderToString(
    <StaticRouter location={`/${slug}`}>
      <Page />
    </StaticRouter>
  )
}
