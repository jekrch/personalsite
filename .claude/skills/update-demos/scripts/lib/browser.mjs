// Browser + page setup shared by recording and asset rendering.

import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { skillDir } from "./manifest.mjs";
import { demoOverlay } from "./overlay.js";

// Under WSL, render with the Windows system fonts so sites using the OS font stack look the
// way a Windows visitor sees them. Shares update-thumbs' fonts.conf.
const fontsConf = path.resolve(skillDir, "../update-thumbs/scripts/fonts.conf");
if (existsSync("/mnt/c/Windows/Fonts") && existsSync(fontsConf) && !process.env.FONTCONFIG_FILE) {
  process.env.FONTCONFIG_FILE = fontsConf;
}

// Playwright's deviceScaleFactor is emulated, and the CDP screencast then delivers frames at
// CSS-pixel size. A real device scale factor (the launch flag, with viewport: null) makes the
// compositor render — and the screencast deliver — full device-pixel frames.
//
// gpu: true renders on the real GPU (ANGLE over OpenGL; under WSL that's D3D12 via /dev/dxg).
// WebGL needs it: SwiftShader's software WebGL manages ~4 fps at 2×. On DOM pages it's a
// per-site call (doubled Modal Chord Buildr, nothing for PlantyJ); see SKILL.md.
const GPU_FLAGS = ["--enable-gpu", "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=gl"];

export async function launchRecorder({ viewport, scale, gpu }) {
  return chromium.launch({
    args: [
      ...(gpu ? GPU_FLAGS : []),
      `--force-device-scale-factor=${scale}`,
      `--window-size=${viewport.width},${viewport.height}`,
      "--hide-scrollbars",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
}

export async function newDemoPage(browser, { project, demo, cfg }) {
  const context = await browser.newContext({
    viewport: null,
    colorScheme: cfg.colorScheme,
    reducedMotion: "no-preference",
  });
  const storage = { ...(project.localStorage ?? {}), ...(demo.localStorage ?? {}) };
  const entries = Object.entries(storage).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]);
  if (entries.length) {
    await context.addInitScript((entries) => {
      for (const [k, v] of entries) localStorage.setItem(k, v);
    }, entries);
  }
  await context.addInitScript(`(${demoOverlay.toString()})(${JSON.stringify({
    cursor: cfg.cursor,
    hide: [...(project.hide ?? []), ...(demo.hide ?? [])],
    remove: [...(project.remove ?? []), ...(demo.remove ?? [])],
  })})`);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Animation.enable");
  return { context, page, cdp };
}

// Scroll the whole page so lazy images load, then wait for every <img> to settle.
export async function primeLazyContent(page) {
  await page.evaluate(async () => {
    const el = document.scrollingElement;
    const step = innerHeight * 0.8;
    for (let y = 0; y < el.scrollHeight; y += step) {
      el.scrollTop = y;
      await new Promise((r) => setTimeout(r, 150));
    }
    el.scrollTop = 0;
  });
  // Listeners, not img.onload = …: assigning would replace handlers the site set itself.
  await page.evaluate(() => Promise.race([
    Promise.all([...document.images].map((img) => img.complete ? null : new Promise((r) => {
      img.addEventListener("load", r, { once: true });
      img.addEventListener("error", r, { once: true });
    }))),
    new Promise((r) => setTimeout(r, 8000)),
  ]));
}

// Every hide/remove selector, checked against the page as it stands: invalid ones would be
// dropped by the browser, and ones matching nothing usually mean the site changed and the UI
// they hid is back on screen.
export async function checkSelectors(page, { project, demo }) {
  const sels = [
    ...[...(project.hide ?? []), ...(demo.hide ?? [])].map((s) => ["hide", s]),
    ...[...(project.remove ?? []), ...(demo.remove ?? [])].map((s) => ["remove", s]),
  ];
  if (!sels.length) return [];
  return page.evaluate((sels) => sels.map(([kind, sel]) => {
    try {
      return { kind, sel, count: document.querySelectorAll(sel).length };
    } catch {
      return { kind, sel, count: -1 };
    }
  }), sels);
}

// CDP screencast → JPEG files on disk plus their capture times (epoch seconds).
export async function startScreencast(cdp, dir, { quality = 90 } = {}) {
  await mkdir(dir, { recursive: true });
  const frames = [];
  const writes = [];
  const onFrame = (f) => {
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    const file = `${String(frames.length).padStart(5, "0")}.jpg`;
    frames.push({ file, ts: f.metadata.timestamp });
    writes.push(writeFile(path.join(dir, file), Buffer.from(f.data, "base64")));
  };
  cdp.on("Page.screencastFrame", onFrame);
  await cdp.send("Page.startScreencast", { format: "jpeg", quality, maxWidth: 8192, maxHeight: 8192, everyNthFrame: 1 });
  return {
    frames,
    async stop() {
      await cdp.send("Page.stopScreencast").catch(() => {});
      cdp.off("Page.screencastFrame", onFrame);
      await Promise.all(writes);
      return frames;
    },
  };
}
