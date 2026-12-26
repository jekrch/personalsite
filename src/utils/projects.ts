import { orderedProjects, posterOf, type Project } from "../data/site"

export { orderedProjects, posterOf } from "../data/site"

export const host = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "")

// Where the telling part of each project's still is, as shares of its width and
// height. That's what shows where there's only room for a sliver of it. A third
// number is a quieter place across it to use behind words.
const FOCUS: Record<string, [number, number, number?]> = {
  "eurovision-ranker": [0.66, 0.3],
  "plantyj": [0.5, 0.45],
  "modal-chordbuildr": [0.45, 0.46],
  "juxtaglobe": [0.46, 0.45],
  "criterion-club": [0.42, 0.18],
  "gb-meter": [0.3, 0.66, 0],
  "comic-snaps": [0.25, 0.4],
  "chordbuildr": [0.33, 0.4],
}

// The still as CSS values, for the places it lies tinted behind a label
export const shotVars = (project: Project) => ({
  "--focus": FOCUS[project.slug]?.[0] ?? 0.5,
  "--focus-near": FOCUS[project.slug]?.[2] ?? FOCUS[project.slug]?.[0] ?? 0.5,
  "--focus-y": FOCUS[project.slug]?.[1] ?? 0.4,
  "--shot": `url("${posterOf(project)}")`,
  // Its band's colour, see-through
  "--wash": `${toneOf(project)}5c`,
  "--wash-deep": `${toneOf(project)}73`,
})

export const savesData = () =>
  typeof navigator !== "undefined" &&
  !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData

// In that order, the site's teal deepening. Dark enough that the soft off-white
// text (--band-ink in site.css) keeps its contrast without being pure white.
const TONES = ["#40626e", "#3c5c68", "#385661", "#34505b", "#304a54", "#2c444e", "#283e47", "#243840"]
export const toneOf = (project: Project) => TONES[orderedProjects.indexOf(project) % TONES.length]
