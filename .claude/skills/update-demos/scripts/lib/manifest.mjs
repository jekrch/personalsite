// Loads ../demos.json and merges each project with its entry in the sibling update-thumbs
// manifest, so a project's site, aliases, localStorage seeds and hide list live in one place.

import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const scriptsDir = path.resolve(here, "..");
export const skillDir = path.resolve(scriptsDir, "..");
export const repoRoot = path.resolve(skillDir, "../../..");
export const workRoot = path.join(scriptsDir, ".work");

const thumbsPath = path.resolve(skillDir, "../update-thumbs/thumbs.json");

// Keys inherited from thumbs.json unless the demo project sets its own.
const INHERITED = ["name", "aliases", "site", "localStorage", "hide", "colorScheme"];

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

// Deep merge for config objects; arrays and scalars on the right replace the left.
export function merge(...layers) {
  const out = {};
  for (const layer of layers) {
    if (!isObj(layer)) continue;
    for (const [k, v] of Object.entries(layer)) {
      out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v;
    }
  }
  return out;
}

export async function loadManifest() {
  const manifest = JSON.parse(await readFile(path.join(skillDir, "demos.json"), "utf8"));
  const thumbs = existsSync(thumbsPath)
    ? JSON.parse(await readFile(thumbsPath, "utf8")).projects ?? {}
    : {};
  for (const [key, project] of Object.entries(manifest.projects)) {
    const base = thumbs[project.extends ?? key] ?? {};
    for (const k of INHERITED) if (project[k] === undefined && base[k] !== undefined) project[k] = base[k];
    project.name ??= key;
    if (!project.site) throw new Error(`demos.json: project "${key}" has no site (and none in thumbs.json)`);
  }
  return manifest;
}

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// Match a CLI name against project keys, names and aliases, then against demo ids.
// Returns [[projectKey, project, demos[]], ...].
export function resolveTargets(manifest, query) {
  const q = norm(query);
  const entries = Object.entries(manifest.projects);
  const names = ([key, p]) => [key, p.name, ...(p.aliases ?? [])].map(norm);

  let hits = entries.filter((e) => names(e).includes(q));
  if (!hits.length) hits = entries.filter((e) => names(e).some((n) => n.includes(q)));
  if (hits.length > 1) throw new Error(`"${query}" is ambiguous: ${hits.map(([k]) => k).join(", ")}`);
  if (hits.length) return hits.map(([k, p]) => [k, p, p.demos]);

  for (const [k, p] of entries) {
    const demo = p.demos.find((d) => norm(d.id) === q);
    if (demo) return [[k, p, [demo]]];
  }
  return [];
}

// Effective settings for one demo: defaults < project < demo.
export function demoConfig(manifest, project, demo) {
  const pick = ["viewport", "scale", "gpu", "timeScale", "colorScheme", "fps", "pace", "leadIn", "tail",
    "loopFade", "boomerang", "zoomMs", "cursor", "style", "formats", "outDir", "jpegQuality"];
  const layer = (src) => Object.fromEntries(pick.filter((k) => src[k] !== undefined).map((k) => [k, src[k]]));
  return merge(layer(manifest.defaults), layer(project), layer(demo));
}
