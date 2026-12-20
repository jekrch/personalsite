// Encodes the lossless master into the delivery formats.

import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";

function ffmpeg(args) {
  return new Promise((res, rej) => {
    const p = spawn(ffmpegPath, ["-y", "-loglevel", "error", ...args], { stdio: ["ignore", "inherit", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code ? rej(new Error(`ffmpeg: ${err.trim().split("\n").at(-1)}`)) : res()));
  });
}

const scale = (w) => (w ? `scale=${w}:-2:flags=lanczos` : "null");

const ENCODERS = {
  // H.264 with BT.709 tagging so browsers don't shift the colors; faststart for streaming.
  async mp4(master, out, o) {
    await ffmpeg(["-i", master,
      "-vf", `${scale(o.width)},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
      "-c:v", "libx264", "-preset", o.preset ?? "slow", "-crf", String(o.crf ?? 18),
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
      "-movflags", "+faststart", "-an", out]);
  },
  async webm(master, out, o) {
    await ffmpeg(["-i", master, "-vf", `${scale(o.width)},format=yuv420p`,
      "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", String(o.crf ?? 32), "-row-mt", "1", "-an", out]);
  },
  // Animated WebP: drops into an <img> anywhere, far smaller and sharper than GIF.
  // compression_level (method) 6 is ~100× slower than 4 for a few percent; keep 4.
  async webp(master, out, o) {
    await ffmpeg(["-i", master, "-vf", `fps=${o.fps ?? 20},${scale(o.width)}`,
      "-c:v", "libwebp_anim", "-lossless", "0", "-q:v", String(o.quality ?? 75),
      "-compression_level", String(o.method ?? 4), "-loop", "0", "-an", out]);
  },
  // GIF for places that accept nothing else (READMEs, some chat apps). Palette per clip.
  async gif(master, out, o) {
    await ffmpeg(["-i", master, "-filter_complex",
      `fps=${o.fps ?? 12},${scale(o.width ?? 960)},split[a][b];[a]palettegen=stats_mode=diff[p];` +
      "[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle",
      "-loop", "0", out]);
  },
  // JPEG by default (`quality` is ffmpeg's -q:v, 2 best); `format: "webp"` writes WebP
  // instead (`quality` 0–100), about half the size.
  async poster(master, out, o) {
    const codec = o.format === "webp"
      ? ["-c:v", "libwebp", "-quality", String(o.quality ?? 80)]
      : ["-q:v", String(o.quality ?? 2)];
    await ffmpeg(["-ss", String(o.at ?? 0), "-i", master, "-frames:v", "1", "-vf", scale(o.width), ...codec, out]);
  },
};

const EXT = { mp4: ".mp4", webm: ".webm", webp: ".webp", gif: ".gif", poster: ".poster.jpg" };

export async function encode({ master, outDir, id, formats, only, log = console.log }) {
  const results = [];
  // `only` (from --formats) also switches on formats the manifest leaves disabled.
  const list = only ? only.map((f) => [f, formats[f] || {}]) : Object.entries(formats).filter(([, o]) => o && o.enabled !== false);
  for (const [fmt, opts] of list) {
    if (!ENCODERS[fmt]) throw new Error(`unknown format "${fmt}"`);
    const ext = fmt === "poster" && opts?.format === "webp" ? ".poster.webp" : EXT[fmt];
    const out = path.join(outDir, id + ext);
    const t = Date.now();
    await ENCODERS[fmt](master, out, opts === true ? {} : opts);
    const { size } = await stat(out);
    results.push({ fmt, out, size });
    log(`  ✓ ${path.basename(out).padEnd(32)} ${(size / 1024 / 1024).toFixed(2).padStart(6)} MB  (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  }
  return results;
}
