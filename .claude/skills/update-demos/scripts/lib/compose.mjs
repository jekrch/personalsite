// Turns a recording (frames + timeline) into a constant-frame-rate lossless master video:
// holds frames across idle gaps, applies eased zooms by cropping the full-resolution frames,
// draws captions, optionally sets the page in a window frame, and makes the loop seamless:
// either a crossfade from the end back to the start, or a boomerang (forward, then backward).

import sharp from "sharp";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { createCaptioner } from "./captions.mjs";

sharp.concurrency(4);

const ease = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const even = (n) => Math.round(n / 2) * 2;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function layout(style, viewport) {
  const frame = style.frame ?? "none";
  const W = even(style.width);
  const pad = frame === "none" ? 0 : style.padding;
  const bar = frame === "browser" ? style.barHeight : 0;
  const cw = even(W - pad * 2);
  const ch = even((cw * viewport.height) / viewport.width);
  return { frame, W, H: even(ch + bar + pad * 2), pad, bar, cw, ch, left: pad, top: pad + bar, k: cw / viewport.width };
}

// The window plate and corner mask (frame: window | browser) are drawn with HTML/CSS in
// Chromium, which gives real font rendering and shadows for free. Captions: captions.mjs.
async function renderAssets({ L, style, site }) {
  if (L.frame === "none") return {};
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: L.W, height: L.H }, deviceScaleFactor: 1 });
  const font = style.caption.font;
  const out = {};

  const r = style.radius;
  const host = site ? new URL(site).host : "";
  await page.setContent(`<!doctype html><html><body style="margin:0;width:${L.W}px;height:${L.H}px;
    background:${style.background};overflow:hidden">
    <div style="position:absolute;left:${L.pad}px;top:${L.pad}px;width:${L.cw}px;height:${L.ch + L.bar}px;
      border-radius:${r}px;background:${style.windowColor};
      box-shadow:0 30px 80px rgba(0,0,0,.45),0 10px 24px rgba(0,0,0,.25),0 0 0 1px ${style.windowBorder};overflow:hidden">
      ${L.bar ? `<div style="height:${L.bar}px;display:flex;align-items:center;gap:${L.bar * 0.22}px;padding:0 ${L.bar * 0.45}px;
          background:${style.barColor};border-bottom:1px solid ${style.windowBorder}">
        ${["#ff5f57", "#febc2e", "#28c840"].map((c) => `<span style="width:${L.bar * 0.3}px;height:${L.bar * 0.3}px;border-radius:50%;background:${c};opacity:.9"></span>`).join("")}
        <span style="flex:1;text-align:center;margin-right:${L.bar * 1.6}px;font:500 ${L.bar * 0.36}px/1 ${font};color:${style.barText}">${esc(host)}</span>
      </div>` : ""}
    </div></body></html>`);
  out.plate = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer();

  // Mask: opaque rounded rect (top corners square when a browser bar sits above the page).
  const tr = L.bar ? 0 : r;
  await page.setViewportSize({ width: L.cw, height: L.ch });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">
    <div style="width:${L.cw}px;height:${L.ch}px;background:#fff;border-radius:${tr}px ${tr}px ${r}px ${r}px"></div></body></html>`);
  out.mask = await page.screenshot({ omitBackground: true });
  await browser.close();
  return out;
}

// A zoom's center, pulled in so its window stays inside the page.
function clampZoom({ scale, cx, cy }, { width, height }) {
  const hw = width / scale / 2, hh = height / scale / 2;
  return {
    scale,
    cx: Math.min(width - hw, Math.max(hw, cx)),
    cy: Math.min(height - hh, Math.max(hh, cy)),
  };
}

// Zoom state at time t: each zoom event eases from the state at its start to its target.
// The center moves in step with the window's size (1 / scale), not with time, which keeps one
// point of the page still on screen: the camera heads straight for the target. Easing the two
// separately, or from an unclamped center, zooms one way first and then slides sideways.
export function zoomAt(zooms, t, viewport) {
  let cur = clampZoom({ scale: 1, cx: 0, cy: 0 }, viewport);
  for (const [i, z] of zooms.entries()) {
    if (t < z.t) break;
    // A zoom cut short by the next one hands over the state it had reached.
    const until = Math.min(t, zooms[i + 1]?.t ?? Infinity);
    const p = ease((until - z.t) / (z.ms / 1000));
    const to = clampZoom(z, viewport);
    if (p >= 1) { cur = to; continue; }
    const scale = cur.scale + (to.scale - cur.scale) * p;
    const size = 1 / to.scale - 1 / cur.scale;
    const q = Math.abs(size) < 1e-6 ? p : (1 / scale - 1 / cur.scale) / size;
    cur = { scale, cx: cur.cx + (to.cx - cur.cx) * q, cy: cur.cy + (to.cy - cur.cy) * q };
  }
  return cur;
}

export async function compose({ workDir, cfg, site, log = console.log }) {
  const frames = JSON.parse(await readFile(path.join(workDir, "frames.json"), "utf8"));
  const tl = JSON.parse(await readFile(path.join(workDir, "timeline.json"), "utf8"));
  const { viewport } = tl;
  const style = cfg.style;
  const fps = cfg.fps;
  const L = layout(style, viewport);
  const assets = await renderAssets({ L, style, site });
  const captioner = await createCaptioner({ L, cap: style.caption, captions: tl.captions, log });

  const first = await sharp(path.join(workDir, "frames", frames[0].file)).metadata();
  const srcW = first.width, srcH = first.height;
  const pxPerCss = srcW / viewport.width;
  if (L.cw > srcW * 1.01) log(`  ⚠ output content (${L.cw}px) is wider than the capture (${srcW}px); raise scale`);

  // A boomerang already returns to its opening frame, so it never crossfades.
  const fadeOutMs = cfg.boomerang ? 0 : cfg.loopFade ?? 0;
  const total = Math.max(1, Math.round(tl.duration * fps));
  const master = path.join(workDir, "master.mkv");
  const ff = spawn(ffmpegPath, [
    "-y", "-loglevel", "error",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${L.W}x${L.H}`, "-r", String(fps), "-i", "pipe:0",
    "-c:v", "libx264rgb", "-preset", "ultrafast", "-qp", "0", master,
  ], { stdio: ["pipe", "inherit", "inherit"] });
  const ffDone = new Promise((res, rej) => ff.on("close", (code) => (code ? rej(new Error(`ffmpeg exited ${code}`)) : res())));
  const write = (buf) => new Promise((res) => (ff.stdin.write(buf) ? res() : ff.stdin.once("drain", res)));

  const decoded = new Map(); // frame file → decoded RGB buffer (small LRU)
  async function source(file) {
    if (!decoded.has(file)) {
      if (decoded.size > 6) decoded.delete(decoded.keys().next().value);
      decoded.set(file, await sharp(path.join(workDir, "frames", file)).removeAlpha().raw().toBuffer());
    }
    return decoded.get(file);
  }

  async function render(file, z, cap) {
    // Crop the zoom window out of the full-resolution frame. Coordinates stay fractional until
    // the last moment and the crop is resampled straight to the output size.
    const w = srcW / z.scale, h = srcH / z.scale;
    const x = Math.min(srcW - w, Math.max(0, z.cx * pxPerCss - w / 2));
    const y = Math.min(srcH - h, Math.max(0, z.cy * pxPerCss - h / 2));
    let img = sharp(await source(file), { raw: { width: srcW, height: srcH, channels: 3 } });
    if (z.scale > 1.001) {
      img = img.extract({ left: Math.round(x), top: Math.round(y), width: Math.round(w), height: Math.round(h) });
    }
    img = img.resize(L.cw, L.ch, { fit: "fill", kernel: "lanczos3" });

    const layers = [];
    if (cap) {
      // The caption's glass blurs the frame behind it, so it needs the frame at content size.
      const base = await img.raw().toBuffer();
      layers.push(...await captioner.layers(cap, base));
      img = sharp(base, { raw: { width: L.cw, height: L.ch, channels: 3 } });
    }
    if (L.frame === "none") {
      if (layers.length) img = img.composite(layers);
      return img.removeAlpha().raw().toBuffer();
    }
    layers.push({ input: assets.mask, blend: "dest-in" });
    const content = await sharp(await img.ensureAlpha().raw().toBuffer(), { raw: { width: L.cw, height: L.ch, channels: 4 } })
      .composite(layers).png({ compressionLevel: 0 }).toBuffer();
    return sharp(assets.plate, { raw: { width: L.W, height: L.H, channels: 3 } })
      .composite([{ input: content, left: L.left, top: L.top }]).removeAlpha().raw().toBuffer();
  }

  // Frame times in page seconds; frames captured before the timeline started show at t=0.
  const times = frames.map((f) => f.t);
  const frameAt = (t) => {
    let lo = 0, hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (times[mid] <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  // Output frame order. A boomerang plays forward, then backward to the opening frame without
  // showing the turnaround frame twice, so it loops with no cut. The backward half re-renders
  // its frames rather than buffering the whole clip (ffmpeg's reverse filter holds every frame
  // in memory: ~7 GB for a 50 s tour at 1600 px).
  const order = Array.from({ length: total }, (_, i) => i);
  if (cfg.boomerang) for (let i = total - 2; i >= 0; i--) order.push(i);

  let lastKey = null, lastBuf = null, firstBuf = null;
  const started = Date.now();
  for (const i of order) {
    const t = i / fps;
    const fi = frameAt(t);
    const z = zoomAt(tl.zooms, t, viewport);
    const cap = captioner?.stateAt(t) ?? null;
    const key = `${fi}|${z.scale.toFixed(4)}|${z.cx.toFixed(2)}|${z.cy.toFixed(2)}|${cap ? captioner.keyOf(cap) : ""}`;
    let buf = key === lastKey ? lastBuf : await render(frames[fi].file, z, cap);
    lastKey = key;
    lastBuf = buf;
    if (i === 0 && !firstBuf) firstBuf = buf;

    // Crossfade the last `loopFade` ms into the opening frame.
    const tail = (total - i) / fps;
    if (fadeOutMs > 0 && tail < fadeOutMs / 1000) {
      const m = ease(1 - tail / (fadeOutMs / 1000));
      const mixed = Buffer.allocUnsafe(buf.length);
      for (let j = 0; j < buf.length; j++) mixed[j] = buf[j] + (firstBuf[j] - buf[j]) * m;
      buf = mixed;
    }
    await write(buf);
  }
  ff.stdin.end();
  await ffDone;
  await captioner?.close();

  const duration = order.length / fps;
  log(`  composed ${order.length} frames (${tl.duration.toFixed(1)}s @ ${fps}fps, ${L.W}x${L.H}, frame=${L.frame}${cfg.boomerang ? `, boomerang → ${duration.toFixed(1)}s` : ""}) in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  return { master, width: L.W, height: L.H, duration };
}
