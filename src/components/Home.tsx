import { FC } from "react"
import { Link } from "react-router"
import ProjectBands from "./ProjectBands"
import { Waveform } from "./BannerVisuals"
import { responsiveImage } from "../utils/images"
import { orderedProjects } from "../utils/projects"

const Home: FC = () => (
  <div className="home">
    <ProjectBands projects={orderedProjects} />

    <section className="bands bands--more" aria-label="Music and lectures">
      <Link to="/music" className="band band--half band--music">
        <span className="band__inner">
          <span className="band__title">Music</span>
          <span className="band__text">Bite-sized songs I've recorded between bands.</span>
          <span className="player">
            <img {...responsiveImage("/images/music1.png", "128px")} alt="" loading="lazy" />
            <span className="player__wave">
              <Waveform fill="#93b2bc" opacity={0.55} />
              <Waveform fill="#dde8eb" className="player__played" />
            </span>
          </span>
        </span>
      </Link>

      <Link to="/logiclectures" className="band band--half band--lectures">
        <span className="band__inner">
          <span className="band__title">Logic Lectures</span>
          <span className="band__text">Slides from the intro course I designed and taught at UW&#8209;Madison.</span>
          <span className="proof" aria-hidden>
            <span className="proof__title">Modus ponens</span>
            <span className="proof__lines">
              <span>1.</span><span>(T ∨ W) ⊃ B</span><span>Pr.</span>
              <span>2.</span><span>T ∨ W</span><span>Pr.</span>
              <span>3.</span><span>B</span><span>M.P. 1,2</span>
            </span>
          </span>
        </span>
      </Link>
    </section>
  </div>
)

export default Home
