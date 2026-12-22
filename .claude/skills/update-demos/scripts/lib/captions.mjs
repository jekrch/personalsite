// Captions for compose.mjs: their motion over time and how each moment is drawn.
//
// Look (style.caption, sizes in CSS px at the 1280-wide viewport): a near-square block of
// translucent teal glass (the video behind it blurred, then a tint), white Helvetica, a small
// diamond marker like the personal site's section headings, and a thin outline `frame` offset
// behind the block, the site's layered-frames motif.
//
// Motion: a caption enters by rising into place on an expo ease-out, its text a beat behind and
// its frame sliding out last. When one caption follows straight on from another, the block stays
// and morphs: its width eases to the new line while the old text lifts out and the new one rises
// in. A caption with nothing after it fades and settles out.
//
// Each distinct moment is drawn once with HTML/CSS in Chromium (real fonts, shadows) and cached.

import sharp from "sharp";
import { chromium } from "playwright";

const clamp01 = (p) => Math.max(0, Math.min(1, p));
const expoOut = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));
const easeIn = (p) => clamp01(p) ** 3;
const smooth = (p) => { p = clamp01(p); return p * p * (3 - 2 * p); };
const easeInOut = (p) => { p = clamp01(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
const lerp = (a, b, t) => a + (b - a) * t;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Captions closer than this (s) count as back to back and morph instead of leaving and entering.
const ADJACENT = 0.12;

export async function createCaptioner({ L, cap, captions, log }) {
  if (!captions.length) return null;
  const k = L.cw / 1280; // sizes are for a 1280-wide frame, whatever viewport was recorded
  const px = (n) => n * k;
  const motion = {
    enter: (cap.enter ?? cap.fadeIn ?? 460) / 1000,
    exit: (cap.exit ?? cap.fadeOut ?? 280) / 1000,
    morph: (cap.morph ?? 560) / 1000,
  };
  const rise = px(cap.rise ?? 8);
  const off = cap.frame ? px(cap.frame.offset) : 0;
  const pad = Math.ceil(px(44)); // room around the block for its shadow and frame
  const radius = px(cap.radius);
  const glassBlur = cap.glass ? px(cap.glass.blur ?? 16) : 0;

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: L.W, height: L.H }, deviceScaleFactor: 1 });
  const markers = {
    diamond: `<span class="m" style="width:${px(6)}px;height:${px(6)}px;margin:0 ${px(1)}px;background:${cap.accent ?? "currentColor"};transform:rotate(45deg)"></span>`,
    dot: `<span class="m" style="width:${px(7)}px;height:${px(7)}px;border-radius:50%;background:${cap.accent ?? "currentColor"}"></span>`,
  };
  const marker = markers[cap.marker ?? (cap.accent ? "dot" : "")] ?? "";
  const inner = (text) => `${marker}<span>${esc(text)}</span>`;
  await page.setContent(`<!doctype html><html><head><style>
    body { margin: 0; background: transparent; }
    #w { position: relative; }
    .t { position: absolute; top: 50%; left: 50%; box-sizing: border-box; display: flex; align-items: center;
      justify-content: center; gap: ${px(10)}px; padding: ${px(cap.padY)}px ${px(cap.padX)}px;
      font: ${cap.weight} ${px(cap.size)}px/1.3 ${cap.font}; letter-spacing: ${cap.tracking}; color: ${cap.color};
      -webkit-font-smoothing: antialiased; white-space: nowrap;
      text-shadow: ${cap.textShadow ?? `0 ${px(1)}px ${px(2)}px rgba(0,0,0,.25)`}; }
    .t.wrap { white-space: normal; text-wrap: balance; text-align: center; }
    .m { flex: none; }
  </style></head><body><div id="w"></div></body></html>`);
  await page.evaluate(() => document.fonts.ready);

  // Natural size of each caption's block; one too wide for 86% of the frame wraps onto balanced
  // lines (and gets flagged, since short captions read better).
  const size = new Map();
  for (const text of new Set(captions.map((c) => c.text))) {
    const m = await page.evaluate(({ html, max }) => {
      const w = document.getElementById("w");
      w.innerHTML = `<div class="t" id="probe" style="position:static;display:inline-flex;max-width:${max}px">${html}</div>`;
      const el = document.getElementById("probe");
      const wrapped = el.scrollWidth > el.clientWidth + 1;
      if (wrapped) el.classList.add("wrap");
      const r = el.getBoundingClientRect();
      return { w: Math.ceil(r.width), h: Math.ceil(r.height), wrapped };
    }, { html: inner(text), max: Math.floor(L.cw * 0.86) });
    if (m.wrapped) log(`  ⚠ caption wraps at this width, shorten it: "${text}"`);
    size.set(text, m);
  }

  // Caption state at time t: block opacity `a`, vertical offset `dy` (px, down is positive),
  // frame slide `frame` (0..1), block size, and its text layers.
  function stateAt(t) {
    for (let i = 0; i < captions.length; i++) {
      const c = captions[i];
      const end = c.end ?? Infinity;
      if (t < c.start || t >= end) continue;
      const prev = captions[i - 1], next = captions[i + 1];
      const fromPrev = prev && prev.end != null && Math.abs(c.start - prev.end) < ADJACENT;
      const intoNext = next && Number.isFinite(end) && Math.abs(next.start - end) < ADJACENT;
      const since = t - c.start;
      const me = size.get(c.text);
      const s = { a: 1, dy: 0, frame: 1, w: me.w, h: me.h, layers: [{ text: c.text, op: 1, dy: 0 }] };

      if (fromPrev && since < motion.morph) {
        const m = since / motion.morph, pv = size.get(prev.text), e = easeInOut(m);
        s.w = lerp(pv.w, me.w, e);
        s.h = lerp(pv.h, me.h, e);
        const out = clamp01(m / 0.45), inn = clamp01((m - 0.3) / 0.7);
        s.layers = [
          { text: prev.text, op: 1 - smooth(out), dy: -rise * 0.9 * easeIn(out) },
          { text: c.text, op: smooth(inn), dy: rise * 0.9 * (1 - expoOut(inn)) },
        ];
      } else if (!fromPrev && since < motion.enter * 1.6) {
        const p = since / motion.enter;
        s.a = expoOut(p);
        s.dy = rise * (1 - expoOut(p));
        const tp = clamp01((since - 0.06) / motion.enter);
        s.layers[0].op = expoOut(tp);
        s.layers[0].dy = rise * 0.6 * (1 - expoOut(tp));
        s.frame = expoOut(clamp01((since - 0.14) / motion.enter));
      }
      if (!intoNext && end - t < motion.exit) {
        const g = smooth((end - t) / motion.exit);
        s.a *= g;
        s.dy += rise * 0.5 * (1 - g);
        s.frame *= g;
      }
      return s.a > 0.005 ? s : null;
    }
    return null;
  }

  const q = (n, step) => Math.round(n / step) * step;
  const keyOf = (s) => [q(s.a, 0.01), q(s.w, 0.5), q(s.h, 0.5), q(s.frame, 0.02),
    ...s.layers.map((l) => `${l.text}:${q(l.op, 0.01)}:${q(l.dy, 0.25)}`)].join("|");

  const cache = new Map();
  async function draw(s) {
    const key = keyOf(s);
    if (cache.has(key)) return cache.get(key);
    const fo = off * s.frame;
    // The frame sits behind translucent glass, so clip it to the L-shaped strip that sticks out
    // past the block's lower right; otherwise it shows through as a second border.
    const { w, h } = s;
    const clip = `polygon(${w - fo}px 0, ${w}px 0, ${w}px ${h}px, 0 ${h}px, 0 ${h - fo}px, ${w - fo}px ${h - fo}px)`;
    const html = `
      ${cap.frame && fo > 0.3 ? `<div style="position:absolute;left:${pad + fo}px;top:${pad + fo}px;width:${w}px;height:${h}px;
        box-sizing:border-box;border:${px(cap.frame.width ?? 1)}px solid ${cap.frame.color};border-radius:${radius}px;
        clip-path:${clip}"></div>` : ""}
      <div style="position:absolute;left:${pad}px;top:${pad}px;width:${s.w}px;height:${s.h}px;border-radius:${radius}px;
        overflow:hidden;background:${cap.background};
        box-shadow:${cap.border ? `inset 0 0 0 ${px(1)}px ${cap.border},` : ""}0 ${px(12)}px ${px(32)}px rgba(0,0,0,.28)">
        ${s.layers.map((l) => {
          const sz = size.get(l.text);
          return `<div class="t${sz.wrapped ? " wrap" : ""}" style="width:${sz.w}px;height:${sz.h}px;opacity:${l.op};
            transform:translate(-50%, calc(-50% + ${l.dy}px))">${inner(l.text)}</div>`;
        }).join("")}
      </div>`;
    await page.evaluate(({ html, w, h, a }) => {
      const el = document.getElementById("w");
      el.style.cssText = `width:${w}px;height:${h}px;opacity:${a}`;
      el.innerHTML = html;
    }, { html, w: Math.ceil(s.w + off + pad * 2), h: Math.ceil(s.h + off + pad * 2), a: s.a });
    const png = await page.locator("#w").screenshot({ omitBackground: true });
    cache.set(key, png);
    return png;
  }

  // Composite layers for one output frame: the blurred video behind the block (the glass), then
  // the block itself. `base` is the frame at content size, raw RGB.
  async function layers(s, base) {
    const bx = Math.round((L.cw - s.w) / 2);
    const by = Math.round(L.ch - s.h - L.ch * cap.bottom + s.dy);
    const out = [];
    if (glassBlur > 0) {
      const w = Math.round(s.w), h = Math.round(s.h), m = Math.ceil(glassBlur * 2.5);
      const x0 = Math.max(0, bx - m), y0 = Math.max(0, by - m);
      const x1 = Math.min(L.cw, bx + w + m), y1 = Math.min(L.ch, by + h + m);
      const glass = await sharp(base, { raw: { width: L.cw, height: L.ch, channels: 3 } })
        .extract({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 })
        .blur(glassBlur)
        .extract({ left: bx - x0, top: by - y0, width: Math.min(w, x1 - bx), height: Math.min(h, y1 - by) })
        .ensureAlpha(clamp01(s.a))
        .raw().toBuffer({ resolveWithObject: true });
      out.push({ input: glass.data, raw: glass.info, left: bx, top: by });
    }
    out.push({ input: await draw(s), left: bx - pad, top: by - pad });
    return out;
  }

  return { stateAt, keyOf, layers, close: () => browser.close() };
}
