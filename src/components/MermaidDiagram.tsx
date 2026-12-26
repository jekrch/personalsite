import { FC, useCallback, useEffect, useMemo, useRef, useState } from "react"
import MermaidViewer, { DOT_GRID, CheckIcon, CopyIcon, ExpandIcon, ExternalIcon } from "./MermaidViewer"
import { trackRender } from "../utils/diagramRenders"

// Shared with Mermaid Live so a diagram opens there looking like it does here
const THEME_CONFIG = {
  theme: "base",
  fontFamily: "'Archivo Variable', helvetica, arial, sans-serif",
  flowchart: { htmlLabels: false },
  themeVariables: {
    background: "transparent",
    primaryColor: "#5b8592",
    primaryTextColor: "#ffffff",
    primaryBorderColor: "#3f5e69",
    lineColor: "#6b7280",
    secondaryColor: "#e5e7eb",
    tertiaryColor: "#f3f4f6",
    textColor: "#1f2937",
    edgeLabelBackground: "transparent",
  },
} as const

// Once the page is in and has finished arriving. Starting mermaid up holds the
// browser for long enough to freeze anything still fading in. A link to a
// section doesn't wait: it can't settle until the diagrams above it are drawn.
const SETTLE_MS = 900
const pageSettled = async () => {
  if (window.location.search) return
  if (document.readyState !== "complete") {
    await new Promise(resolve => window.addEventListener("load", resolve, { once: true }))
  }
  await new Promise(resolve => window.setTimeout(resolve, SETTLE_MS))
  if ("requestIdleCallback" in window) {
    await new Promise(resolve => window.requestIdleCallback(resolve, { timeout: 1500 }))
  }
}

type Mermaid = typeof import("mermaid").default

// Mermaid is most of a megabyte, so it loads with the first diagram rather
// than with the site, and once the page's own pictures are in. A failed load is forgotten so a retry can try again.
let mermaidLoad: Promise<Mermaid> | undefined
const loadMermaid = () =>
  (mermaidLoad ??= pageSettled()
    .then(() => import("mermaid"))
    .then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "loose",
        // Otherwise a failed render leaves mermaid's "Syntax error" bomb
        // stranded at the bottom of <body>; we show our own fallback
        suppressErrorRendering: true,
        ...THEME_CONFIG,
      })
      return mermaid
    })
    .catch(err => {
      mermaidLoad = undefined
      throw err
    }))

// Mermaid writes its colours into the SVG, as hex in some places and rgb() in
// others. Swapping them for variables lets one render follow the theme, with no
// second pass when it changes.
const THEMED: Record<string, string> = {
  "#5b8592": "--dg-teal",
  "#3f5e69": "--dg-teal-line",
  "#e5e7eb": "--dg-gray",
  "#374151": "--dg-gray-text",
  "#f3f4f6": "--dg-ext",
  "#fefefe": "--dg-ext",
  "#4b5563": "--dg-ext-text",
  "#f1f6f7": "--dg-group",
  "#9ca3af": "--dg-line",
  "#6b7280": "--dg-edge",
  "#1f2937": "--dg-label",
}
const themeSvg = (svg: string) =>
  svg.replace(/#[0-9a-f]{6}\b|rgb\((\d+), ?(\d+), ?(\d+)\)/gi, (color, ...rgb) => {
    const hex = color.startsWith("#")
      ? color.toLowerCase()
      : "#" + rgb.slice(0, 3).map(n => Number(n).toString(16).padStart(2, "0")).join("")
    const token = THEMED[hex]
    return token ? `var(${token})` : color
  })

// Edge labels read better on a chip than straight over the lines
const styleSvg = (svg: string) =>
  themeSvg(svg).replace(
    "</svg>",
    `<style>
      .edgeLabel text, .edgeLabels text, g.edgeLabel text { fill: var(--dg-label) !important; font-weight: 500 !important; }
      .edgeLabel rect, .edgeLabel .labelBkg, .edgeLabels rect { fill: var(--dg-chip) !important; stroke: none !important; }
    </style></svg>`,
  )

const LIVE_CONFIG = JSON.stringify(THEME_CONFIG, null, 2)

// UTF-8 safe, URL-safe base64 (labels use characters like "·")
const toBase64Url = (text: string) => {
  let binary = ""
  new TextEncoder().encode(text).forEach(b => (binary += String.fromCharCode(b)))
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

// Mermaid Live reads its editor state from the hash; "base64:" is the
// uncompressed form, so the link can be built synchronously
const liveEditorUrl = (code: string) =>
  "https://mermaid.live/edit#base64:" +
  toBase64Url(JSON.stringify({ code, mermaid: LIVE_CONFIG, autoSync: true, updateDiagram: true }))

// Falls back to execCommand where the Clipboard API is unavailable
// (e.g. the dev server opened over plain http on a phone)
const writeClipboard = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement("textarea")
    area.value = text
    area.setAttribute("readonly", "")
    area.style.position = "fixed"
    area.style.opacity = "0"
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand("copy")
    area.remove()
    return ok
  }
}

const useCopy = (text: string) => {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>()

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = useCallback(async () => {
    if (!(await writeClipboard(text))) return
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 1600)
  }, [text])

  return [copied, copy] as const
}

const FOOT_BTN =
  "flex h-[2.25rem] flex-none items-center gap-[0.375rem] rounded-[2px] border-0 px-[0.5rem] text-[12px] font-medium !text-gray-500 no-underline transition-colors duration-150 hover:bg-[rgba(91,133,146,0.1)] hover:!text-jk-accent hover:no-underline focus-visible:bg-[rgba(91,133,146,0.1)] focus-visible:!text-jk-accent focus-visible:outline-none disabled:opacity-50"

const FOOT_LABEL = "hidden xs:inline"

const RETRY_BTN =
  "flex h-[2.25rem] items-center rounded-[2px] border-[1px] border-solid border-[rgba(91,133,146,0.35)] bg-raised px-[0.75rem] text-[12px] font-medium text-gray-600 transition-colors duration-150 hover:bg-[rgba(91,133,146,0.1)] hover:text-jk-accent focus-visible:bg-[rgba(91,133,146,0.1)] focus-visible:text-jk-accent focus-visible:outline-none"

interface MermaidDiagramProps {
  chart: string
  // Names the diagram in its caption and in the zoom viewer
  title?: string
  className?: string
}

const MermaidDiagram: FC<MermaidDiagramProps> = ({ chart, title = "Architecture", className = "" }) => {
  const [svg, setSvg] = useState<string>("")
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [isOpen, setIsOpen] = useState(false)
  const idRef = useRef(`mermaid-${Math.random().toString(36).slice(2, 11)}`)
  const source = chart.trim()
  const [copied, copy] = useCopy(source)
  const liveUrl = useMemo(() => liveEditorUrl(source), [source])

  useEffect(() => {
    let cancelled = false
    setFailed(false)
    const job = loadMermaid()
      .then(mermaid => mermaid.render(idRef.current, chart))
      .then(({ svg }) => {
        if (!cancelled) setSvg(styleSvg(svg))
      })
      .catch(err => {
        console.error("Mermaid render error:", err)
        if (!cancelled) setFailed(true)
      })
    trackRender(job)
    return () => {
      cancelled = true
    }
  }, [chart, attempt])

  const open = useCallback(() => setIsOpen(true), [])
  const close = useCallback(() => setIsOpen(false), [])
  const retry = useCallback(() => setAttempt(n => n + 1), [])

  return (
    <figure className={`media-wide mb-[2.25rem] mt-[1.75rem] overflow-hidden rounded-[2px] border-[1px] border-solid border-[rgba(91,133,146,0.22)] bg-raised shadow-[0_1px_3px_rgba(38,50,54,0.06)] ${className}`}>
      {failed && !svg ? (
        <div
          className="flex min-h-[12rem] flex-col items-center justify-center gap-[0.75rem] p-[1.25rem] text-center sm:p-[1.75rem]"
          style={DOT_GRID}
          role="alert"
        >
          <p className="m-0 text-[0.8rem] text-gray-600">This diagram didn't load.</p>
          <button
            type="button"
            onClick={retry}
            className={RETRY_BTN}
          >
            Try again
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={open}
          disabled={!svg}
          aria-label={`Open ${title} diagram in zoom viewer`}
          className={`group relative block w-full cursor-zoom-in border-0 focus-visible:outline-offset-[-4px] p-[1.25rem] sm:p-[1.75rem] ${svg ? "" : "min-h-[12rem]"}`}
          style={DOT_GRID}
        >
          <div
            className="flex justify-center [&_svg]:h-auto [&_svg]:max-w-full"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <span className="pointer-events-none absolute right-[0.625rem] top-[0.625rem] flex items-center gap-[0.375rem] rounded-[2px] bg-[rgb(64_98_110_/_0.94)] px-[0.5rem] py-[0.3125rem] text-[12px] font-medium text-white opacity-[0] shadow-[0_2px_6px_rgba(38,50,54,0.18)] transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
            <ExpandIcon className="size-[0.75rem]" />
            Zoom
          </span>
        </button>
      )}

      <figcaption className="flex items-center justify-end gap-[0.125rem] border-t-[1px] border-solid border-[rgba(91,133,146,0.18)] bg-[rgba(91,133,146,0.04)] px-[0.25rem]">

        <button
          type="button"
          onClick={copy}
          className={FOOT_BTN}
          aria-label="Copy Mermaid source"
          title="Copy Mermaid source"
        >
          {copied ? <CheckIcon className="size-[0.85rem]" /> : <CopyIcon className="size-[0.85rem]" />}
          <span className={FOOT_LABEL}>{copied ? "Copied" : "Copy"}</span>
        </button>
        <a
          href={liveUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={FOOT_BTN}
          aria-label="Open in Mermaid Live editor"
          title="Open in Mermaid Live editor"
        >
          <ExternalIcon className="size-[0.85rem]" />
          <span className={FOOT_LABEL}>Mermaid Live</span>
        </a>
        <button
          type="button"
          onClick={open}
          disabled={!svg}
          className={FOOT_BTN}
          aria-label="Open zoom viewer"
          title="Open zoom viewer"
        >
          <ExpandIcon className="size-[0.85rem]" />
          <span className={FOOT_LABEL}>Expand</span>
        </button>
        <span className="sr-only" aria-live="polite">{copied ? "Mermaid source copied" : ""}</span>
      </figcaption>

      <MermaidViewer
        isOpen={isOpen}
        onClose={close}
        title={title}
        svg={svg}
        renderId={idRef.current}
        liveUrl={liveUrl}
        copied={copied}
        onCopy={copy}
      />
    </figure>
  )
}

export default MermaidDiagram
