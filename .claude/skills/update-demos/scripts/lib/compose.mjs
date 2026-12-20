// Turns a recording (frames + timeline) into a constant-frame-rate lossless master video:
// holds frames across idle gaps, applies eased zooms by cropping the full-resolution frames,
// draws captions, optionally sets the page in a window frame, and crossfades the end back to
// the start so loops are seamless.

import sharp from "sharp";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { readFile, rename } from "node:fs/promises";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";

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

// Caption pills, window plate and corner mask are drawn with HTML/CSS in Chromium, which gives
// real font rendering and shadows for free.
async function renderAssets({ L, style, captions, site }) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: L.W, height: L.H }, deviceScaleFactor: 1 });
  const cap = style.caption;
  const font = cap.font;
  const out = { captions: new Map() };

  for (const text of new Set(captions.map((c) => c.text))) {
    const px = (n) => `${(n * L.k).toFixed(2)}px`;
    await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">
      <div id="c" style="display:inline-flex;align-items:center;gap:${px(10)};max-width:${L.cw * 0.86}px;
        padding:${px(cap.padY)} ${px(cap.padX)};border-radius:${px(cap.radius)};
        background:${cap.background};border:${px(1)} solid ${cap.border};
        box-shadow:0 ${px(8)} ${px(28)} rgba(0,0,0,.28);
        font:${cap.weight} ${px(cap.size)}/1.3 ${font};letter-spacing:${cap.tracking};color:${cap.color};
        -webkit-font-smoothing:antialiased;white-space:nowrap">
        ${cap.accent ? `<span style="width:${px(7)};height:${px(7)};border-radius:50%;background:${cap.accent};flex:none"></span>` : ""}
        <span>${esc(text)}</span></div></body></html>`);
    await page.evaluate(() => document.fonts.ready);
    const png = await page.locator("#c").screenshot({ omitBackground: true });
    const meta = await sharp(png).metadata();
    out.captions.set(text, { png, width: meta.width, height: meta.height });
  }

  if (L.frame !== "none") {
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
  }
  await browser.close();
  return out;
}

// Zoom state at time t: each zoom event eases from the state at its start to its target.
function zoomAt(zooms, t, viewport) {
  let cur = { scale: 1, cx: viewport.width / 2, cy: viewport.height / 2 };
  for (const z of zooms) {
    if (t < z.t) break;
    const p = ease((t - z.t) / (z.ms / 1000));
    const to = { scale: z.scale, cx: z.cx, cy: z.cy };
    cur = p >= 1 ? to : {
      scale: cur.scale + (to.scale - cur.scale) * p,
      cx: cur.cx + (to.cx - cur.cx) * p,
      cy: cur.cy + (to.cy - cur.cy) * p,
    };
  }
  return cur;
}

// Caption at time t with its fade (0..1) — fades in rising slightly, fades out in place.
function captionAt(captions, t, fadeIn, fadeOut) {
  for (const c of captions) {
    const end = c.end ?? Infinity;
    if (t >= c.start && t < end) {
      const a = Math.min(ease((t - c.start) / fadeIn), ease((end - t) / fadeOut));
      const rise = 1 - ease((t - c.start) / fadeIn);
      return { text: c.text, alpha: a, rise };
    }
  }
  return null;
}

export async function compose({ workDir, cfg, site, log = console.log }) {
  const frames = JSON.parse(await readFile(path.join(workDir, "frames.json"), "utf8"));
  const tl = JSON.parse(await readFile(path.join(workDir, "timeline.json"), "utf8"));
  const { viewport } = tl;
  const style = cfg.style;
  const fps = cfg.fps;
  const L = layout(style, viewport);
  const assets = await renderAssets({ L, style, captions: tl.captions, site });

  const first = await sharp(path.join(workDir, "frames", frames[0].file)).metadata();
  const srcW = first.width, srcH = first.height;
  const pxPerCss = srcW / viewport.width;
  if (L.cw > srcW * 1.01) log(`  ⚠ output content (${L.cw}px) is wider than the capture (${srcW}px); raise scale`);

  const fadeOutMs = cfg.loopFade ?? 0;
  const total = Math.max(1, Math.round(tl.duration * fps));
  const master = path.join(workDir, "master.mkv");
  const ff = spawn(ffmpegPath, [
    "-y", "-loglevel", "error",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${L.W}x${L.H}`, "-r", String(fps), "-i", "pipe:0",
    "-c:v", "libx264rgb", "-preset", "ultrafast", "-qp", "0", master,
  ], { stdio: ["pipe", "inherit", "inherit"] });
  const ffDone = new Promise((res, rej) => ff.on("close", (code) => (code ? rej(new Error(`ffmpeg exited ${code}`)) : res())));
  const write = (buf) => new Promise((res) => (ff.stdin.write(buf) ? res() : ff.stdin.once("drain", res)));

  const capCache = new Map();
  async function captionPng(text, alpha) {
    const level = Math.round(alpha * 20) / 20;
    const key = `${text}|${level}`;
    if (!capCache.has(key)) {
      const c = assets.captions.get(text);
      capCache.set(key, level >= 1 ? c.png
        : await sharp(c.png).ensureAlpha().linear([1, 1, 1, level], [0, 0, 0, 0]).png().toBuffer());
    }
    return capCache.get(key);
  }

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
    if (cap && cap.alpha > 0.01) {
      const c = assets.captions.get(cap.text);
      layers.push({
        input: await captionPng(cap.text, cap.alpha),
        left: Math.round((L.cw - c.width) / 2),
        top: Math.round(L.ch - c.height - L.ch * style.caption.bottom + cap.rise * 10 * L.k),
      });
    }
    if (L.frame === "none") {
      if (layers.length) img = sharp(await img.raw().toBuffer(), { raw: { width: L.cw, height: L.ch, channels: 3 } }).composite(layers);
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
  let fi = 0, lastKey = null, lastBuf = null, firstBuf = null;
  const started = Date.now();
  for (let i = 0; i < total; i++) {
    const t = i / fps;
    while (fi + 1 < times.length && times[fi + 1] <= t) fi++;
    const z = zoomAt(tl.zooms, t, viewport);
    const cap = captionAt(tl.captions, t, style.caption.fadeIn / 1000, style.caption.fadeOut / 1000);
    const key = `${fi}|${z.scale.toFixed(4)}|${z.cx.toFixed(2)}|${z.cy.toFixed(2)}|${cap ? `${cap.text}|${cap.alpha.toFixed(2)}|${cap.rise.toFixed(2)}` : ""}`;
    let buf = key === lastKey ? lastBuf : await render(frames[fi].file, z, cap);
    lastKey = key;
    lastBuf = buf;
    if (i === 0) firstBuf = buf;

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

  // Boomerang: play the clip forward, then backward to its opening frame, so it loops
  // with no cut or crossfade. The turnaround frame isn't shown twice.
  let duration = tl.duration;
  if (cfg.boomerang) {
    const fwd = path.join(workDir, "forward.mkv");
    await rename(master, fwd);
    await new Promise((res, rej) => {
      const p = spawn(ffmpegPath, ["-y", "-loglevel", "error", "-i", fwd, "-filter_complex",
        "[0:v]split[a][b];[b]reverse,trim=start_frame=1,setpts=PTS-STARTPTS[r];[a][r]concat=n=2:v=1[v]",
        "-map", "[v]", "-c:v", "libx264rgb", "-preset", "ultrafast", "-qp", "0", master], { stdio: ["ignore", "inherit", "inherit"] });
      p.on("close", (code) => (code ? rej(new Error(`ffmpeg (boomerang) exited ${code}`)) : res()));
    });
    duration = (total * 2 - 1) / fps;
  }
  log(`  composed ${total} frames (${tl.duration.toFixed(1)}s @ ${fps}fps, ${L.W}x${L.H}, frame=${L.frame}${cfg.boomerang ? `, boomerang → ${duration.toFixed(1)}s` : ""}) in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  return { master, width: L.W, height: L.H, duration };
}
