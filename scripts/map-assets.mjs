#!/usr/bin/env node
/**
 * Builds the self-hosted map of the "Nous trouver" section (public/map/), so no visitor's
 * browser ever asks a third party for the map (no consent needed, works offline from the
 * camp's own server):
 *
 * - tiles/{z}/{x}/{y}.pbf: vector tiles cut from the latest Protomaps daily build of
 *   OpenStreetMap (ODbL: "© OpenStreetMap" is shown on the map), for REGION at zoom 0–12;
 *   MapLibre zooms further by itself. The map cannot be moved outside REGION.
 * - fonts/{font}/{range}.pbf: the glyphs of the place names (Latin and Arabic).
 * - mapbox-gl-rtl-text.js: shapes Arabic names (BSD-2-Clause, from node_modules).
 * - manifest.json: the build, the bounds and the zooms, read by the map component.
 *
 * Run it again (npm run map:assets) for a newer build or a larger REGION: a place outside
 * REGION shows on a blank background. Only this machine talks to Protomaps and GitHub.
 */
import { mkdir, writeFile, copyFile, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PMTiles } from 'pmtiles'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'map')
/** [west, south, east, north]: Marrakech to Merzouga (Ouarzazate, Zagora, Errachidia, M'ssici). */
const REGION = [-8.4, 29.6, -3.4, 32.4]
const ZOOMS = [0, 12]
const FONTS = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic']
/** Latin (with accents and punctuation) and Arabic, including presentation forms. */
const RANGES = [0, 256, 512, 768, 1536, 1792, 7680, 7936, 8192, 64256, 64512, 64768, 65024, 65280]
const FONT_BASE = 'https://raw.githubusercontent.com/protomaps/basemaps-assets/main/fonts'

function tileRange(z, [w, s, e, n]) {
  const scale = 2 ** z
  const x = lng => Math.min(scale - 1, Math.floor(((lng + 180) / 360) * scale))
  const y = (lat) => {
    const r = (lat * Math.PI) / 180
    return Math.min(scale - 1, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * scale))
  }
  return { x0: x(w), x1: x(e), y0: y(n), y1: y(s) }
}

async function pool(items, size, run) {
  let next = 0
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) await run(items[next++])
  }))
}

async function latestBuild() {
  if (process.env.MAP_BUILD) return process.env.MAP_BUILD
  const builds = await (await fetch('https://build-metadata.protomaps.dev/builds.json')).json()
  return builds.at(-1).key
}

const build = await latestBuild()
console.log(`Protomaps build ${build}`)
const archive = new PMTiles(`https://build.protomaps.com/${build}`)
const header = await archive.getHeader()

await rm(join(OUT, 'tiles'), { recursive: true, force: true })
const jobs = []
for (let z = ZOOMS[0]; z <= ZOOMS[1]; z++) {
  const { x0, x1, y0, y1 } = tileRange(z, REGION)
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([z, x, y])
}
let bytes = 0
let done = 0
await pool(jobs, 24, async ([z, x, y]) => {
  const tile = await archive.getZxy(z, x, y)
  // An empty tile (open desert at high zoom) is a valid empty file, not a 404.
  const data = tile ? new Uint8Array(tile.data) : new Uint8Array()
  const file = join(OUT, 'tiles', String(z), String(x), `${y}.pbf`)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, data)
  bytes += data.byteLength
  if (++done % 250 === 0) console.log(`  ${done}/${jobs.length} tiles`)
})
console.log(`${jobs.length} tiles, ${(bytes / 1e6).toFixed(1)} MB`)

const fontJobs = FONTS.flatMap(font => RANGES.map(start => [font, `${start}-${start + 255}`]))
await pool(fontJobs, 8, async ([font, range]) => {
  const res = await fetch(`${FONT_BASE}/${encodeURIComponent(font)}/${range}.pbf`)
  if (!res.ok) throw new Error(`${font} ${range}: ${res.status}`)
  const file = join(OUT, 'fonts', font, `${range}.pbf`)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, new Uint8Array(await res.arrayBuffer()))
})
console.log(`${fontJobs.length} glyph ranges`)

const rtl = fileURLToPath(new URL('../node_modules/@mapbox/mapbox-gl-rtl-text/dist/mapbox-gl-rtl-text.js', import.meta.url))
await copyFile(rtl, join(OUT, 'mapbox-gl-rtl-text.js'))

await writeFile(join(OUT, 'manifest.json'), `${JSON.stringify({
  build,
  version: header.specVersion,
  bounds: REGION,
  minzoom: ZOOMS[0],
  maxzoom: ZOOMS[1],
  fonts: FONTS,
  ranges: RANGES.map(s => `${s}-${s + 255}`),
}, null, 2)}\n`)
console.log(`Written to ${OUT}`)
