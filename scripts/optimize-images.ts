// Writes resized WebP copies of every PNG/JPG under public/images to
// public/images/opt, and src/data/imageManifest.json with each source's size
// and copies, which src/utils/images.ts turns into srcset/sizes. The originals
// stay where they are (any link to them keeps working) but the site no longer
// loads them.
//
// Incremental: a copy newer than its source is left alone, so this runs on
// every build in well under a second once the copies exist.
//
// The demo videos' stills (public/demos/*-tour.poster.jpg) get one copy each,
// in public/demos/opt, plus a tiny blurred preview inlined in the manifest, so
// a project's carousel has something to show before anything has downloaded.
//
//   bun scripts/optimize-images.ts

import sharp from "sharp"
import { mkdir, readdir, stat, writeFile } from "node:fs/promises"
import { dirname, join, relative } from "node:path"

const ROOT = join(import.meta.dir, "..")
const SRC = join(ROOT, "public/images")
const OUT = join(SRC, "opt")
const MANIFEST = join(ROOT, "src/data/imageManifest.json")

// Phone, laptop-at-2x and large-screen widths. A source narrower than the
// largest gets its own width as the top copy instead (never upscaled).
const WIDTHS = [640, 1280, 1920]
// Screenshots are mostly UI text, which goes soft below ~80
const QUALITY = 80

const walk = async (dir: string): Promise<string[]> => {
  const files: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (path !== OUT) files.push(...(await walk(path)))
    } else if (/\.(png|jpe?g)$/i.test(entry.name)) {
      files.push(path)
    }
  }
  return files
}

const mtime = (path: string) => stat(path).then(s => s.mtimeMs, () => 0)

const targetWidths = (width: number) => {
  const top = WIDTHS[WIDTHS.length - 1]
  return [...new Set([...WIDTHS.filter(w => w < width), Math.min(width, top)])]
}

type Entry = { width: number; height: number; variants: [number, string][]; placeholder?: string }

const sources = (await walk(SRC)).sort()
const manifest: Record<string, Entry> = {}
let written = 0

for (const file of sources) {
  const rel = relative(SRC, file).split("\\").join("/")
  const meta = await sharp(file).metadata()
  // EXIF orientations 5–8 are stored sideways; .rotate() below uprights them
  const sideways = (meta.orientation ?? 1) >= 5
  const width = (sideways ? meta.height : meta.width)!
  const height = (sideways ? meta.width : meta.height)!
  const sourceTime = await mtime(file)

  const variants: [number, string][] = []
  for (const w of targetWidths(width)) {
    const outRel = `opt/${rel.replace(/\.[^.]+$/, "")}-${w}.webp`
    const outPath = join(SRC, outRel)
    if ((await mtime(outPath)) < sourceTime) {
      await mkdir(dirname(outPath), { recursive: true })
      await sharp(file).rotate().resize({ width: w }).webp({ quality: QUALITY, effort: 5 }).toFile(outPath)
      written++
    }
    variants.push([w, `/images/${outRel}`])
  }
  manifest[`/images/${rel}`] = { width, height, variants }
}

const DEMOS = join(ROOT, "public/demos")
const POSTER_WIDTH = 1280
const posters = (await readdir(DEMOS)).filter(f => f.endsWith("-tour.poster.jpg")).sort()
for (const poster of posters) {
  const file = join(DEMOS, poster)
  const meta = await sharp(file).metadata()
  const width = Math.min(meta.width!, POSTER_WIDTH)
  const outRel = `opt/${poster.replace(/\.[^.]+$/, "")}-${width}.webp`
  const outPath = join(DEMOS, outRel)
  if ((await mtime(outPath)) < (await mtime(file))) {
    await mkdir(dirname(outPath), { recursive: true })
    await sharp(file).resize({ width }).webp({ quality: QUALITY, effort: 5 }).toFile(outPath)
    written++
  }
  const tiny = await sharp(file).resize({ width: 24 }).webp({ quality: 40 }).toBuffer()
  manifest[`/demos/${poster}`] = {
    width: meta.width!,
    height: meta.height!,
    variants: [[width, `/demos/${outRel}`]],
    placeholder: `data:image/webp;base64,${tiny.toString("base64")}`,
  }
}

// One image per line, so a changed image is a one-line diff
const lines = Object.entries(manifest).map(([src, entry]) => `  ${JSON.stringify(src)}: ${JSON.stringify(entry)}`)
await writeFile(MANIFEST, `{\n${lines.join(",\n")}\n}\n`)
console.log(`images: ${sources.length + posters.length} sources, ${written} copies written`)
