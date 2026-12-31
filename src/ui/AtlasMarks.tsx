import { memo } from 'react'
import type { Ground, PlaceIcon, WorldMap } from '../data/atlas'
import { GROUNDS, landOf, mouthsOf } from '../data/atlas'
import { areaOf, boundsOf, cut, depths, grown, join, noise, overlap, parts, toPath, type Point, type Shape } from '../data/shapes'

/** The drawings on a map: what the ground looks like and the signs for places. */

/** Works something out once for each shape. A shape is never changed in place, so the answer stays right. */
function perShape<T>(find: (shape: Shape) => T): (shape: Shape) => T {
  const found = new WeakMap<Shape, T>()
  return (shape) => {
    if (!found.has(shape)) found.set(shape, find(shape))
    return found.get(shape)!
  }
}
export const pathOf = perShape(toPath)
export const extent = perShape(boundsOf)

export const GROUND_NAMES: Record<Ground, string> = { land: 'Plains', mountains: 'Mountains', hills: 'Hills', forest: 'Forest', marsh: 'Marsh', desert: 'Desert', snow: 'Snow', 'snowy-mountains': 'Snowy mountains', 'snowy-hills': 'Snowy hills', 'snowy-forest': 'Snowy forest', water: 'Lake or river' }

export const PLACE_NAMES: Record<PlaceIcon, string> = {
  city: 'City', village: 'Village', fortress: 'Fortress', port: 'Port', building: 'Building', temple: 'Temple', ruins: 'Ruins',
  landmark: 'Landmark', mountain: 'Mountain', forest: 'Forest', water: 'Water', cave: 'Cave', area: 'Other geography',
}

const SIGNS: Record<PlaceIcon, string> = {
  city: 'M4 19.5V11h4V7.5l4-3.5 4 3.5V11h4v8.5zM8 11v8.5M16 11v8.5M12 19.5V16M12 9.5v2',
  village: 'M3.5 18.5v-5l4-4 4 4v5zM12.5 18.5v-6l4-4 4 4v6zM16.5 18.5v-3',
  fortress: 'M5 19.5V5.5h2.8V8h2.8V5.5h2.8V8h2.8V5.5H19v14zM10 19.5V16a2 2 0 0 1 4 0v3.5',
  port: 'M12 8v12M8.5 11h7M5 14c.5 3.8 3.3 6 7 6s6.5-2.2 7-6M14 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  building: 'M5.5 19.5v-9L12 5l6.5 5.5v9zM10 19.5v-5h4v5',
  temple: 'M4 9l8-4.5L20 9zM6.5 9v7.5M10.2 9v7.5M13.8 9v7.5M17.5 9v7.5M4 19.5h16M5 16.5h14',
  ruins: 'M5.5 19.5V8.5l2.5-2v13M11 19.5V12l2.5 1.5v6M16.5 19.5v-14l2.5 2.5v11.5M3.5 19.5h17',
  landmark: 'M10 19.5l.8-13L12 4l1.2 2.5.8 13zM7 19.5h10M10.5 11.5h3',
  mountain: 'M3 18.5L9.5 6l3.5 6 2-3 6 9.5zM7.5 10l2 1.5 1.9-2',
  forest: 'M8.5 4.5L4 14.5h9zM8.5 14.5v5M16.5 8.5l-3 7h6.5zM16.5 15.5v4',
  water: 'M4 8.5c2-1.8 3.4-1.8 5.3 0s3.5 1.8 5.4 0 3.4-1.8 5.3 0M4 15c2-1.8 3.4-1.8 5.3 0s3.5 1.8 5.4 0 3.4-1.8 5.3 0',
  cave: 'M3.5 19C4 10 7.5 5 12 5s8 5 8.5 14zM9 19c0-4 1-6.5 3-6.5s3 2.5 3 6.5',
  area: 'M12 4.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2z',
}

export function PlaceSign({ icon, size = 20 }: { icon: PlaceIcon; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={SIGNS[icon]} />
    </svg>
  )
}
export const signPath = (icon: PlaceIcon) => SIGNS[icon]

interface Scatter {
  /** How far apart the drawings stand, and how close they come to the edge. */
  gap: number
  margin: number
  /** How large they are at the edge, and how far inside it they are at their largest. */
  edge?: number
  full?: number
  /** How many drawings there are to choose from. */
  kinds: number
  /** Leaves out some, in patches. */
  sparse?: number
}
const MOUNTAINS: Scatter = { gap: 27, margin: 5, edge: 0.55, full: 40, kinds: 3 }
const HILLS: Scatter = { gap: 27, margin: 6, edge: 0.7, full: 30, kinds: 2 }
const SCATTER: Partial<Record<Ground, Scatter>> = {
  mountains: MOUNTAINS,
  hills: HILLS,
  'snowy-mountains': MOUNTAINS,
  'snowy-hills': HILLS,
  'snowy-forest': { gap: 15, margin: 4, edge: 0.75, full: 22, kinds: 2 },
  forest: { gap: 10.5, margin: 3, edge: 0.75, full: 22, kinds: 3 },
  marsh: { gap: 25, margin: 5, kinds: 2, sparse: 0.25 },
  desert: { gap: 34, margin: 8, kinds: 2, sparse: 0.35 },
  snow: { gap: 40, margin: 9, kinds: 2, sparse: 0.45 },
  water: { gap: 44, margin: 20, kinds: 1, sparse: 0.3 },
}

/** The same spot always gets the same number from 0 to 1, so painting on never moves what is already there. */
const chance = (i: number, j: number, salt: number) => {
  const n = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453
  return n - Math.floor(n)
}

interface Spot extends Point {
  size: number
  kind: number
}
/** Where drawings stand on an area, from the back to the front. The deeper inside, the larger, so a range has its peaks in the middle and foothills around them. */
export function scattered(shape: Shape, { gap, margin, edge = 1, full = 1, kinds, sparse = 0 }: Scatter): Spot[] {
  const b = boundsOf(shape)
  const deep = depths(shape, Math.max(2, margin / 2))
  const spots: Spot[] = []
  const rise = gap * 0.62
  for (let j = Math.floor(b.top / rise); j * rise <= b.bottom; j++) {
    for (let i = Math.floor(b.left / gap) - 1; i * gap <= b.right; i++) {
      const p = { x: (i + (j % 2 ? 0.5 : 0) + (chance(i, j, 1) - 0.5) * 0.6) * gap, y: (j + (chance(i, j, 2) - 0.5) * 0.6) * rise }
      const d = deep(p)
      if (d < margin || (sparse && noise(p.x / 90, p.y / 90, 5) * 0.5 + 0.5 < sparse + (chance(i, j, 4) - 0.5) * 0.4)) continue
      const size = (0.85 + chance(i, j, 3) * 0.3) * (edge + (1 - edge) * Math.min(1, d / full)) * (full > 1 ? 1.2 : 1)
      spots.push({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, size: Math.round(size * 100) / 100, kind: Math.floor(chance(i, j, 6) * kinds) })
    }
  }
  return spots.sort((p, q) => p.y - q.y)
}
/** The same drawings as somewhere else, in the colors of snow. */
const DRAWN: Partial<Record<Ground, Ground>> = { 'snowy-mountains': 'mountains', 'snowy-hills': 'hills' }
const spotsOf = Object.fromEntries(Object.entries(SCATTER).map(([g, how]) => [g, perShape((shape) => scattered(shape, how))]))

/** Each drawing once, which the map then repeats. */
function Drawings() {
  return (
    <defs>
      <g id="draw-mountains-0">
        <path className="body" d="M-17 9C-13 4-10-3-6-9L-2-15 1-12C5-6 9-1 11 3L17 9z" />
        <path className="shade" d="M-2-15L1-12C5-6 9-1 11 3L17 9H4C5 5 1 3 2-1-1-3 1-8-2-15z" />
        <path d="M-17 9C-13 4-10-3-6-9L-2-15 1-12C5-6 9-1 11 3L17 9M-2-15C1-8-1-3 2-1 1 3 5 5 4 9" />
        <path className="fine" d="M5-4L4-1M8 0L6 4M11 4L9 8M-7-4L-9 0M-10 2L-12 5" />
      </g>
      <g id="draw-mountains-1">
        <path className="body" d="M-15 9C-11 5-9 0-7-3L-3-7 0-5 4-13 7-10C10-4 13 3 18 9z" />
        <path className="shade" d="M4-13L7-10C10-4 13 3 18 9H8C8 5 5 3 6-1 3-4 5-8 4-13z" />
        <path d="M-15 9C-11 5-9 0-7-3L-3-7 0-5M-1-2C1-6 2-9 4-13L7-10C10-4 13 3 18 9M4-13C5-8 3-4 6-1 5 3 8 5 8 9M-3-7C-2-3-4 0-2 4" />
        <path className="fine" d="M9-3L8 0M12 2L10 6M-8 2L-10 5" />
      </g>
      <g id="draw-mountains-2">
        <path className="body" d="M-16 9C-12 5-8-1-5-5L-1-11 2-9C6-5 9 0 16 9z" />
        <path className="shade" d="M-1-11L2-9C6-5 9 0 16 9H3C4 5 0 4 1 0-1-2 0-6-1-11z" />
        <path d="M-16 9C-12 5-8-1-5-5L-1-11 2-9C6-5 9 0 16 9M-1-11C0-6-1-2 1 0 0 4 4 5 3 9" />
        <path className="fine" d="M5-2L4 1M9 3L7 7M-6 0L-8 4" />
      </g>
      <g id="draw-hills-0">
        <path className="body" d="M-13 5C-9-2-5-6 0-6S9-1 13 5z" />
        <path d="M-13 5C-9-2-5-6 0-6S9-1 13 5" />
        <path className="fine" d="M4-3C6-1 7 1 8 4M1-3C3-1 4 1 4 4" />
      </g>
      <g id="draw-hills-1">
        <path className="body" d="M-12 5C-9 0-6-3-2-3S3-1 4 1C6-1 8-2 9-1S12 2 14 5z" />
        <path d="M-12 5C-9 0-6-3-2-3S5 1 6 5M4 1C6-1 8-2 9-1S12 2 14 5" />
        <path className="fine" d="M0-1C1 1 2 2 2 4" />
      </g>
      <g id="draw-forest-0">
        <path d="M0 3V7.5" />
        <path className="body" d="M-5.5 3C-8 1-6.5-3-4-3.5-4-7 0-8.5 2-6.5 5-7 6.5-4 5-2 7.5 0 6 3.5 3.5 3.3 1 4.8-3 5-5.5 3z" />
        <path className="shade" d="M5-2C7.5 0 6 3.5 3.5 3.3 1 4.8-3 5-5.5 3-2 3.5 4 2 5-2z" />
      </g>
      <g id="draw-forest-1">
        <path d="M0 3V7" />
        <path className="body" d="M-4.5 3.2C-7 1.5-6-2-3.8-2.5-3.5-6 1.5-7.5 3.2-4.5 6-3.5 6.5 1 4.5 3 2 4.6-2 4.6-4.5 3.2z" />
        <path className="shade" d="M3.2-4.5C6-3.5 6.5 1 4.5 3 2 4.6-2 4.6-4.5 3.2 1 3.3 4.5 0 3.2-4.5z" />
      </g>
      <g id="draw-forest-2">
        <path d="M0 4V7.5" />
        <path className="body" d="M0-10L3-4.5H2L4.8.5H3.6L6 4.5H-6L-3.6.5H-4.8L-2-4.5H-3z" />
        <path className="shade" d="M0-10L3-4.5H2L4.8.5H3.6L6 4.5H0C1.5 0 .8-5 0-10z" />
      </g>
      <g id="draw-snowy-forest-0">
        <path d="M0 5V8" />
        <path className="body" d="M0-11L5.8 5.5H-5.8z" />
        <path className="snow" d="M0-11L2.7-3.3 1.1-4.4 0-2.8-1.3-4.3-2.7-3.3zM-3.3-1.6L-4.9 3-2.6 1.2-1.4 2.6-.6.2z" />
      </g>
      <g id="draw-snowy-forest-1">
        <path d="M0 4.5V7.5" />
        <path className="body" d="M0-8L5.2 5H-5.2z" />
        <path className="snow" d="M0-8L2.4-2 .9-3 0-1.6-1.2-2.9-2.4-2zM3-.5L4.4 3 2.4 1.6 1.2 2.6.8.4z" />
      </g>
      <g id="draw-marsh-0"><path d="M-7 4H7M-3 1Q-4-3-6-4.5M0 1V-7M3 1Q4-3 6-4.5M-3 7.5H4" /></g>
      <g id="draw-marsh-1"><path d="M-9 2H-1M2 5H9M-5-1Q-5.5-3-7-4M-4-1V-6M-3-1Q-2.5-3-1-4M5 2V-3" /></g>
      <g id="draw-desert-0"><path d="M-14 4Q-5-5 1-2 5 1 14 2M1-2Q-1 1 2 4M-4 7.5h.01M3 7h.01M8 6h.01" /></g>
      <g id="draw-desert-1"><path d="M-10 3Q-3-3 2-1T11 2M-6-4h.01M0-6h.01M5 6h.01M-2 6.5h.01" /></g>
      <g id="draw-snow-0"><path d="M-9 2Q-1-5 9 2M-3 6h.01M4 5.5h.01M12-1h.01" /></g>
      <g id="draw-snow-1"><path d="M-6 3Q0-2 6 3M-9-2h.01M0-4h.01M8-3h.01M2 7h.01" /></g>
      <g id="draw-water-0"><path d="M-8 0q2.7-3 5.3 0t5.3 0 5.3 0" /></g>
    </defs>
  )
}

const TILE = 256
/** Light and dark patches for the land, like old paper, as a small picture that repeats without a seam. */
function grain(): string {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = TILE
  const context = canvas.getContext('2d')
  if (!context) return ''
  const image = context.createImageData(TILE, TILE)
  const waves = (x: number, y: number, n: number, seed: number) => noise((x / TILE) * n, (y / TILE) * n, seed, n)
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      // The patches are pulled about by other patches, so that no pattern shows.
      const [u, v] = [x + waves(x, y, 6, 7) * 26 + waves(x, y, 14, 8) * 9, y + waves(x, y, 6, 9) * 26 + waves(x, y, 14, 10) * 9]
      const n = waves(u, v, 5, 1) * 0.6 + waves(u, v, 11, 2) * 0.45 + waves(u, v, 27, 3) * 0.3 + waves(x, y, 90, 4) * 0.12
      image.data.set(n > 0 ? [255, 253, 240, n * 95] : [120, 96, 58, -n * 60], (y * TILE + x) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  return canvas.toDataURL()
}
let paper: string | undefined

/** The land as it is drawn, and where water opens into the ocean. Worked out once for each state of the ground. */
const coasts = new WeakMap<WorldMap['ground'], { coast: string; mouths: Shape }>()
export function coastOf(map: WorldMap): { coast: string; mouths: Shape } {
  if (!coasts.has(map.ground)) {
    const mouths = mouthsOf(map)
    const open = mouths.length ? parts(cut(landOf(map), mouths)) : [landOf(map)]
    // A crumb of land that is left in a mouth would only be a blot.
    const crumbs = mouths.length ? open.filter((part) => areaOf(part) < 160 && overlap(grown(part, 1), mouths).length) : []
    coasts.set(map.ground, { mouths: crumbs.length ? join(mouths, ...crumbs.map((c) => grown(c, 4))) : mouths, coast: toPath(open.filter((part) => !crumbs.includes(part)).flat()) })
  }
  return coasts.get(map.ground)!
}

/** The ocean's edge and everything painted on the land. All water looks the same, so rivers run into the ocean without a seam. It only changes when the ground does. */
export const GroundLayer = memo(function GroundLayer({ map }: { map: WorldMap }) {
  const { coast } = coastOf(map)
  paper ??= grain()
  return (
    <g className="ground">
      <Drawings />
      <defs>
        <pattern id="paper" width={600} height={600} patternUnits="userSpaceOnUse"><image href={paper} width={600} height={600} preserveAspectRatio="none" /></pattern>
        <clipPath id="land-clip"><path d={coast} clipRule="evenodd" /></clipPath>
      </defs>
      <path className="shallows" d={coast} strokeWidth={64} />
      <path className="shallows" d={coast} strokeWidth={36} />
      {/* Lines that follow the coast and fade out, as on an engraved chart: each is a wide line with a slightly narrower one over it. */}
      {[33, 21, 11].map((width, i) => (
        <g key={width}>
          <path className="ripple" d={coast} strokeWidth={width + 1.6} strokeOpacity={0.2 + i * 0.13} />
          <path className="ripple" data-inner="" d={coast} strokeWidth={width} />
        </g>
      ))}
      <path className="soil" data-ground="land" d={coast} />
      {/* The ground fades into the land around it, but never into water. */}
      <g clipPath="url(#land-clip)">
        {GROUNDS.map((g) => g !== 'land' && g !== 'water' && map.ground[g] && [15, 8].map((width) => <path key={g + width} className="fade" data-ground={g} d={pathOf(map.ground[g]!)} strokeWidth={width} />))}
        {GROUNDS.map((g) => g !== 'land' && g !== 'water' && map.ground[g] && <path key={g} className="soil" data-ground={g} d={pathOf(map.ground[g])} />)}
      </g>
      <path className="paper" d={coast} fill="url(#paper)" />
      <path className="coast" d={coast} />
      {GROUNDS.map((g) => map.ground[g] && spotsOf[g] && (
        <g key={g} className="drawings" data-ground={g}>
          {spotsOf[g](map.ground[g]).map((p) => <use key={`${p.x} ${p.y}`} href={`#draw-${DRAWN[g] ?? g}-${p.kind}`} transform={`translate(${p.x} ${p.y}) scale(${p.size})`} />)}
        </g>
      ))}
    </g>
  )
}, (a, b) => a.map.ground === b.map.ground)
