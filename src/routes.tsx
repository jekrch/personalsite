import { ComponentType } from "react"
import Home from "./components/Home"
import LogicLectures from "./components/LogicLectures"
import ChordBuildr from "./components/ChordBuildr"
import ModalChordBuildr from "./components/ModalChordBuildr"
import EurovisionRanker from "./components/Eurovision"
import Music from "./components/Music"
import FilmClub from "./components/FilmClub"
import JuxtaGlobe from "./components/JuxtaGlobe"
import GbMeter from "./components/GbMeter"
import ComicSnaps from "./components/ComicSnaps"
import PlantyJ from "./components/PlantyJ"

// Every page on the site, keyed by slug ("" is home). App.tsx routes from
// this, and the build prerenders each slug to its own HTML file (see seo.ts),
// so a new page only needs adding here and in src/data/site.ts.
export const pages: Record<string, ComponentType> = {
  "": Home,
  "logiclectures": LogicLectures,
  "chordbuildr": ChordBuildr,
  "modal-chordbuildr": ModalChordBuildr,
  "eurovision-ranker": EurovisionRanker,
  "music": Music,
  "criterion-club": FilmClub,
  "juxtaglobe": JuxtaGlobe,
  "gb-meter": GbMeter,
  "comic-snaps": ComicSnaps,
  "plantyj": PlantyJ,
}
