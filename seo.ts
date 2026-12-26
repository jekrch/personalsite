import { createServer, type Plugin } from "vite"
import { SITE_URL, person, projects, otherPages, elsewhere, pageMeta, type Project, orderedProjects, posterOf } from "./src/data/site"

// Writes the machine-readable copies of the site from src/data/site.ts.
//
// The app is a client-rendered SPA, so before React mounts, index.html is an
// empty <div id="root">. Search engines run the JS, but most other readers
// (LLM crawlers, link unfurlers, recruiting and ATS tools, curl) don't. This
// fills in what they read:
//   - one HTML file per page: index.html for home, <slug>.html for the rest
//     (GitHub Pages serves /plantyj from plantyj.html), each with its own
//   - <head>: title, description, canonical, Open Graph/Twitter tags, and
//     JSON-LD (home: Person, WebSite, ProfilePage, each project as a
//     WebApplication; project pages: the write-up as a TechArticle about it)
//   - inside #root: plain HTML that React replaces on mount. Home gets a
//     profile; every other page gets the page itself, prerendered from its
//     component. Hidden with CSS unless JS is off, so it never flashes for
//     normal visitors.
//   - 404.html: the app shell, so GitHub Pages hands any other path to the
//     router instead of its own error page
//   - /llms.txt: a markdown summary for LLM tools (llmstxt.org)
//   - /sitemap.xml: every page

const home = `${SITE_URL}/`
const pageUrl = (slug: string) => (slug ? `${SITE_URL}/${slug}` : home)
// every page on the site; src/routes.tsx must list the same ones (checked at build)
const slugs = ["", ...projects.map(p => p.slug), ...otherPages.map(p => p.slug)]
const ids = {
  person: `${home}#person`,
  website: `${home}#website`,
  profile: `${home}#profile`,
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

// Everything here mirrors what the site already says. It isn't a resume, so
// no skills lists, education, or work history.
function personNode() {
  return {
    "@type": "Person",
    "@id": ids.person,
    name: person.name,
    url: home,
    jobTitle: person.jobTitle,
    description: person.intro,
    address: {
      "@type": "PostalAddress",
      addressLocality: person.locality,
      addressRegion: person.regionCode,
      addressCountry: person.country,
    },
    sameAs: Object.values(person.links),
  }
}

const websiteNode = () => ({
  "@type": "WebSite",
  "@id": ids.website,
  url: home,
  name: person.name,
  inLanguage: "en",
  publisher: { "@id": ids.person },
})

const appNode = (p: Project) => ({
  "@type": "WebApplication",
  "@id": `${home}#${p.slug}`,
  name: p.name,
  url: p.url,
  description: p.summary,
  applicationCategory: "WebApplication",
  operatingSystem: "Any (web browser)",
  dateCreated: String(p.startYear),
  keywords: p.tech.join(", "),
  creator: { "@id": ids.person },
  subjectOf: { "@id": `${pageUrl(p.slug)}#article` },
  ...(p.repo && {
    isBasedOn: {
      "@type": "SoftwareSourceCode",
      codeRepository: p.repo,
      author: { "@id": ids.person },
    },
  }),
})

function jsonLd(slug: string): string {
  const project = projects.find(p => p.slug === slug)
  const page = otherPages.find(p => p.slug === slug)
  const graph: object[] = [personNode(), websiteNode()]
  if (project) {
    graph.push(appNode(project), {
      "@type": "TechArticle",
      "@id": `${pageUrl(slug)}#article`,
      url: pageUrl(slug),
      headline: project.name,
      description: project.summary,
      inLanguage: "en",
      author: { "@id": ids.person },
      about: { "@id": `${home}#${slug}` },
      isPartOf: { "@id": ids.website },
    })
  } else if (page) {
    graph.push({
      "@type": "WebPage",
      "@id": pageUrl(slug),
      url: pageUrl(slug),
      name: page.name,
      description: page.summary,
      inLanguage: "en",
      author: { "@id": ids.person },
      isPartOf: { "@id": ids.website },
    })
  } else {
    graph.push({
      "@type": "ProfilePage",
      "@id": ids.profile,
      url: home,
      name: pageMeta("").title,
      description: person.description,
      isPartOf: { "@id": ids.website },
      mainEntity: { "@id": ids.person },
      hasPart: projects.map(p => ({ "@id": `${home}#${p.slug}` })),
    }, ...projects.map(appNode))
  }
  // "</" would close the <script> early
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 2).replace(/<\//g, "<\\/")
}

// noindex is for 404.html, which GitHub Pages serves for any unknown path
function headTags(slug: string, noindex = false): string {
  const { title, description } = pageMeta(slug)
  const url = pageUrl(slug)
  const project = projects.find(p => p.slug === slug)
  const isProject = !!project
  // Made by .claude/skills/update-demos/scripts/previews.mjs
  const image = `${SITE_URL}/previews/${project?.slug ?? "home"}.jpg`
  const imageAlt = project ? `${project.name}: ${project.description}` : `${person.name}, ${person.tagline}`
  return [
    `<meta name="description" content="${esc(description)}">`,
    `<meta name="author" content="${esc(person.name)}">`,
    noindex
      ? `<meta name="robots" content="noindex">`
      : `<meta name="robots" content="index, follow, max-image-preview:large">`,
    ...(noindex ? [] : [`<link rel="canonical" href="${url}">`]),
    `<link rel="alternate" type="text/markdown" href="/llms.txt" title="${esc(person.name)} (Markdown)">`,
    `<link rel="me" href="${person.links.github}">`,
    `<link rel="me" href="${person.links.linkedin}">`,
    `<meta property="og:type" content="${slug ? (isProject ? "article" : "website") : "profile"}">`,
    `<meta property="og:site_name" content="${esc(person.name)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(imageAlt)}">`,
    `<meta property="og:locale" content="en_US">`,
    ...(slug ? [] : [
      `<meta property="profile:first_name" content="${esc(person.name.split(" ")[0])}">`,
      `<meta property="profile:last_name" content="${esc(person.name.split(" ").slice(1).join(" "))}">`,
    ]),
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${image}">`,
    `<script type="application/ld+json">\n${jsonLd(slug)}\n</script>`,
    // the static copy in #root only shows when JS is off
    `<style>#static-profile{display:none}</style>`,
    `<noscript><style>#static-profile{display:block;max-width:46rem;margin:2rem auto;padding:1.5rem 2rem;background:#fff;color:#1f2933;font:16px/1.55 Helvetica,Arial,sans-serif}#static-profile a{color:#3d6470}#static-profile h2{margin-top:2rem;font-size:1.15rem}#static-profile ul{list-style:disc;padding-left:1.5rem}</style></noscript>`,
  ].join("\n    ")
}

function staticProfile(): string {
  const link = (href: string, text: string) => `<a href="${esc(href)}">${esc(text)}</a>`
  const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "")
  const project = (p: typeof projects[number]) => `
        <article>
          <h3>${link(p.url, p.name)}</h3>
          <p>${esc(p.summary)}</p>
          <p><strong>Tech:</strong> ${esc(p.tech.join(", "))}</p>
          <p>Live: ${link(p.url, host(p.url))}${p.repo ? ` · Source: ${link(p.repo, host(p.repo))}` : ""} · Since ${p.startYear} · ${link(`/${p.slug}`, "Project write-up")}</p>
        </article>`
  return `
      <main id="static-profile">
        <header>
          <h1>${esc(person.name)}</h1>
          <p>${esc(person.intro)}</p>
          <p>${link(person.links.linkedin, "LinkedIn")} · ${link(person.links.github, "GitHub")} · ${link("/llms.txt", "This page in Markdown")}</p>
        </header>
        <section>
          <h2>Projects</h2>${projects.map(project).join("")}
        </section>
        <section>
          <h2>Also here</h2>
          <ul>${otherPages.map(p => `
            <li>${link(`/${p.slug}`, p.name)}: ${esc(p.summary)}</li>`).join("")}${elsewhere.map(e => `
            <li>${link(e.url, e.name)}</li>`).join("")}
          </ul>
        </section>
      </main>
    `
}

// Any page but home: a short header, then the page's own prerendered markup.
// Same id as the home profile so the same JS-off styles apply.
function staticPage(slug: string, body: string): string {
  const project = projects.find(p => p.slug === slug)
  const page = otherPages.find(p => p.slug === slug)
  const name = project?.name ?? page?.name ?? ""
  const summary = project?.summary ?? page?.summary ?? ""
  // Hidden unless JS is off, but its pictures would still be fetched, ahead of
  // the script. Lazy ones wait until they're shown.
  const quiet = body
    .replace(/<img (?![^>]*\bloading=)/g, `<img loading="lazy" `)
    .replace(/(<video [^>]*?) poster="[^"]*"/g, "$1")
  return `
      <main id="static-profile">
        <p><a href="/">${esc(person.name)}</a> · <a href="/llms.txt">Site in Markdown</a></p>
        ${body.includes("<h1") ? "" : `<h1>${esc(name)}</h1>`}
        <p>${esc(summary)}</p>
        ${quiet}
      </main>
    `
}

function llmsTxt(): string {
  const lines = [
    `# ${person.name}`,
    "",
    `> ${person.description}`,
    "",
    person.intro,
    "",
    `- Website: ${home}`,
    `- LinkedIn: ${person.links.linkedin}`,
    `- GitHub: ${person.links.github}`,
    "",
    "## Projects",
    "",
    ...projects.flatMap(p => [
      `### ${p.name}`,
      "",
      p.summary,
      "",
      `- Live: ${p.url}`,
      ...(p.repo ? [`- Source: ${p.repo}${p.repoLabel ? ` (${p.repoLabel})` : ""}`] : []),
      `- Started: ${p.startYear}`,
      `- Tech: ${p.tech.join(", ")}`,
      `- Write-up: ${pageUrl(p.slug)}`,
      "",
    ]),
    "## Also here",
    "",
    ...otherPages.map(p => `- [${p.name}](${pageUrl(p.slug)}): ${p.summary}`),
    ...elsewhere.map(e => `- [${e.name}](${e.url})`),
    "",
  ]
  return lines.join("\n")
}

function sitemap(): string {
  const today = new Date().toISOString().slice(0, 10)
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${slugs.map(slug => `  <url><loc>${pageUrl(slug)}</loc><lastmod>${today}</lastmod></url>`).join("\n")}
  <url><loc>${SITE_URL}/llms.txt</loc><lastmod>${today}</lastmod></url>
</urlset>
`
}

// The picture a page opens on, fetched alongside the script that will show it
// instead of after it has run
function preloadPicture(slug: string): string {
  const project = slug ? projects.find(p => p.slug === slug) : orderedProjects[0]
  return project ? `<link rel="preload" as="image" href="${posterOf(project)}">\n    ` : ""
}

// Fills index.html's placeholders for one page. `root` is the static copy
// that goes in #root.
function fillPage(template: string, slug: string, root: string, noindex = false): string {
  for (const mark of ["<!--seo:head-->", "<!--seo:profile-->", "<title>"]) {
    if (!template.includes(mark)) throw new Error(`seo: index.html is missing ${mark}`)
  }
  return template
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(pageMeta(slug).title)}</title>`)
    .replace("<!--seo:head-->", headTags(slug, noindex))
    .replace("<!--seo:profile-->", root)
}

// Renders every page but home through Vite's SSR loader. JSX is compiled for
// the production runtime: under `vite build`, react/jsx-dev-runtime resolves
// to its production build, which has no jsxDEV.
async function prerenderPages(): Promise<Map<string, string>> {
  const server = await createServer({
    configFile: false,
    esbuild: { jsx: "automatic", jsxDev: false },
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  // Layout effects can't run on the server and React says so once per
  // component; that's expected here, since the markup is only for crawlers.
  // (no @types/node or DOM lib in this tsconfig, so console comes untyped)
  const con = (globalThis as unknown as { console: { error: (...args: unknown[]) => void } }).console
  const consoleError = con.error
  con.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].includes("useLayoutEffect does nothing on the server")) return
    consoleError(...args)
  }
  try {
    const { pages } = await server.ssrLoadModule("/src/routes.tsx") as { pages: Record<string, unknown> }
    const routed = Object.keys(pages).sort().join(", ")
    if (routed !== [...slugs].sort().join(", ")) {
      throw new Error(`seo: src/routes.tsx (${routed}) and src/data/site.ts (${[...slugs].sort().join(", ")}) list different pages`)
    }
    const { renderPage } = await server.ssrLoadModule("/src/prerender.tsx") as { renderPage: (slug: string) => string }
    return new Map(slugs.filter(Boolean).map(slug => [slug, renderPage(slug)]))
  } finally {
    con.error = consoleError
    await server.close()
  }
}

export default function seo(): Plugin {
  return {
    name: "site-seo",
    // In a build the placeholders stay put until generateBundle, which needs
    // them to write each page; the dev server gets home's copy on every path.
    transformIndexHtml(html, ctx) {
      return ctx.server ? fillPage(html, "", staticProfile()) : html
    },
    // dev server: serve the generated files too
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        // no @types/node here, so IncomingMessage is missing its fields
        const url = (req as { url?: string }).url
        const body = url === "/llms.txt" ? llmsTxt() : url === "/sitemap.xml" ? sitemap() : null
        if (body === null) return next()
        res.setHeader("Content-Type", url === "/llms.txt" ? "text/markdown; charset=utf-8" : "application/xml")
        res.end(body)
      })
    },
    generateBundle: {
      // after Vite has emitted index.html with the built asset tags
      order: "post",
      async handler(_options, bundle) {
        const index = bundle["index.html"]
        if (index?.type !== "asset" || typeof index.source !== "string") {
          throw new Error("seo: no index.html in the bundle")
        }
        const template = index.source
        const preloading = (slug: string) => template.replace("<!--seo:head-->", `${preloadPicture(slug)}<!--seo:head-->`)
        index.source = fillPage(preloading(""), "", staticProfile())
        for (const [slug, body] of await prerenderPages()) {
          this.emitFile({ type: "asset", fileName: `${slug}.html`, source: fillPage(preloading(slug), slug, staticPage(slug, body)) })
        }
        this.emitFile({ type: "asset", fileName: "404.html", source: fillPage(preloading(""), "", "", true) })
        this.emitFile({ type: "asset", fileName: "llms.txt", source: llmsTxt() })
        this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap() })
      },
    },
  }
}
