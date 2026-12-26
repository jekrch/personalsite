import { useState, useCallback, useEffect, useMemo, useRef, FC } from "react";
import { createPortal } from "react-dom";
import {
  Carousel,
  CarouselItem,
} from "reactstrap";
import "bootstrap/dist/css/bootstrap.min.css";
import classNames from "classnames";
import { ImageViewer, type ViewerItem } from "@jekrch/react-viewport-lightbox";
import "@jekrch/react-viewport-lightbox/styles.css";
import { resampleSafariChrome } from "../utils/safariChrome";
import { imageAspect, placeholderImage, responsiveImage } from "../utils/images";

// The slides span the content column, and a little past it on wide screens
// (.media-wide in site.css)
const SLIDE_SIZES = "(min-width: 1100px) 880px, (min-width: 700px) 700px, 100vw";

// A demo recording (made by the update-demos skill, in public/demos) shown as
// one of the slides, with its poster as the still and in the lightbox.
export interface VideoSlide {
  video: string;
  poster: string;
  // what happens in it, for screen readers
  label: string;
  // width over height; update-demos writes 1600×1000
  aspect?: number;
  // When the video is the first slide: the home card's screenshot, so the page
  // transition still morphs the card into this slide (via its poster)
  heroOf?: string;
}

export type CarouselSlide = string | VideoSlide;

const isVideo = (slide: CarouselSlide): slide is VideoSlide => typeof slide !== "string";
// The still shown until the video has a frame up: the small copy, for both the
// poster attribute and the image over it, so it's one download
const posterSrc = (slide: VideoSlide) => responsiveImage(slide.poster, SLIDE_SIZES).src;
// React 18 only passes the lowercase attribute through
const fetchPriority = (priority: "high" | "low") => ({ fetchpriority: priority });
const slideKey = (slide: CarouselSlide) => (isVideo(slide) ? slide.video : slide);
const videoAspect = (slide: VideoSlide): number => slide.aspect ?? imageAspect(slide.poster) ?? 1.6;
const slideAspect = (slide: CarouselSlide) => (isVideo(slide) ? videoAspect(slide) : imageAspect(slide));

// The aspect ratio that sizes every slide, so the carousel doesn't change height
// as it turns: the demo's own, which then fills its frame exactly, or else the
// narrowest among the pictures. Known up front for images with
// a manifest entry (and videos); null when any has to be measured after loading.
const knownMinAspect = (items: CarouselSlide[]): number | null => {
  const [first] = items;
  if (first && isVideo(first)) return videoAspect(first);
  const ratios = items.map(slideAspect);
  return ratios.every((r): r is number => r !== undefined && r > 0) && ratios.length
    ? Math.min(...ratios)
    : null;
};

interface ImageCarouselProps {
  items: CarouselSlide[];
  className?: string;
}

// movement (px) beyond which a pointer interaction is treated as a swipe,
// not a tap — keeps swipe-to-navigate from accidentally opening the lightbox
const TAP_THRESHOLD = 10;

const BarIcon: FC<{ path: string }> = ({ path }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={path} />
  </svg>
)

const ImageCarousel: FC<ImageCarouselProps> = ({ items, className }) => {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [animating, setAnimating] = useState<boolean>(false);
  const [minAspectRatio, setMinAspectRatio] = useState<number | null>(() => knownMinAspect(items));
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const imageRefs = useRef<(HTMLImageElement | HTMLVideoElement | null)[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [nearView, setNearView] = useState(false);
  // video slides that have put a frame on screen (their poster image can go)
  const [framed, setFramed] = useState<ReadonlySet<number>>(() => new Set());
  // video slides whose still has arrived. The video waits for it, so a clip of
  // several megabytes can't hold up the picture that covers for it.
  const [posterReady, setPosterReady] = useState<ReadonlySet<number>>(() => new Set());
  const markPosterReady = useCallback((i: number) => {
    setPosterReady((prev) => (prev.has(i) ? prev : new Set(prev).add(i)));
  }, []);
  const [reducedMotion, setReducedMotion] = useState(false);
  // a video slide the visitor started (under reduced motion) or paused
  const [videoChoice, setVideoChoice] = useState<"play" | "pause" | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  // video slides the browser refused to autoplay (iOS Low Power Mode, data saver)
  const [blocked, setBlocked] = useState<ReadonlySet<number>>(() => new Set());

  const viewerItems = useMemo(
    (): ViewerItem[] =>
      items.map((slide) =>
        isVideo(slide)
          ? {
              id: slide.video,
              ...responsiveImage(slide.poster, "100vw"),
              alt: slide.label,
              video: { src: slide.video, loop: true },
            }
          : { id: slide, ...responsiveImage(slide, "100vw") }
      ),
    [items]
  );

  useEffect(() => {
    setReducedMotion(!!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.intersectionRatio >= 0.5),
      { threshold: [0, 0.5] }
    );
    // starts a video slide downloading a screen's worth before it plays
    const near = new IntersectionObserver(([entry]) => setNearView(entry.isIntersecting), {
      rootMargin: "100% 0px",
    });
    observer.observe(root);
    near.observe(root);
    return () => {
      observer.disconnect();
      near.disconnect();
    };
  }, []);

  // Mobile browsers drop a video's poster the moment it's asked to play and
  // show nothing until the first frame decodes, which reads as a blink. The
  // poster is drawn as an image over the video instead and fades out once a
  // frame is actually on screen; it's the video's own first frame, so the
  // hand-off doesn't show.
  const markFramed = useCallback((i: number, video: HTMLVideoElement) => {
    const done = () => setFramed((prev) => (prev.has(i) ? prev : new Set(prev).add(i)));
    if ("requestVideoFrameCallback" in video) video.requestVideoFrameCallback(() => done());
    else setTimeout(done, 100);
  }, []);

  // A video slide plays while it's the active slide, at least half on screen
  // and the lightbox is closed, from the start each time it comes round.
  // It downloads from a screen away (preload="auto" once near), not before.
  // Under reduced motion, or when the browser blocks autoplay, it waits on its
  // poster until the visitor presses play.
  const activeIsVideo = isVideo(items[activeIndex] ?? "");
  useEffect(() => {
    setVideoChoice(null);
  }, [activeIndex]);
  useEffect(() => {
    items.forEach((slide, i) => {
      const el = imageRefs.current[i];
      if (!isVideo(slide) || !(el instanceof HTMLVideoElement)) return;
      const wanted = videoChoice ?? (reducedMotion || blocked.has(i) ? "pause" : "play");
      if (i === activeIndex && inView && posterReady.has(i) && !lightboxOpen && wanted === "play") {
        el.play().catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "NotAllowedError") {
            setBlocked((prev) => (prev.has(i) ? prev : new Set(prev).add(i)));
          }
        });
      } else {
        el.pause();
        if (i !== activeIndex) el.currentTime = 0;
      }
    });
  }, [items, activeIndex, inView, lightboxOpen, reducedMotion, videoChoice, blocked, posterReady]);

  // the viewer unpins the page and restores its colors as it unmounts, which
  // iOS Safari won't notice on its own: its bars would stay black
  const wasLightboxOpen = useRef(false);
  useEffect(() => {
    if (lightboxOpen) {
      wasLightboxOpen.current = true;
    } else if (wasLightboxOpen.current) {
      wasLightboxOpen.current = false;
      resampleSafariChrome();
    }
  }, [lightboxOpen]);

  // zoom the viewer out of (and back into) the carousel's visible image;
  // hidden slides measure 0x0, so fall back to the fade for those
  const getOrigin = useCallback((index: number) => {
    const el = imageRefs.current[index];
    if (!el) return null;
    const { width, height } = el.getBoundingClientRect();
    return width > 0 && height > 0 ? el : null;
  }, []);

  useEffect(() => {
    const known = knownMinAspect(items);
    if (known) {
      setMinAspectRatio(known);
      return;
    }
    let cancelled = false;
    Promise.all(
      items.map((slide) =>
        isVideo(slide)
          ? Promise.resolve(videoAspect(slide))
          : new Promise<number>((resolve) => {
              const img = new Image();
              img.onload = () => resolve(img.naturalWidth / img.naturalHeight);
              img.onerror = () => resolve(Number.POSITIVE_INFINITY);
              img.src = slide;
            })
      )
    ).then((ratios) => {
      if (cancelled) return;
      const finite = ratios.filter((r) => Number.isFinite(r) && r > 0);
      if (finite.length) setMinAspectRatio(Math.min(...finite));
    });
    return () => {
      cancelled = true;
    };
  }, [items]);

  const next = useCallback(() => {
    if (animating) return;
    const nextIndex = activeIndex === items.length - 1 ? 0 : activeIndex + 1;
    setActiveIndex(nextIndex);
  }, [activeIndex, animating, items.length]);

  const previous = useCallback(() => {
    if (animating) return;
    const nextIndex = activeIndex === 0 ? items.length - 1 : activeIndex - 1;
    setActiveIndex(nextIndex);
  }, [activeIndex, animating, items.length]);

  const goToIndex = useCallback((newIndex: number) => {
    if (animating) return;
    setActiveIndex(newIndex);
  }, [animating]);

  // The demo's mark fills as it plays. Set from the video's own clock each
  // frame rather than through state, which would render the slides again.
  const progressRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!videoPlaying) return;
    let frame = 0;
    const draw = () => {
      const video = imageRefs.current[activeIndex];
      if (video instanceof HTMLVideoElement && video.duration) {
        progressRef.current?.style.setProperty("--played", String(video.currentTime / video.duration));
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [videoPlaying, activeIndex]);

  // a video slide hands on to the next slide when it finishes
  const nextRef = useRef(next);
  nextRef.current = next;

  const toggleVideo = useCallback(() => {
    setVideoChoice(videoPlaying ? "pause" : "play");
  }, [videoPlaying]);

  const onExiting = useCallback(() => setAnimating(true), []);
  const onExited = useCallback(() => setAnimating(false), []);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    pointerStart.current = { x: e.clientX, y: e.clientY };
  }, []);

  // open the lightbox only when the gesture is a genuine tap/click,
  // so dragging to swipe the carousel doesn't trigger it
  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      const start = pointerStart.current;
      pointerStart.current = null;
      if (!start) return;
      const moved =
        Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y);
      if (moved <= TAP_THRESHOLD) setLightboxOpen(true);
    },
    []
  );

  const slides = items.map((slide, i) => (
    <CarouselItem
      onExiting={onExiting}
      onExited={onExited}
      key={slideKey(slide)}
    >
      <div
        className={classNames(
          "flex items-center justify-center w-full bg-[#1b2629]",
          className
        )}
        style={minAspectRatio ? { aspectRatio: String(minAspectRatio) } : undefined}
      >
        {/* For a video, the page transition picks up the whole frame: the video has
            no size of its own yet when the page is captured, only the still does */}
        <div
          data-vt-src={isVideo(slide) ? slide.heroOf : undefined}
          className="group relative h-full w-full flex items-center justify-center"
        >
          {isVideo(slide) ? (
            <>
              <video
                ref={(el) => {
                  imageRefs.current[i] = el;
                }}
                src={slide.video}
                poster={posterSrc(slide)}
                aria-label={slide.label}
                muted
                playsInline
                preload={nearView && i === activeIndex && posterReady.has(i) ? "auto" : "none"}
                onPlaying={(e) => markFramed(i, e.currentTarget)}
                onPlay={() => setVideoPlaying(true)}
                onPause={() => setVideoPlaying(false)}
                onEnded={() => nextRef.current()}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                className="max-w-full max-h-full object-contain cursor-zoom-in select-none"
              />
              <img
                {...fetchPriority("low")}
                src={posterSrc(slide)}
                alt=""
                aria-hidden
                draggable={false}
                onLoad={() => markPosterReady(i)}
                onError={() => markPosterReady(i)}
                style={{
                  background: posterReady.has(i) ? undefined : `${placeholderImage(slide.poster) ?? "none"} center / contain no-repeat`,
                }}
                className={classNames(
                  "pointer-events-none absolute inset-0 h-full w-full object-contain transition-opacity duration-200",
                  framed.has(i) ? "opacity-0" : "opacity-100"
                )}
              />
            </>
          ) : (
            <img
              ref={(el) => {
                imageRefs.current[i] = el;
              }}
              {...fetchPriority("low")}
              {...responsiveImage(slide, SLIDE_SIZES)}
              data-vt-src={slide}
              alt=""
              draggable={false}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              className="max-w-full max-h-full object-contain cursor-zoom-in select-none"
            />
          )}
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white opacity-0 backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <circle cx="11" cy="11" r="7" />
              <line x1="16.5" y1="16.5" x2="21" y2="21" />
              <line x1="11" y1="8" x2="11" y2="14" />
              <line x1="8" y1="11" x2="14" y2="11" />
            </svg>
          </span>
        </div>
      </div>
    </CarouselItem>
  ));

  // A playing (or paused) video holds the carousel; one that hasn't started
  // (reduced motion, autoplay blocked) turns like a screenshot.
  const holdForVideo =
    activeIsVideo && (videoChoice !== null || (!reducedMotion && !blocked.has(activeIndex)));

  return (
    <div ref={rootRef} className="media-wide relative w-full h-auto">
      <Carousel
        activeIndex={activeIndex}
        next={next}
        previous={previous}
        className="image-carousel overflow-hidden rounded-[2px]"
        // its arrow keys listen on the whole document, the open viewer included
        keyboard={!lightboxOpen}
        interval={lightboxOpen || holdForVideo ? false : 5000}
      >
        {slides}
      </Carousel>
      {/* Under the picture, not over it: the demos' captions sit at its foot */}
      <div className="carousel-bar">
        <button type="button" className="carousel-bar__button" onClick={previous} aria-label="Previous">
          <BarIcon path="M14.5 6 8.5 12l6 6" />
        </button>
        <div className="carousel-bar__marks">
          {items.map((slide, i) => (
            <button
              key={slideKey(slide)}
              type="button"
              className="carousel-bar__mark"
              aria-label={`Picture ${i + 1} of ${items.length}`}
              aria-current={i === activeIndex ? "true" : undefined}
              onClick={() => goToIndex(i)}
            >
              <span
                ref={i === activeIndex ? progressRef : undefined}
                data-demo={isVideo(slide) ? "" : undefined}
              />
            </button>
          ))}
        </div>
        {activeIsVideo && (
          <button
            type="button"
            className="carousel-bar__button"
            onClick={toggleVideo}
            aria-label={videoPlaying ? "Pause demo" : "Play demo"}
          >
            <BarIcon path={videoPlaying ? "M9 6.5v11M15 6.5v11" : "M8.5 6v12l9-6z"} />
          </button>
        )}
        <button type="button" className="carousel-bar__button" onClick={next} aria-label="Next">
          <BarIcon path="m9.5 6 6 6-6 6" />
        </button>
      </div>

      {lightboxOpen &&
        createPortal(
          <ImageViewer
            items={viewerItems}
            index={activeIndex}
            onIndexChange={setActiveIndex}
            onClose={() => setLightboxOpen(false)}
            getOrigin={getOrigin}
            loop={items.length > 1}
            closeOnBackdropClick
            classNames={{ root: "image-carousel-viewer" }}
            wheel="zoom"
          />,
          document.body
        )}
    </div>
  );
};

export default ImageCarousel;
