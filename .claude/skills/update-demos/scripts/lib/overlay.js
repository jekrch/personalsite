// Runs inside the page (via context.addInitScript) before any page script.
// Serialized with Function.prototype.toString, so it must be self-contained.
//
// It provides two things:
//  1. A dilated clock. While recording, page time runs at `rate` (e.g. 0.4×) so the slow
//     full-resolution screencast still catches ~30 frames per *page* second. performance.now,
//     Date.now, requestAnimationFrame timestamps and timer delays are all scaled; CSS and Web
//     Animations are slowed separately over CDP (Animation.setPlaybackRate).
//  2. A drawn cursor, click ripple and eased scrolling, exposed as window.__demo for the director.

export function demoOverlay(opts) {
  if (window.__demo) return;

  // ---- dilated clock ---------------------------------------------------------------------
  const realNow = performance.now.bind(performance);
  const realDateNow = Date.now.bind(Date);
  const realSetTimeout = window.setTimeout.bind(window);
  const realSetInterval = window.setInterval.bind(window);
  const realRaf = window.requestAnimationFrame.bind(window);
  const epochAtZero = realDateNow() - realNow();

  let rate = Number(sessionStorage.getItem("__demoRate")) || 1;
  // virtual = vBase + (real - rBase) * rate; rebased whenever the rate changes so time stays continuous
  let rBase = realNow(), vBase = rBase;
  const vNow = () => vBase + (realNow() - rBase) * rate;

  performance.now = vNow;
  Date.now = () => Math.round(epochAtZero + vNow());
  // rAF callbacks get the dilated performance.now(), not the native timestamp: CDP's
  // Animation.setPlaybackRate also slows Chrome's rAF timestamps, so converting those would
  // put them on a different clock from performance.now(). Libraries that compare the two
  // (recharts' draw-in: `now - startTime`) then never see time pass.
  window.requestAnimationFrame = (cb) => realRaf(() => cb(vNow()));
  window.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, (Number(ms) || 0) / rate, ...args);
  window.setInterval = (fn, ms, ...args) => realSetInterval(fn, (Number(ms) || 0) / rate, ...args);

  function setRate(r) {
    vBase = vNow();
    rBase = realNow();
    rate = r;
    sessionStorage.setItem("__demoRate", String(r));
  }

  // ---- cursor ----------------------------------------------------------------------------
  const C = opts.cursor ?? {};
  const size = C.size ?? 26;
  const saved = JSON.parse(sessionStorage.getItem("__demoCursor") || "null");
  let x = saved?.x ?? innerWidth * (C.start?.[0] ?? 0.62);
  let y = saved?.y ?? innerHeight * (C.start?.[1] ?? 0.7);
  let visible = saved?.visible ?? false;
  let layer, cursorEl, arrow;

  // Tip of the arrow sits at (3, 2) in the 24×24 viewBox.
  const TIP = [3, 2];
  const ARROW = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">
    <path d="M3 2 L3 19.5 L7.6 15.3 L10.6 22 L13.9 20.6 L10.9 14 L17.2 14 Z"
      fill="${C.fill ?? "#0b0b0d"}" stroke="${C.stroke ?? "#ffffff"}" stroke-width="1.6" stroke-linejoin="round"/>
  </svg>`;

  function mount() {
    if (layer?.isConnected) return;
    layer = document.createElement("div");
    layer.id = "__demo-layer";
    // A manual popover lives in the top layer, above modal <dialog>s and any z-index.
    const usePopover = typeof layer.showPopover === "function";
    if (usePopover) layer.setAttribute("popover", "manual");
    layer.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;margin:0;padding:0;border:0;" +
      "background:transparent;overflow:visible;pointer-events:none;z-index:2147483647;display:block;";
    cursorEl = document.createElement("div");
    cursorEl.style.cssText = `position:absolute;left:0;top:0;width:${size}px;height:${size}px;` +
      "will-change:transform;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35)) drop-shadow(0 0 1px rgba(0,0,0,.4));";
    arrow = document.createElement("div");
    arrow.style.cssText = `width:100%;height:100%;transform-origin:${(TIP[0] / 24) * 100}% ${(TIP[1] / 24) * 100}%;`;
    arrow.innerHTML = ARROW;
    cursorEl.appendChild(arrow);
    layer.appendChild(cursorEl);
    document.documentElement.appendChild(layer);
    if (usePopover) layer.showPopover();
    render();
  }

  // Re-raise above anything that entered the top layer since (dialogs, other popovers).
  function raise() {
    mount();
    if (layer.matches?.(":popover-open")) {
      layer.hidePopover();
      layer.showPopover();
    }
  }

  function render() {
    if (!cursorEl) return;
    const k = size / 24;
    cursorEl.style.transform = `translate(${x - TIP[0] * k}px, ${y - TIP[1] * k}px)`;
    cursorEl.style.opacity = visible ? "1" : "0";
  }

  function persist() {
    sessionStorage.setItem("__demoCursor", JSON.stringify({ x, y, visible }));
  }

  const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const frame = () => new Promise((r) => realRaf(r));

  async function tween(ms, fn) {
    const t0 = vNow();
    for (;;) {
      const p = ms > 0 ? Math.min(1, (vNow() - t0) / ms) : 1;
      fn(ease(p), p);
      if (p >= 1) return;
      await frame();
    }
  }

  // Glide along a gentle arc (quadratic Bézier bowed sideways), eased in and out.
  async function moveTo(tx, ty, ms) {
    raise();
    const sx = x, sy = y, dx = tx - sx, dy = ty - sy;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return;
    const bend = Math.min(70, dist * 0.12) * (dx >= 0 ? 1 : -1);
    const qx = sx + dx / 2 - (dy / dist) * bend, qy = sy + dy / 2 + (dx / dist) * bend;
    await tween(ms, (e) => {
      const u = 1 - e;
      x = u * u * sx + 2 * u * e * qx + e * e * tx;
      y = u * u * sy + 2 * u * e * qy + e * e * ty;
      render();
    });
    persist();
  }

  // Press: the arrow dips and a soft ring spreads from the tip. Web Animations run on the
  // document timeline, so CDP's playback rate dilates them along with everything else.
  function press() {
    raise();
    arrow.animate([{ transform: "scale(1)" }, { transform: "scale(.82)" }, { transform: "scale(1)" }],
      { duration: 260, easing: "ease-out" });
    const ring = document.createElement("div");
    const r = C.ring ?? 22;
    ring.style.cssText = `position:absolute;left:${x - r}px;top:${y - r}px;width:${r * 2}px;height:${r * 2}px;` +
      `border-radius:50%;background:${C.ringColor ?? "rgba(255,255,255,.35)"};` +
      "box-shadow:0 0 0 1.5px rgba(255,255,255,.55);pointer-events:none;";
    layer.insertBefore(ring, cursorEl);
    ring.animate([{ transform: "scale(.2)", opacity: 0.9 }, { transform: "scale(1)", opacity: 0 }],
      { duration: 520, easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = () => ring.remove();
  }

  // Jump the cursor (drags step it from Node so real pointer events stay in lockstep).
  function place(nx, ny) {
    x = nx; y = ny;
    render();
    persist();
  }

  // Hold the press for a drag: the arrow stays dipped until released.
  function hold(down) {
    raise();
    arrow.animate([{ transform: down ? "scale(1)" : "scale(.86)" }, { transform: down ? "scale(.86)" : "scale(1)" }],
      { duration: 140, easing: "ease-out", fill: "forwards" });
  }

  async function show(ms = 300) {
    mount();
    visible = true;
    cursorEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms });
    render();
    persist();
  }

  async function hide(ms = 300) {
    mount();
    visible = false;
    cursorEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms });
    render();
    persist();
  }

  // ---- scrolling -------------------------------------------------------------------------
  function scrollParent(el) {
    for (let p = el?.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll|overlay)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
    }
    return null; // the window
  }

  // Eased scroll of `container` (null = window) to `top`. Inline scroll-behavior is forced to
  // auto so a site-wide `scroll-behavior: smooth` doesn't fight the tween.
  async function scrollTo(container, top, ms) {
    const target = container ?? document.scrollingElement;
    const prev = target.style.scrollBehavior;
    target.style.scrollBehavior = "auto";
    const max = target.scrollHeight - (container ? target.clientHeight : innerHeight);
    const from = target.scrollTop, to = Math.max(0, Math.min(max, top));
    await tween(Math.abs(to - from) < 2 ? 0 : ms, (e) => { target.scrollTop = from + (to - from) * e; });
    target.style.scrollBehavior = prev;
  }

  // Scroll `el` into view: block = start | center | end | nearest (nearest skips if visible).
  async function reveal(el, ms, block = "center", offset = 0) {
    const container = scrollParent(el);
    const r = el.getBoundingClientRect();
    const view = container ? container.getBoundingClientRect() : { top: 0, bottom: innerHeight, height: innerHeight };
    const margin = 24;
    if (block === "nearest") {
      if (r.top >= view.top + margin && r.bottom <= view.bottom - margin) return;
      block = r.height > view.height - margin * 2 ? "start" : "center";
    }
    const cur = container ? container.scrollTop : scrollY;
    const rel = r.top - view.top;
    let top = block === "start" ? cur + rel - margin
      : block === "end" ? cur + rel + r.height - view.height + margin
      : cur + rel + r.height / 2 - view.height / 2;
    await scrollTo(container, top + offset, ms);
  }

  // While the page scrolls under a resting pointer, hover effects (chart tooltips, card lifts)
  // flicker across whatever passes beneath it. Scrolls switch pointer events off and the
  // director re-syncs the pointer afterwards, so only the final hover state shows.
  function suppressHover(on) {
    let style = document.getElementById("__demo-nohover");
    if (on && !style) {
      style = document.createElement("style");
      style.id = "__demo-nohover";
      style.textContent = "html,html *{pointer-events:none!important}";
      (document.head ?? document.documentElement).appendChild(style);
    } else if (!on && style) {
      style.remove();
    }
  }

  async function scrollBy(container, dy, ms) {
    const cur = container ? container.scrollTop : scrollY;
    await scrollTo(container, cur + dy, ms);
  }

  // ---- hidden selectors ------------------------------------------------------------------
  // `hide` keeps the element's space (visibility), `remove` collapses it (display). One rule per
  // selector: in a comma list, a single invalid selector would drop the whole rule.
  function hideSelectors() {
    if ((!opts.hide?.length && !opts.remove?.length) || document.getElementById("__demo-hide")) return;
    const style = document.createElement("style");
    style.id = "__demo-hide";
    style.textContent = [
      ...(opts.hide ?? []).map((sel) => `${sel}{visibility:hidden!important}`),
      ...(opts.remove ?? []).map((sel) => `${sel}{display:none!important}`),
    ].join("\n");
    (document.head ?? document.documentElement).appendChild(style);
  }

  const mountAll = () => { hideSelectors(); mount(); };

  window.__demo = {
    setRate, vNow, moveTo, press, place, hold, show, hide, raise, reveal, scrollTo, scrollBy, scrollParent, suppressHover,
    get pos() { return { x, y, visible }; },
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountAll, { once: true });
  else mountAll();
}
