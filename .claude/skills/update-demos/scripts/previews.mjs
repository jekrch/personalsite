// Draws the 1200x630 picture shown when a page is shared (og:image in seo.ts):
// one per project and one for home, in public/previews. Run it after a
// project's hero poster, name or description changes:
//   node .claude/skills/update-demos/scripts/previews.mjs [slug...]
import { mkdirSync, readFileSync } from "node:fs"
import { extname } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright"
import { orderedProjects, person, posterOf } from "../../../../src/data/site.ts"

const root = fileURLToPath(new URL("../../../../", import.meta.url))
const TYPES = { ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" }
const data = path => `data:${TYPES[extname(path)]};base64,${readFileSync(root + path).toString("base64")}`
const esc = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;")

const logo = data("public/images/jacob-krch-clear.png")
const styles = `
  @font-face { font-family: Archivo; font-weight: 100 900; src: url(${data("node_modules/@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2")}) }
  * { box-sizing: border-box; margin: 0 }
  body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #11181b; color: #dde8eb; font-family: Archivo }
  .band { position: absolute; inset: 0 auto 0 0; overflow: hidden; transform: skewX(-10deg); background: #40626e }
  .band > img { position: absolute; top: 0; height: 100%; transform: skewX(10deg); object-fit: cover; object-position: top }
  .words { position: absolute; left: 64px; bottom: 64px }
  .logo { position: absolute; left: 58px; top: 54px; width: 132px }
  h1 { font-size: 58px; font-weight: 450; line-height: 1.08; letter-spacing: -0.025em }
  p { margin-top: 18px; font-size: 27px; line-height: 1.4; color: #cddbdf; text-wrap: balance }
`

const projectCard = project => `
  <div class="band" style="left:-90px;width:560px"></div>
  <div class="band" style="left:482px;width:860px"><img src="${data(`public${posterOf(project)}`)}" style="left:-60px;width:900px"></div>
  <img class="logo" src="${logo}">
  <div class="words" style="width:360px"><h1>${esc(project.name)}</h1><p>${esc(project.description)}</p></div>`

const homeCard = () => `
  <div class="band" style="left:-90px;width:560px"></div>
  ${orderedProjects.map((project, i) => `
    <div class="band" style="left:${482 + i * 98}px;width:90px"><img src="${data(`public${posterOf(project)}`)}" style="left:${[-560, -430, -400, -400, -380, -230, -210, -260][i] ?? -400}px;width:980px"></div>`).join("")}
  <img class="logo" src="${logo}">
  <div class="words" style="width:350px"><p style="font-size:30px;color:#dde8eb">${esc(person.tagline)}</p></div>`

const wanted = process.argv.slice(2)
const cards = [["home", homeCard], ...orderedProjects.map(p => [p.slug, () => projectCard(p)])]
  .filter(([name]) => !wanted.length || wanted.includes(name))

mkdirSync(`${root}public/previews`, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
for (const [name, card] of cards) {
  await page.setContent(`<style>${styles}</style>${card()}`)
  await page.evaluate(() => Promise.all([document.fonts.load("450 20px Archivo"), ...[...document.images].map(img => img.decode())]))
  await page.screenshot({ path: `${root}public/previews/${name}.jpg`, type: "jpeg", quality: 84 })
  console.log(`public/previews/${name}.jpg`)
}
await browser.close()
