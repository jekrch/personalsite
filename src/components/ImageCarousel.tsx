import { useState, useCallback, useEffect, useMemo, useRef, FC } from "react";
import { createPortal } from "react-dom";
import {
  Carousel,
  CarouselItem,
  CarouselControl,
  CarouselIndicators,
} from "reactstrap";
import "bootstrap/dist/css/bootstrap.min.css";
import classNames from "classnames";
import { ImageViewer, type ViewerItem } from "@jekrch/react-viewport-lightbox";
import "@jekrch/react-viewport-lightbox/styles.css";
import { resampleSafariChrome } from "../utils/safariChrome";
import { imageAspect, responsiveImage } from "../utils/images";

// The slides span the content column, at most 700px wide
const SLIDE_SIZES = "(min-width: 700px) 700px, 100vw";

// The narrowest aspect ratio among the slides, which sizes every slide so the
// carousel doesn't change height as it turns. Known up front for images with
// a manifest entry; null when any has to be measured after loading.
const knownMinAspect = (items: string[]): number | null => {
  const ratios = items.map(imageAspect);
  return ratios.every((r): r is number => r !== undefined && r > 0) && ratios.length
    ? Math.min(...ratios)
    : null;
};

interface ImageCarouselProps {
  items: string[];
  className?: string;
}

interface CarouselIndicatorItem {
  src: string;
}

// movement (px) beyond which a pointer interaction is treated as a swipe,
// not a tap — keeps swipe-to-navigate from accidentally opening the lightbox
const TAP_THRESHOLD = 10;

const ImageCarousel: FC<ImageCarouselProps> = ({ items, className }) => {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [animating, setAnimating] = useState<boolean>(false);
  const [minAspectRatio, setMinAspectRatio] = useState<number | null>(() => knownMinAspect(items));
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const imageRefs = useRef<(HTMLImageElement | null)[]>([]);

  const viewerItems = useMemo(
    (): ViewerItem[] => items.map((src) => ({ id: src, ...responsiveImage(src, "100vw") })),
    [items]
  );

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
      items.map(
        (src) =>
          new Promise<number>((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img.naturalWidth / img.naturalHeight);
            img.onerror = () => resolve(Number.POSITIVE_INFINITY);
            img.src = src;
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

  const slides = items.map((src, i) => (
    <CarouselItem
      onExiting={onExiting}
      onExited={onExited}
      key={src}
    >
      <div
        className={classNames(
          "flex items-center justify-center w-full bg-jk-teal",
          className
        )}
        style={minAspectRatio ? { aspectRatio: String(minAspectRatio) } : undefined}
      >
        <div className="group relative h-full w-full flex items-center justify-center">
          <img
            ref={(el) => {
              imageRefs.current[i] = el;
            }}
            {...responsiveImage(src, SLIDE_SIZES)}
            data-vt-src={src}
            alt=""
            draggable={false}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            className="max-w-full max-h-full object-contain cursor-zoom-in select-none"
          />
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

  const indicatorItems = items.map((src): CarouselIndicatorItem => ({ src }));

  return (
    <div className="relative w-full h-auto">
      <Carousel
        activeIndex={activeIndex}
        next={next}
        previous={previous}
        className="image-carousel shadow-[5px_6px_11px_0px_rgba(0,_0,_0,_0.3)] overflow-hidden rounded-sm hover:duration-200 hover:shadow-[rgba(0,_0,_0,_0.4)]"
        interval={lightboxOpen ? false : 5000}
      >
        <CarouselIndicators
          items={indicatorItems}
          activeIndex={activeIndex}
          onClickHandler={goToIndex}
        />
        {slides}
        <CarouselControl
          direction="prev"
          directionText="Previous"
          onClickHandler={previous}
        />
        <CarouselControl
          direction="next"
          directionText="Next"
          onClickHandler={next}
        />
      </Carousel>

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
          />,
          document.body
        )}
    </div>
  );
};

export default ImageCarousel;
