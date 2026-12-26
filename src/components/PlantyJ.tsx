import { FC } from "react"
import "../App.css"
import {
  Container,
} from "reactstrap"
import "bootstrap/dist/css/bootstrap.min.css"
import ImageCarousel, { type CarouselSlide } from "./ImageCarousel"
import PageHeader from "./PageHeader"
import MermaidDiagram from "./MermaidDiagram"
import TelegramChat from "./TelegramChat"
import { plantyjChat } from "./telegramChats"
import ProjectSources, { Integration, StackLayer, projectSourceSections } from "./ProjectSources"
import SectionNav, { SectionHeading } from "./SectionNav"
import { draft } from "./drafts"

const Security = draft("PlantyJSecurity")

const architectureChart = `flowchart TD
  user([User])
  tg[Telegram Bot]
  cf[Cloudflare Worker: webhook + queue + cron]
  queue[(Cloudflare Queue: long LLM jobs)]
  kv[(KV: threads · proposals · analysis queue)]
  gem[Gemini API]
  repo[(GitHub Repo)]
  metaAction[GitHub Action: metadata + BioCLIP]
  meta[Metadata: pHash · CIELAB · dims]
  emb[BioCLIP 2: 768-d embeddings · ToL species ID]
  enrich[GBIF · POWO · Wikipedia · iNaturalist · Wikidata · NatureServe]
  pages[GitHub Pages]

  user -->|photo / command| tg
  tg --> cf
  cf <-->|runs long| queue
  cf <-->|state| kv
  cf -->|"/ask · /identify · /analyze"| gem
  cf -->|commit| repo
  repo --> pages
  repo --> metaAction
  metaAction --> meta
  metaAction --> emb
  metaAction --> enrich

  classDef teal fill:#5b8592,stroke:#3f5e69,color:#ffffff
  classDef gray fill:#e5e7eb,stroke:#9ca3af,color:#374151
  classDef ext fill:#f3f4f6,stroke:#9ca3af,color:#4b5563
  class repo,metaAction teal
  class tg,cf,queue,kv,pages,meta,emb gray
  class gem,enrich,user ext
`

// The demo leads; `heroOf` keeps the home card's screenshot morphing into it
const imagePaths: CarouselSlide[] = [
  {
    video: "/demos/plantyj-tour.mp4",
    poster: "/demos/plantyj-tour.poster.jpg",
    label: "PlantyJ demo: the wall of garden photos filtered to insects, a Monarch opened to its garden zone, species description, lineage, conservation status, life-cycle timeline, BioCLIP match and ecological fit, its relationships and the Cardinal's in the web view, and the taxonomy tree",
    aspect: 1600 / 1088,
    heroOf: "/images/plantyj1.png",
  },
    "/images/plantyj1.png",
    "/images/plantyj2.png",
    "/images/plantyj8.png",
    "/images/plantyj3.png",
    "/images/plantyj4.png",
    "/images/plantyj9.png",
    "/images/plantyj5.png",
    "/images/plantyj6.png",
    "/images/plantyj7.png",
]

const integrations: Integration[] = [
  { name: "Telegram Bot API", url: "https://core.telegram.org/bots/api", provides: "Photos, captions, and commands in (webhook); bot replies out", calledFrom: "Bot Worker" },
  { name: "Gemini API", url: "https://ai.google.dev/gemini-api/docs", provides: "/ask answers, change proposals, /identify, ecological fit analysis grounded with Google Search", calledFrom: "Bot Worker" },
  { name: "GitHub API", url: "https://docs.github.com/en/rest", provides: "Commits photos, plant data, and relationships to the repo", calledFrom: "Bot Worker" },
  { name: "GBIF API", url: "https://techdocs.gbif.org/en/openapi/", provides: "Canonical taxonomy and vernacular names", calledFrom: "Metadata Action, browser" },
  { name: "POWO API", url: "https://powo.science.kew.org", provides: "Native range", calledFrom: "Metadata Action, browser" },
  { name: "Wikipedia API", url: "https://www.mediawiki.org/wiki/API:Main_page", provides: "Species descriptions and summaries", calledFrom: "Metadata Action, browser" },
  { name: "iNaturalist API", url: "https://api.inaturalist.org/v1/docs/", provides: "Taxon records; species autocomplete", calledFrom: "Metadata Action, browser" },
  { name: "Wikidata API", url: "https://www.wikidata.org/wiki/Wikidata:Data_access", provides: "Link to the species' Wikidata item", calledFrom: "Metadata Action" },
  { name: "NatureServe Explorer API", url: "https://explorer.natureserve.org/api-docs/", provides: "Conservation status", calledFrom: "Metadata Action" },
  { name: "Hugging Face Hub", url: "https://huggingface.co/imageomics/bioclip-2", provides: "BioCLIP 2 weights for embeddings and Tree of Life species ID", calledFrom: "Metadata Action" },
  { name: "Google Identity Services", url: "https://developers.google.com/identity/gsi/web", provides: "Sign-in for Drive-backed gardens and share-link usernames", calledFrom: "Browser, public Worker" },
  { name: "Google Drive API", url: "https://developers.google.com/drive/api", provides: "Stores user-owned gardens in their own Drive; serves published gardens through a read proxy", calledFrom: "Browser, public Worker" },
  { name: "Umami", url: "https://umami.is", provides: "Privacy-friendly page analytics", calledFrom: "Browser" },
]

const stack: StackLayer[] = [
  { layer: "Frontend", tech: "React 19, TypeScript, Vite, build-time prerender" },
  { layer: "UI & visualization", tech: "Tailwind CSS 4, d3-hierarchy (phylogenetic tree), d3-force (relationship web), d3-shape, react-joyride (guided tour), Lucide icons" },
  { layer: "Ingest & agent", tech: "Telegram bot webhook → Cloudflare Worker with a one-minute cron, @google/genai" },
  { layer: "Queue & state", tech: "Cloudflare Queues (long model calls, batch /confirm runs), Cloudflare KV (threads, pending proposals, rate limits, analysis queue, cost ledger, share-link usernames)" },
  { layer: "Data pipeline", tech: "GitHub Actions, Python 3.11, Pillow, ImageHash (pHash), scikit-image (CIELAB), NumPy" },
  { layer: "ML models", tech: "PyTorch, OpenCLIP, pybioclip; BioCLIP 2" },
  { layer: "Storage", tech: "JSON and images committed to the GitHub repo (no database); Drive gardens cached in IndexedDB" },
  { layer: "Hosting", tech: "GitHub Pages; a separate Cloudflare Worker for the public garden proxy" },
  { layer: "Tooling & tests", tech: "Bun, bun test" },
]

const PlantyJ: FC = () => {
  return (
    <div className="App mb-24">

      <PageHeader
        mainLink="https://plantyj.com"
        mainLinkText="plantyj.com"
        githubLink="https://github.com/jekrch/plantyJ"
        githubText="(github)"
        startYear={2026}
      />

      <Container style={{ fontFamily: "helvetica", fontSize: 14 }} >
        <SectionNav sections={[{ id: "overview", label: "Overview" }, { id: "architecture", label: "Architecture" }, ...(Security ? [{ id: "security", label: "Security" }] : []), ...projectSourceSections]} />

        <SectionHeading id="overview" title="Overview" />
        <p>
        PlantyJ is the project I built right after Comic Snaps for my partner Jenny. Jenny has a long standing interest in native ecology, permaculture, and urban environmental conservation, and over the last five years she's made remarkable progress on our property, building out food webs that sustain each other. She's also taught me a lot about how interconnected Minnesota's plants and wildlife are.
        </p>
        <p>
         The app is a garden journal with an agent built in. It records what's growing where and how it changes across the seasons, and you can ask it questions about the whole collection.
        </p>

        <ImageCarousel items={imagePaths} className="!min-h-[27em] !max-h-[30em]" />

        <p className="mt-4">
        This is driven from a Telegram group. Jenny takes a picture of a plant with a short caption and it's deployed on the site as a static gallery entry, with the plant, its zone, and its tags parsed out of the caption. She can ask the bot a question about the collection (which natives are still missing a tag, which zones don't have a photo yet, what caption to use for a new posting) and it answers from a live rollup of every plant, zone, and photo. The agentic part is what happens when she describes a change in plain English, or just asks a question whose answer implies one. The bot drafts a numbered list of its own commands to make that change, and nothing is written until she replies with /confirm. The bot only answers our one group and an allowlist of Telegram accounts, and since the captions and notes it reads could carry instructions of their own, the model can't write anything itself: it can only propose commands from a fixed list, which run through the same handlers as typed commands once the person who asked confirms them.
        </p>

        <SectionHeading id="architecture" title="Architecture" className="mt-10" />
        <p>
        Like Comic Snaps, one of the goals was to lean on automation so the day to day experience is just taking photos and typing questions, while keeping the running cost at zero. There's no database and no server I pay for. The repo is the database, the static site reads JSON straight out of it, and every heavier feature is bolted on as a GitHub Action or part of a Cloudflare Worker.
        </p>

        <p>
        The ingestion pipeline is similar in spirit to Comic Snaps. Photos and commands sent to the Telegram bot are picked up by a webhook and routed through a Cloudflare Worker, which commits images and metadata directly to the GitHub repo. A GitHub Action then rebuilds the static frontend, which is React, TypeScript, Vite, and Tailwind, hosted on GitHub Pages. 
        </p>

        <p>
        The main differentiator here is the agent. A question or a change request starts inside the webhook, and if Gemini hasn't answered within ten seconds the worker hands it to a Cloudflare Queue, which runs one job at a time and posts the result back to Telegram. Gemini calls can take ten to sixty seconds, too long to hold a webhook open, so without the queue the slower answers would never arrive. The ecological analysis has its own queue in KV, which a one minute cron works through a few at a time.
        </p>

        <MermaidDiagram chart={architectureChart} />

        <p>
        On the backend, another GitHub Action runs Python scripts whenever the plant data changes. It backfills per image metadata (pixel dimensions for layout placeholders), and it runs every new photo through BioCLIP 2, a vision model trained on the TreeOfLife-200M dataset. BioCLIP gives two things: a 768 dimensional embedding used for similarity sorting that clusters by species and visual form, and a Tree of Life species prediction written back into the record with a confidence score. The same job enriches each species from GBIF for canonical taxonomy and vernacular names, POWO for native range, and Wikipedia for a description, with each source tracked so re-runs only hit each API once and a third party hiccup never fails the build.
        </p>

        <p>
        I also added an ecological fit analysis. For every plant or animal paired with the zone it was photographed in, the bot can produce a short write up of how well that specimen fits that niche, grounded against Google Search so the cited sources are real, and tagged with a GOOD, BAD, or MIXED verdict. A single /analyze command queues every pairing that doesn't have one yet, the cron commits them to the repo in small batches, and the verdicts surface on the site in the organism info drawer, on the phylogenetic tree, and as a filter on the gallery.
        </p>

        <TelegramChat chat={plantyjChat} className="mb-6 w-full max-w-sm max-md:mx-auto md:float-right md:ml-14 lg:ml-20 xl:ml-24 md:mb-3 md:w-[20rem] lg:w-[21rem]" />

        <p>
        Another agentic piece I'm fond of is photo identification. When we find something we can't name, we send the photo with /identify as the caption and an optional hint about what it might be or where it is. That runs the same way as the question answering, moving to the queue if it takes too long, and the image goes to Gemini's vision model grounded against the live rollup of every known plant and zone, the property's location and USDA zone, and the current date so seasonality informs what's plausible. The bot replies with up to three ranked candidates, each with a common and scientific name, a confidence, a one line note on what to look for to confirm it, and a ready to ingest caption. If it's clearly a plant already in the journal, the caption reuses that plant's short code so the photo just attaches to it. Otherwise it drafts a fresh entry. A /pick commits the chosen option exactly like a normal photo upload.
        </p>

        <p>
        The scrollable chat here is a real example from the Telegram group: an /identify run that commits a new native Heuchera with /pick, followed by an /ask that drafts a batch of ecological relationships and waits for /confirm before writing any of them.
        </p>

        <p>
        The frontend has a few ways to move through the collection beyond the gallery: a pan and zoom phylogenetic tree built from the GBIF taxonomy, per plant and per zone spotlight views, and an info drawer that pulls together the full taxonomic lineage, native range, a Wikipedia summary, the BioCLIP prediction with a sanity check against the manually recorded species, and outbound links to GBIF, POWO, iNaturalist, and NatureServe. There's also a stats view with a biodiversity donut and an activity timeline so you can see the collection grow over time.
        </p>

        <p>
        After capturing a number of ecological relationships, I added a view that depicts them through a force directed graph, with every plant and animal as a node and typed edges running between them: host plant, pollinator, predator and prey, seed forager, fruit and nut consumer, and so on. The relationships and the relationship types themselves are managed from Telegram, so as Jenny records who eats what and which insect lays its eggs on which plant, the graph fills in with the food web she's been building in the yard. You can filter the graph down to a single relationship type, search for an organism, pan and zoom around it, and click any node to open the same detail panel the phylogenetic tree uses. The selected node is also stored in the URL, so you can link someone straight to a specific part of the web.
        </p>

        {Security && <Security />}

        <p>
        It's turned out to be really useful for us. The Telegram first flow means Jenny can log a plant from the garden on her phone without thinking about anything behind it, and it's been great to have everything in the yard documented and searchable in one place. If you have questions or ideas for new features, feel free to reach out.
        </p>

        <ProjectSources integrations={integrations} stack={stack} />
      </Container>
    </div>
  )
}

export default PlantyJ
