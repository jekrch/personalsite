import { FC, useEffect, useRef, useState } from "react"
import type { Project } from "../data/site"
import { responsiveImage } from "../utils/images"
import { posterOf, savesData } from "../utils/projects"
import { arrivedByTransition } from "../utils/routeTransition"
import { useMediaQuery } from "../utils/useMediaQuery"

// How long a band takes to open, matching --open-ms in site.css. Its clip waits
// this out, then rests on its last frame before going round again.
const OPEN_MS = 620
const CLIP_REST_MS = 2500

// A project's still, with its clip playing over it while `active` and on
// screen. Used in the home page's bands and at the top of the project's page.
const ProjectPicture: FC<{ project: Project; active: boolean; open: boolean }> = ({ project, active, open }) => {
  const clip = project.heroClip
  const boxRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [inView, setInView] = useState(false)
  const [loaded, setLoaded] = useState(false)
  // Hidden until it has put a frame on screen, so it never shows blank
  const [framed, setFramed] = useState(false)
  // Fades in once loaded, unless a page transition is carrying it here
  const [shown, setShown] = useState(arrivedByTransition)
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
  const still = reducedMotion || savesData()
  const playing = active && inView && !still

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.4 })
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  // Not while the band is still moving: starting a video costs frames
  useEffect(() => {
    if (!clip || !playing) return
    const timer = window.setTimeout(() => setLoaded(true), OPEN_MS)
    return () => window.clearTimeout(timer)
  }, [clip, playing])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !playing) return
    let timer: number | undefined
    const play = () => {
      if (document.hidden) {
        timer = window.setTimeout(play, CLIP_REST_MS)
        return
      }
      if (video.ended) video.currentTime = 0
      video.play().catch(() => {})
    }
    const rest = () => { timer = window.setTimeout(play, CLIP_REST_MS) }
    video.addEventListener("ended", rest)
    timer = window.setTimeout(play, OPEN_MS)
    return () => {
      window.clearTimeout(timer)
      video.removeEventListener("ended", rest)
      video.pause()
    }
  }, [playing, loaded])

  return (
    // Only an open band's picture takes part in the page transition
    <div ref={boxRef} className="band__media" data-shown={shown || undefined} data-vt-src={open ? project.imageUrl : undefined}>
      <div className="band__shot" style={{ opacity: shown ? 1 : 0 }}>
        <img
          ref={img => { if (img?.complete) setShown(true) }}
          onLoad={() => setShown(true)}
          onError={() => setShown(true)}
          {...responsiveImage(posterOf(project), "(min-width: 1280px) 60rem, 100vw")}
          alt={`${project.name} in use`}
          decoding="async"
        />
        {clip && loaded && (
          <video
            ref={videoRef}
            src={clip.video}
            aria-hidden
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            onTimeUpdate={() => setFramed(true)}
            style={{ opacity: framed ? 1 : 0 }}
          />
        )}
        <span aria-hidden className="band__tint" />
      </div>
    </div>
  )
}

export default ProjectPicture
