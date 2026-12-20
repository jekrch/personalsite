#!/usr/bin/env node
// Record animated product demos from live sites, driven by ../demos.json.
//
//   node record.mjs --list                        projects and their demos
//   node record.mjs <project|demo-id...>          record, compose and encode (a project = all its demos)
//   node record.mjs juxtaglobe-tour               one demo by id
//   node record.mjs juxtaglobe --only juxtaglobe-hero
//   node record.mjs --all --check                 every demo's steps at real speed, no capture
//   node record.mjs gbmeter --check               one project's steps (selector check after a UI change)
//   node record.mjs juxtaglobe --compose          re-compose + encode from the last recording (style changes)
//   node record.mjs juxtaglobe --encode           re-encode from the last master (format changes)
//   node record.mjs juxtaglobe --out <dir>        write somewhere other than defaults.outDir
//   node record.mjs juxtaglobe --frame browser    override style.frame: none | window | browser
//   node record.mjs juxtaglobe --formats mp4,gif  only these formats (switches on disabled ones)
//   node record.mjs juxtaglobe --time-scale 0.5   override timeScale for this run
//
// Intermediate files live in scripts/.work/<demo-id>/ (frames, timeline.json, master.mkv). A new
// recording goes to <demo-id>.tmp and replaces the old one only once it has finished.

import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { loadManifest, resolveTargets, demoConfig, merge, repoRoot, workRoot } from "./lib/manifest.mjs";
import { checkSelectors, launchRecorder, newDemoPage, primeLazyContent, startScreencast } from "./lib/browser.mjs";
import { Director } from "./lib/director.mjs";
import { compose } from "./lib/compose.mjs";
import { encode } from "./lib/encode.mjs";

function parseArgs(argv) {
  const o = { names: [], all: false, only: null, out: null, list: false, check: false, compose: false, encode: false, frame: null, formats: null, timeScale: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--list") o.list = true;
    else if (a === "--all") o.all = true;
    else if (a === "--check") o.check = true;
    else if (a === "--compose") o.compose = true;
    else if (a === "--encode") o.encode = true;
    else if (a === "--only") o.only = argv[++i].split(",").map((s) => s.trim());
    else if (a === "--out") o.out = path.resolve(argv[++i]);
    else if (a === "--frame") o.frame = argv[++i];
    else if (a === "--formats") o.formats = argv[++i].split(",").map((s) => s.trim());
    else if (a === "--time-scale") o.timeScale = Number(argv[++i]);
    else o.names.push(a);
  }
  return o;
}

async function record({ project, demo, cfg, workDir, check }) {
  const rate = check ? 1 : cfg.timeScale;
  // Record into <id>.tmp so a run that fails part-way leaves the last good recording in place.
  const tmpDir = `${workDir}.tmp`;
  const browser = await launchRecorder(cfg);
  let cast;
  try {
    const { page, cdp } = await newDemoPage(browser, { project, demo, cfg });
    const url = new URL(demo.path ?? "/", project.site).toString();
    await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
    if (demo.waitFor) await page.locator(demo.waitFor).first().waitFor({ timeout: 20000 });
    await primeLazyContent(page);

    const director = new Director({ page, cdp, cfg, rate: 1, log: console.log });
    if (demo.setup?.length) {
      console.log("  setup (not recorded)");
      await director.run(demo.setup, "setup step");
    }
    await page.waitForTimeout(demo.settle ?? 800);
    for (const { kind, sel, count } of await checkSelectors(page, { project, demo })) {
      if (count < 0) console.log(`  ⚠ ${kind} selector is not valid CSS, ignored: ${sel}`);
      else if (count === 0) console.log(`  ⚠ ${kind} selector matches nothing (site changed?): ${sel}`);
    }
    director.rate = rate;

    if (!check) {
      await rm(tmpDir, { recursive: true, force: true });
      cast = await startScreencast(cdp, path.join(tmpDir, "frames"), { quality: cfg.jpegQuality ?? 90 });
      await page.waitForTimeout(150); // let the first frame land
    }
    await director.begin();
    await director.run(demo.steps);
    const timeline = await director.end();
    if (check) return { timeline };

    const raw = await cast.stop();
    if (!raw.length) throw new Error("the screencast delivered no frames");
    // Page-time seconds; keep the last frame captured before t=0 as the opening frame.
    let frames = raw.map((f) => ({ file: f.file, t: (f.ts - director.t0) * rate }));
    const firstIdx = Math.max(0, frames.findIndex((f) => f.t > 0) - 1);
    frames = frames.slice(firstIdx).map((f, i) => (i === 0 ? { ...f, t: 0 } : f));
    await writeFile(path.join(tmpDir, "frames.json"), JSON.stringify(frames));
    await writeFile(path.join(tmpDir, "timeline.json"), JSON.stringify(timeline, null, 1));
    await rm(workDir, { recursive: true, force: true });
    await rename(tmpDir, workDir);
    const fps = frames.length / timeline.duration;
    console.log(`  recorded ${timeline.duration.toFixed(1)}s, ${frames.length} frames (${fps.toFixed(0)} per page-second)` +
      (fps < cfg.fps * 0.8 ? `  ⚠ below ${cfg.fps}fps — lower timeScale for smoother motion` : ""));
    return { timeline };
  } finally {
    // Let pending frame writes land before the folder goes (stop() is safe to call twice).
    await cast?.stop().catch(() => {});
    await browser.close();
    await rm(tmpDir, { recursive: true, force: true }); // gone already after a good run
  }
}

const opts = parseArgs(process.argv.slice(2));
const manifest = await loadManifest();

if (opts.all) opts.names = Object.keys(manifest.projects);
if (opts.list || !opts.names.length) {
  for (const [key, p] of Object.entries(manifest.projects)) {
    console.log(`${key.padEnd(20)} ${p.site}`);
    for (const d of p.demos) {
      const done = existsSync(path.join(workRoot, d.id, "master.mkv")) ? "" : "  (not recorded yet)";
      console.log(`  ${d.id.padEnd(24)} ${d.note ?? ""}${done}`);
    }
  }
  if (!opts.list) console.log("\nUsage: node record.mjs <project|demo-id...>|--all [--only ids] [--check] [--compose] [--encode] [--out dir] [--frame none|window|browser] [--formats mp4,webp] [--time-scale n]");
  process.exit(0);
}

let failures = 0;
for (const name of opts.names) {
  const targets = resolveTargets(manifest, name);
  if (!targets.length) {
    console.log(`✗ no project or demo matching "${name}" in demos.json`);
    failures++;
    continue;
  }
  for (const [key, project, demos] of targets) {
    const chosen = demos.filter((d) => !opts.only || opts.only.includes(d.id));
    if (!chosen.length) {
      // With --all most projects simply don't have the requested ids; only report a named miss.
      if (!opts.all) {
        console.log(`✗ --only ${opts.only.join(",")} matches none of ${key}'s demos (${demos.map((d) => d.id).join(", ")})`);
        failures++;
      }
      continue;
    }
    for (const demo of chosen) {
      const cfg = demoConfig(manifest, project, demo);
      if (opts.frame) cfg.style = merge(cfg.style, { frame: opts.frame });
      if (opts.timeScale) cfg.timeScale = opts.timeScale;
      const outDir = opts.out ?? path.join(repoRoot, cfg.outDir);
      const workDir = path.join(workRoot, demo.id);
      console.log(`${project.name} · ${demo.id}${opts.check ? "  [check]" : ""}`);
      try {
        if (!opts.compose && !opts.encode) {
          const { timeline } = await record({ project, demo, cfg, workDir, check: opts.check });
          if (opts.check) {
            console.log(`  ✓ all ${demo.steps.length} steps ran (${timeline.duration.toFixed(1)}s, ${timeline.captions.length} captions)`);
            continue;
          }
        }
        if (!opts.encode) {
          if (!existsSync(path.join(workDir, "frames.json"))) throw new Error("no recording to compose; run without --compose first");
          await compose({ workDir, cfg, site: project.site });
        }
        const master = path.join(workDir, "master.mkv");
        if (!existsSync(master)) throw new Error("no master to encode; run without --encode first");
        await mkdir(outDir, { recursive: true });
        await encode({ master, outDir, id: demo.id, formats: cfg.formats, only: opts.formats });
      } catch (err) {
        console.log(`  ✗ ${err.message}`);
        failures++;
      }
    }
  }
}
process.exit(failures ? 1 : 0);
