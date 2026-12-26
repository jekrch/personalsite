import { FC } from "react"
import "../App.css"
import {
  Container,
} from "reactstrap"
import "bootstrap/dist/css/bootstrap.min.css"
import ImageCarousel, { type CarouselSlide } from "./ImageCarousel"
import PageHeader from "./PageHeader"
import MermaidDiagram from "./MermaidDiagram"
import ProjectSources, { Integration, StackLayer, projectSourceSections } from "./ProjectSources"
import SectionNav, { SectionHeading } from "./SectionNav"

// Laid out to stay narrow, so the text is still readable at the page's column width.
// Edges into the droplet stop at its border to keep them off its title.
const architectureChart = `%%{init: {"flowchart": {"nodeSpacing": 28, "rankSpacing": 44, "wrappingWidth": 170}}}%%
flowchart TD
  subgraph data[Contest data]
    direction LR
    wiki[Wikipedia] --> scraper[eurovision-scraper] --> scripts[Python + Go scripts] --> ranker[(ranker repo)]
  end

  pages[GitHub Pages: React app + CSVs]
  yt[YouTube videos]
  user([Browser])
  tf[Terraform]
  apiRepo[(private API repo)]
  ghcr[GHCR image]

  subgraph droplet[DigitalOcean droplet]
    caddy[Caddy: TLS + proxy]
    api[Go API]
    pg[(Postgres 16)]
  end

  subgraph workstation[Operator workstation · on demand]
    direction LR
    evctl[evctl: CLI + admin console]
    ops[Prometheus · Tempo · Loki · Grafana]
    evctl ~~~ ops
  end

  services[Brevo email<br/>Google sign-in]

  data -->|deploy| pages
  pages --> user
  yt --> user
  user -->|accounts| droplet
  tf -->|provisions| droplet
  caddy --> api
  api --> pg
  apiRepo -->|Actions build| ghcr
  ghcr -->|release| api
  api <-->|SSH tunnel| workstation
  api --> services

  classDef teal fill:#5b8592,stroke:#3f5e69,color:#ffffff
  classDef gray fill:#e5e7eb,stroke:#9ca3af,color:#374151
  classDef ext fill:#fefefe,stroke:#9ca3af,color:#4b5563
  classDef group fill:#f1f6f7,stroke:#5b8592,stroke-dasharray:4 3,color:#3f5e69
  class scraper,ranker,apiRepo,api,evctl teal
  class scripts,pages,ghcr,tf,caddy,pg,ops gray
  class wiki,yt,services,user ext
  class data,droplet,workstation group
`

// The demo leads; `heroOf` keeps the home card's screenshot morphing into it
const imagePaths: CarouselSlide[] = [
  {
    video: "/demos/eurovision-tour.mp4",
    poster: "/demos/eurovision-tour.poster.jpg",
    label: "Eurovision Ranker demo: the 2026 Final ranked by vocals, song and staging, dragging entries to reorder the vocals and staging rankings, the total recomputing from the categories, a song's vote breakdown, the sorter asking for a choice between two songs, and the ranking's heat map of Europe",
    aspect: 1600 / 1184,
    heroOf: "/images/eurovision-ranker3.png",
  },
  "/images/eurovision-ranker1.png",
  "/images/eurovision-ranker2.png",
  "/images/eurovision-ranker3.png",
  "/images/eurovision-ranker4.png",
  "/images/eurovision-ranker5.png",
  "/images/eurovision-ranker6.png",
  "/images/eurovision-ranker7.png",
  "/images/eurovision-ranker8.png"
]

const integrations: Integration[] = [
  { name: "Wikipedia", url: "https://en.wikipedia.org/wiki/Eurovision_Song_Contest", provides: "Contestants, songs, results, and voting history back to 1956", calledFrom: "eurovision-scraper" },
  { name: "YouTube", url: "https://www.youtube.com", provides: "Performance videos, thumbnails, and generated playlists", calledFrom: "Browser" },
  { name: "Flagcdn", url: "https://flagcdn.com", provides: "Country flags for ranking images (Flags API as fallback)", calledFrom: "Browser" },
  { name: "Google Identity Services", url: "https://developers.google.com/identity/gsi/web", provides: "Optional sign-in with a Google account", calledFrom: "Browser, Eurovision API" },
  { name: "Brevo", url: "https://www.brevo.com", provides: "Transactional email for account verification and password resets", calledFrom: "Eurovision API" },
  { name: "Umami", url: "https://umami.is", provides: "Privacy-friendly page analytics", calledFrom: "Browser" },
]

const stack: StackLayer[] = [
  { layer: "Frontend", tech: "React 19, TypeScript, Vite" },
  { layer: "UI & state", tech: "Tailwind CSS 4, Redux Toolkit, Headless UI, @hello-pangea/dnd (drag-and-drop), React Joyride (tour), React Simple Maps (heat map), Font Awesome" },
  { layer: "Ranking state", tech: "Encoded in the URL so rankings are shareable without an account; pako for compressed sorter state" },
  { layer: "Contest data", tech: "CSV files parsed in the browser with PapaParse; Python and Go scripts to maintain them; a Go scraper (eurovision-scraper) that collects contest data from Wikipedia and checks every scoreboard against the published totals" },
  { layer: "Accounts API", tech: "Go standard library (net/http routing, slog), pgx, golang-migrate, JWT auth, Google sign-in via go-oidc; PostgreSQL 16 (accounts, saved rankings, and groups)" },
  { layer: "Operations", tech: "OpenTelemetry, Prometheus, Alertmanager, Tempo, Loki, Grafana; evctl, a Go admin CLI with a browser console (Go templates, htmx); k6 load tests; a Helm chart for a local kind cluster" },
  { layer: "Hosting", tech: "GitHub Pages (custom domain), installable through a web manifest; API in Docker on a DigitalOcean droplet (provisioned with Terraform) behind Caddy, image built to GHCR by GitHub Actions" },
  { layer: "Tooling & tests", tech: "Bun, Vitest, Testing Library, Oxlint, Prettier; Go integration tests against Postgres, staticcheck, govulncheck" },
]

const EurovisionRanker: FC = () => {
  return (
    <div className="App mb-24">

      <PageHeader
        mainLink="https://www.eurovision-ranker.com"
        mainLinkText="eurovision-ranker.com"
        githubLink="https://github.com/jekrch/eurovision-ranker"
        githubText="(github)"
        startYear={2022}
      />

      <Container style={{ fontFamily: "helvetica", fontSize: 14 }}>
        <SectionNav sections={[{ id: "overview", label: "Overview" }, { id: "architecture", label: "Architecture" }, { id: "operations", label: "Operations" }, ...projectSourceSections]} />

        <SectionHeading id="overview" title="Overview" />
        <p>
          Eurovision Ranker is a web app that makes it easy to rank your favorite Eurovision contestants for each contest year going back to 1956. The ranking is stored in the URL so you can save it for later reference or share it with friends. There's a "tour" on the site that demos other features: e.g. you can generate YouTube playlists, explore the official voting results from previous years, view a heat map of your ranking, and other functions that I've added per requests from the Eurovision fan community.
        </p>
        <p>
          When I first started working on this back in 2022 (roughly the time that I became a believer in this weird event) there were no modern, easily accessible tools for facilitating viewer rankings. My partner, Jenny, and I would write out the contestants on pieces of paper so we could rearrange them while we debated. 
        </p> 
        <p className="mb-10">
          The lack of tooling back then was a bit surprising. After all, the 2023 Eurovision Song Contest reached 162 million viewers, eclipsing the Super Bowl of that same year by over 45 million! Viewers play a critical role in determining the winner over 3 separate events where they cast votes deciding the fates of around 40 contestants. So unsurprisingly, much of the social media surrounding the event is focused on ranking artists in various categories. In short, the contest seemed to be crying out for a solution here, and this app has been my ever-evolving reply. 
        </p>

        <ImageCarousel items={imagePaths} className="min-h-[20em] lg:min-h-[35em] md:min-h-[35em] sm:min-h-[25em] max-sm:min-h-[25em]" />
        <SectionHeading id="architecture" title="Architecture" className="mt-10" />
        <p>
          The ranker is a static React app on GitHub Pages. Its contest data comes from my <a href="https://github.com/jekrch/eurovision-scraper" target="_blank" rel="noopener noreferrer">eurovision-scraper</a>, a Go tool that reads each contest's Wikipedia article and checks every scoreboard against the published totals, and Python and Go scripts turn that output into the CSV files the app ships with. Rankings live in the URL, so the API is only needed for optional accounts with saved rankings and groups. It's written in Go and lives in a private repo.
        </p>
        <p>
          Anyone can sign up with an email address or a Google account. A Google sign-in is linked to an existing account only when Google runs that mailbox, since an address on another domain may have changed hands since Google verified it. Sign-up and password reset give the same reply whether or not an address has an account, and the emails they send are limited per mailbox and per client. There's also a cap on the total number of accounts, which I can raise without a deploy, in case a lot of people arrive at once.
        </p>
        <p>
          To keep hosting cheap, the API, Postgres 16, and Caddy (for TLS) run on one small DigitalOcean droplet, alongside the Umami instance that handles analytics for my sites. Terraform in a private repo provisions it with a firewall, a reserved IP, and a block volume for the database, and cloud-init sets up Docker Compose on first boot.
        </p>
        <MermaidDiagram chart={architectureChart} />
        <p>
          On each push to main, GitHub Actions runs the Go tests, including integration tests against a real Postgres, and publishes an image to GHCR tagged with the commit SHA. A release pulls that image on the droplet and restarts only the API container. Migrations are embedded in the binary and run on startup. To roll back, I re-tag an earlier image; schema fixes go forward as new migrations.
        </p>
        <p>
          The droplet is a single point of failure, but only for accounts. If it goes down, people can still rank and share full ranking URLs; they lose sign-in, saved rankings, groups, and short share links. The database lives on a block volume that Terraform won't destroy, so recovering from a lost droplet means re-running Terraform, which reattaches the volume and the reserved IP.
        </p>

        <SectionHeading id="operations" title="Operations" className="mt-10" />
        <p>
          The droplet is too small to run a monitoring stack next to the API, so that part runs on my workstation. The API records OpenTelemetry traces, metrics, and logs and holds the recent traces and logs in fixed-size memory buffers. When I want to look, I open an SSH tunnel and a local stack pulls everything into Prometheus, Tempo, Loki, and Grafana. It has dashboards and alerts for availability, latency, and email delivery targets, though the alerts only run while the workstation is connected.
        </p>
        <p>
          I manage accounts, groups, rankings, and the sign-up cap with evctl, a command line tool that can also serve an admin console in the browser. Both run on the workstation and go through a separate admin API that isn't exposed to the internet. Every change made there is written to an append-only audit log in the same database transaction as the change itself.
        </p>
        <p>
          k6 load tests run against a throwaway copy of the API and database, each limited to one CPU. On that setup the telemetry adds about 0.1 ms to a typical request and 12 MB of memory.
        </p>

        <ProjectSources integrations={integrations} stack={stack} />
      </Container>
    </div>
  )
}


export default EurovisionRanker