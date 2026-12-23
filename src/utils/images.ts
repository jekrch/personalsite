import manifest from "../data/imageManifest.json"

// Resized WebP copies of the images in public/images, written by
// scripts/optimize-images.ts. Code keeps naming the original ("/images/x.png")
// and these helpers swap in the copies, so the browser fetches the smallest
// one that covers the slot instead of a multi-megabyte screenshot.

interface ImageEntry {
  width: number
  height: number
  // [width in px, url], narrowest first
  variants: [number, string][]
  // tiny inlined preview (demo stills only)
  placeholder?: string
}

const images = manifest as unknown as Record<string, ImageEntry>

export interface ResponsiveImage {
  src: string
  srcSet?: string
  sizes?: string
}

// The copy used where srcset can't be (a fallback `src`, a lightbox at full
// size): the widest one no wider than `maxWidth`.
const pick = (entry: ImageEntry, maxWidth: number) =>
  [...entry.variants].reverse().find(([w]) => w <= maxWidth)?.[1] ?? entry.variants[0][1]

// Props for an <img> (or `new Image()`) showing `src` in a slot `sizes` wide.
// Anything not in the manifest (external URLs, SVGs) passes through untouched.
export const responsiveImage = (src: string, sizes: string): ResponsiveImage => {
  const entry = images[src]
  if (!entry) return { src }
  return {
    src: pick(entry, 1280),
    srcSet: entry.variants.map(([w, url]) => `${url} ${w}w`).join(", "),
    sizes,
  }
}

// A blurred preview to paint behind an image until it loads, as a CSS value.
export const placeholderImage = (src: string): string | undefined => {
  const placeholder = images[src]?.placeholder
  return placeholder && `url("${placeholder}")`
}

// Width over height, known without downloading the image.
export const imageAspect = (src: string): number | undefined => {
  const entry = images[src]
  return entry ? entry.width / entry.height : undefined
}

// `sizes` for an image whose CSS height is fixed and width follows its aspect
// ratio: [min-width breakpoint in px (0 for the base), height in px], widest
// breakpoint first.
export const sizesForHeight = (src: string, heights: [number, number][]): string => {
  const aspect = imageAspect(src) ?? 1
  return heights
    .map(([minWidth, height]) => {
      const width = `${Math.ceil(height * aspect)}px`
      return minWidth > 0 ? `(min-width: ${minWidth}px) ${width}` : width
    })
    .join(", ")
}

// Sets srcset/sizes before src, so a preloading `new Image()` picks the same
// copy the rendered <img> will, and the fetch is reused.
export const preloadImage = (image: ResponsiveImage): HTMLImageElement => {
  const img = new Image()
  img.decoding = "async"
  if (image.sizes) img.sizes = image.sizes
  if (image.srcSet) img.srcset = image.srcSet
  img.src = image.src
  return img
}
