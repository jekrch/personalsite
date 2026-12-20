// Runs a demo's declarative steps against a page: eased cursor moves, clicks, typing, scrolls,
// captions and zooms. Times are in *page* milliseconds (the dilated clock), so a step reads the
// same in demos.json whatever timeScale the recording used.
//
// Captions and zooms aren't drawn in the page; they go into a timeline that compose.mjs renders
// afterwards, which keeps captions sharp and unzoomed and lets them be restyled without re-recording.

export class Director {
  constructor({ page, cdp, cfg, rate, log = () => {} }) {
    Object.assign(this, { page, cdp, cfg, rate, log });
    this.t0 = null; // epoch seconds when the timeline starts
    this.captions = [];
    this.zooms = [];
    this.zoom = { scale: 1, cx: cfg.viewport.width / 2, cy: cfg.viewport.height / 2 };
  }

  // Page-time seconds since the timeline started.
  now() {
    return this.t0 == null ? 0 : (Date.now() / 1000 - this.t0) * this.rate;
  }

  sleep(ms) {
    return ms > 0 ? this.page.waitForTimeout(ms / this.rate) : Promise.resolve();
  }

  async setRate(rate) {
    await this.page.evaluate((r) => window.__demo.setRate(r), rate);
    await this.cdp.send("Animation.setPlaybackRate", { playbackRate: rate });
  }

  // Put the real pointer where the drawn cursor is (setup steps leave it wherever they clicked).
  async syncPointer() {
    const pos = await this.page.evaluate(() => window.__demo.pos);
    await this.page.mouse.move(pos.x, pos.y);
  }

  // Run a scroll with hover off, then let the pointer settle once where it rests.
  async withoutHover(fn) {
    if (this.keepHover) return fn();
    await this.page.evaluate(() => window.__demo.suppressHover(true));
    try {
      return await fn();
    } finally {
      await this.page.evaluate(() => window.__demo.suppressHover(false));
      await this.syncPointer();
    }
  }

  async begin() {
    await this.syncPointer();
    await this.setRate(this.rate);
    this.t0 = Date.now() / 1000;
    await this.page.evaluate(() => window.__demo.show(350));
    await this.sleep(this.cfg.leadIn);
  }

  async end() {
    this.caption(null);
    await this.sleep(this.cfg.tail);
    const duration = this.now();
    await this.setRate(1);
    return {
      duration,
      captions: this.captions,
      zooms: this.zooms,
      viewport: this.cfg.viewport,
      scale: this.cfg.scale,
    };
  }

  caption(text) {
    const t = this.now();
    const open = this.captions.at(-1);
    if (open && open.end == null) {
      if (open.text === text) return;
      open.end = t;
    }
    if (text) this.captions.push({ text, start: t, end: null });
  }

  setZoom(scale, cx, cy) {
    const { width, height } = this.cfg.viewport;
    cx ??= width / 2;
    cy ??= height / 2;
    this.zoom = { scale, cx, cy };
    this.zooms.push({ t: this.now(), scale, cx, cy, ms: this.cfg.zoomMs });
  }

  // While zoomed, pan when the next target falls outside the visible window.
  follow(x, y) {
    const { scale, cx, cy } = this.zoom;
    if (scale <= 1) return;
    const { width, height } = this.cfg.viewport;
    const hw = width / scale / 2, hh = height / scale / 2, m = 0.15;
    if (Math.abs(x - cx) > hw * (1 - m) || Math.abs(y - cy) > hh * (1 - m)) this.setZoom(scale, x, y);
  }

  async locate(selector) {
    const loc = this.page.locator(selector).first();
    await loc.waitFor({ state: "visible", timeout: 15000 });
    return loc;
  }

  // Scroll the element into view if needed, then return its point in viewport CSS px.
  async target(selector, { block = "nearest", offset = [0.5, 0.5], scrollMs = 900 } = {}) {
    const loc = await this.locate(selector);
    const inView = await loc.evaluate((el, block) => {
      if (block !== "nearest") return false;
      const r = el.getBoundingClientRect();
      return r.top >= 24 && r.bottom <= innerHeight - 24;
    }, block);
    if (!inView) {
      await this.withoutHover(() =>
        loc.evaluate((el, a) => window.__demo.reveal(el, a.ms, a.block), { ms: scrollMs, block }));
    }
    const b = await loc.boundingBox();
    if (!b) throw new Error(`${selector} has no box`);
    return { loc, x: b.x + b.width * offset[0], y: b.y + b.height * offset[1], box: b };
  }

  async moveTo(x, y, ms) {
    const pos = await this.page.evaluate(() => window.__demo.pos);
    const dist = Math.hypot(x - pos.x, y - pos.y);
    ms ??= Math.round(Math.min(1100, Math.max(450, 380 + dist * 0.55)));
    await this.page.evaluate((a) => window.__demo.moveTo(a.x, a.y, a.ms), { x, y, ms });
    await this.page.mouse.move(x, y); // real hover state arrives with the drawn cursor
  }

  // "fit" frames the element's box with some padding (capped at `max`); a number zooms to that scale.
  zoomScale(zoom, box, step = {}) {
    if (zoom !== "fit") return zoom;
    const { width, height } = this.cfg.viewport;
    const pad = step.pad ?? 32;
    return Math.max(1, Math.min(step.max ?? 2, width / (box.width + pad * 2), height / (box.height + pad * 2)));
  }

  async pointAt(step, selector) {
    const t = await this.target(selector, step);
    if (step.zoom) this.setZoom(this.zoomScale(step.zoom, t.box, step), t.x, t.y);
    else this.follow(t.x, t.y);
    await this.moveTo(t.x, t.y, step.moveMs);
    return t;
  }

  // Press where the pointer already is (pointAt/moveTo put it there).
  async click() {
    await this.page.evaluate(() => window.__demo.press());
    await this.sleep(70);
    await this.page.mouse.down();
    await this.sleep(60);
    await this.page.mouse.up();
  }

  // Resolve a point: a selector (its box, aimed by `offset`), or [x, y] in viewport px.
  async point(where, step = {}) {
    if (Array.isArray(where)) return { x: where[0], y: where[1] };
    const t = await this.target(where, step);
    return { x: t.x, y: t.y };
  }

  // Press, glide, release, with real pointer moves at every frame so the page sees a drag.
  async drag(s) {
    const from = await this.point(s.drag, s);
    const to = Array.isArray(s.to) && s.by === undefined ? { x: s.to[0], y: s.to[1] }
      : s.by ? { x: from.x + s.by[0], y: from.y + s.by[1] }
      : await this.point(s.to, { offset: s.toOffset });
    this.follow(from.x, from.y);
    await this.moveTo(from.x, from.y, s.moveMs);
    await this.page.evaluate(() => window.__demo.hold(true));
    await this.page.mouse.down();
    await this.sleep(120);
    const ms = s.duration ?? 1500;
    const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
    const realMs = ms / this.rate;
    const t0 = Date.now();
    for (;;) {
      const p = Math.min(1, (Date.now() - t0) / realMs);
      const e = s.linear ? p : ease(p);
      const x = from.x + (to.x - from.x) * e, y = from.y + (to.y - from.y) * e;
      await this.page.evaluate((a) => window.__demo.place(a.x, a.y), { x, y });
      await this.page.mouse.move(x, y);
      if (p >= 1) break;
      await this.page.waitForTimeout(8);
    }
    await this.sleep(80);
    await this.page.mouse.up();
    await this.page.evaluate(() => window.__demo.hold(false));
  }

  // Scroll-wheel ticks spread over `duration` (zooming maps and globes). by < 0 zooms in on most.
  async wheel(s) {
    if (s.wheel !== true) {
      const p = await this.point(s.wheel, s);
      this.follow(p.x, p.y);
      await this.moveTo(p.x, p.y, s.moveMs);
    }
    // Paced by the clock rather than a fixed tick count: a busy page (WebGL) can take tens of ms
    // to take each event, so the total delta is spread over `duration` however many ticks fit.
    const ms = s.duration ?? 1500, realMs = ms / this.rate, total = s.by;
    const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
    const t0 = Date.now();
    let sent = 0;
    for (;;) {
      const p = Math.min(1, (Date.now() - t0) / realMs);
      const want = Math.round(total * ease(p));
      if (want !== sent) {
        await this.page.mouse.wheel(0, want - sent);
        sent = want;
      }
      if (p >= 1) break;
      await this.page.waitForTimeout(30);
    }
  }

  // `phase` names the list in errors ("setup step 2" vs "step 2").
  async run(steps, phase = "step") {
    for (const [i, step] of steps.entries()) {
      const label = describe(step);
      const started = this.now();
      try {
        await this.step(step);
        this.log(`    ${String(i + 1).padStart(2)}. ${label}  @${started.toFixed(1)}s`);
      } catch (err) {
        throw new Error(`${phase} ${i + 1} (${label}): ${err.message.split("\n")[0]}`);
      }
    }
  }

  async step(s) {
    if (s.caption !== undefined) this.caption(s.caption);
    let pause = s.wait ?? this.cfg.pace;

    if (s.click) {
      const t = await this.pointAt(s, s.click);
      await this.sleep(s.dwell ?? 120);
      await this.click();
    } else if (s.hover) {
      await this.pointAt(s, s.hover);
    } else if (s.type !== undefined) {
      if (s.into) {
        await this.pointAt(s, s.into);
        await this.sleep(100);
        await this.click();
        await this.sleep(250);
      }
      if (s.clear) await this.page.keyboard.press("Control+A").then(() => this.page.keyboard.press("Backspace"));
      const delay = s.delay ?? 65;
      for (const ch of s.type) {
        await this.page.keyboard.type(ch);
        await this.sleep(delay * (0.55 + Math.random() * 0.9));
      }
    } else if (s.drag !== undefined) {
      await this.drag(s);
    } else if (s.wheel !== undefined) {
      await this.wheel(s);
    } else if (s.press) {
      await this.page.keyboard.press(s.press);
    } else if (s.select) {
      const t = await this.pointAt(s, s.select);
      await this.click();
      await t.loc.selectOption(s.value);
    } else if (s.scroll !== undefined) {
      await this.scroll(s);
    } else if (s.goto) {
      const url = new URL(s.goto, this.page.url()).toString();
      await this.page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
      await this.setRate(this.rate); // CSS playback rate resets on a new document
    } else if (s.zoom !== undefined) {
      let cx, cy, scale = s.zoom;
      if (s.on) {
        const t = await this.target(s.on, s);
        ({ x: cx, y: cy } = t);
        scale = this.zoomScale(s.zoom, t.box, s);
      } else if (s.at) [cx, cy] = s.at;
      if (scale === "fit") throw new Error('zoom "fit" needs `on`');
      this.setZoom(scale, cx, cy);
      pause = s.wait ?? this.cfg.zoomMs;
    } else if (s.cursor === "hide" || s.cursor === "show") {
      await this.page.evaluate((v) => (v === "hide" ? window.__demo.hide() : window.__demo.show()), s.cursor);
    } else if (s.eval) {
      await this.page.evaluate(s.eval);
    } else if (s.caption === undefined && s.wait === undefined && !s.waitFor && !s.waitForHidden && !s.assert) {
      throw new Error(`unknown step ${JSON.stringify(s)}`);
    }

    if (s.waitFor) await this.page.locator(s.waitFor).first().waitFor({ timeout: 20000 });
    if (s.waitForHidden) await this.page.locator(s.waitForHidden).first().waitFor({ state: "hidden", timeout: 20000 });
    if (s.assert) {
      const ok = await this.page.evaluate(s.assert);
      if (!ok) throw new Error(`assert failed: ${s.assert}`);
    }
    await this.sleep(pause);
  }

  async scroll(s) {
    this.keepHover = !!s.keepHover;
    try {
      await this.withoutHover(() => this.scrollNow(s));
    } finally {
      this.keepHover = false;
    }
  }

  async scrollNow(s) {
    const ms = s.duration ?? 1200;
    const container = s.within ?? null;
    if (typeof s.scroll === "string") {
      const loc = await this.page.locator(s.scroll).first();
      await loc.waitFor({ state: "attached", timeout: 15000 });
      await loc.evaluate((el, a) => window.__demo.reveal(el, a.ms, a.block, a.offset),
        { ms, block: s.block ?? "start", offset: s.offset ?? 0 });
      return;
    }
    const by = typeof s.scroll === "object" ? s.scroll.by : null;
    await this.page.evaluate(async (a) => {
      const c = a.container ? document.querySelector(a.container) : null;
      if (a.by != null) await window.__demo.scrollBy(c, a.by, a.ms);
      else await window.__demo.scrollTo(c, a.to, a.ms);
    }, { container, by, to: by == null ? s.scroll : null, ms });
  }
}

function describe(s) {
  const bits = [];
  for (const k of ["click", "hover", "drag", "wheel", "type", "press", "select", "scroll", "goto", "zoom", "cursor", "eval"]) {
    if (s[k] !== undefined) {
      const v = typeof s[k] === "string" ? s[k] : JSON.stringify(s[k]);
      bits.push(`${k} ${v.length > 60 ? v.slice(0, 57) + "…" : v}`);
      break;
    }
  }
  if (s.caption !== undefined) bits.push(`caption ${JSON.stringify(s.caption)}`);
  if (!bits.length && s.wait !== undefined) bits.push(`hold ${s.wait}ms`);
  if (s.waitFor) bits.push(`waitFor ${s.waitFor}`);
  return bits.join(" · ") || "step";
}
