import { memo } from 'react'
import type { Ground, PlaceIcon, WorldMap } from '../data/atlas'
import { GROUNDS, landOf } from '../data/atlas'
import { boundsOf, holds, toPath, type Point, type Shape } from '../data/shapes'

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

export const GROUND_NAMES: Record<Ground, string> = { land: 'Plains', mountains: 'Mountains', hills: 'Hills', forest: 'Forest', marsh: 'Marsh', desert: 'Desert', snow: 'Snow', water: 'Lake or river' }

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

/** How far apart the drawings on each kind of ground stand, how large they are and how close they come to its edge. */
const SCATTER: Partial<Record<Ground, { gap: number; size: number; margin: number }>> = {
  mountains: { gap: 31, size: 1, margin: 7 },
  hills: { gap: 32, size: 1, margin: 6 },
  forest: { gap: 17, size: 1, margin: 4 },
  marsh: { gap: 27, size: 1, margin: 5 },
  desert: { gap: 38, size: 1, margin: 8 },
  snow: { gap: 46, size: 1, margin: 8 },
  water: { gap: 42, size: 1, margin: 9 },
}

/** The same spot always gets the same number from 0 to 1, so painting on never moves what is already there. */
const chance = (i: number, j: number, salt: number) => {
  const n = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453
  return n - Math.floor(n)
}

export function scattered(shape: Shape, { gap, margin }: { gap: number; margin: number }): (Point & { size: number })[] {
  const b = boundsOf(shape)
  const spots: (Point & { size: number })[] = []
  const rise = gap * 0.8
  for (let j = Math.floor(b.top / rise); j * rise <= b.bottom; j++) {
    for (let i = Math.floor(b.left / gap) - 1; i * gap <= b.right; i++) {
      const p = { x: (i + (j % 2 ? 0.5 : 0) + (chance(i, j, 1) - 0.5) * 0.45) * gap, y: (j + (chance(i, j, 2) - 0.5) * 0.45) * rise }
      const near = [[0, 0], [margin, 0], [-margin, 0], [0, margin], [0, -margin]]
      if (near.every(([x, y]) => holds(shape, { x: p.x + x, y: p.y + y }))) spots.push({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, size: Math.round((0.82 + chance(i, j, 3) * 0.36) * 100) / 100 })
    }
  }
  return spots
}
const spotsOf = Object.fromEntries(Object.entries(SCATTER).map(([g, how]) => [g, perShape((shape) => scattered(shape, how))]))

/** One of each drawing, which the map then repeats. */
function Drawings() {
  return (
    <defs>
      <g id="draw-mountains">
        <path className="body" d="M-13 8L-3-11Q-1.5-13 0-10.5L4-4 6-6.5 14 8z" />
        <path className="shade" d="M-1.5-12L0-10.5 4-4 6-6.5 14 8H3L.5-1.5-2-5z" />
        <path d="M-13 8L-3-11Q-1.5-13 0-10.5L4-4M2-1L6-6.5 14 8" />
      </g>
      <g id="draw-hills">
        <path className="body" d="M-11 5Q-4-8 3 2 7-4 12 5" />
        <path d="M-11 5Q-4-8 4 4M2 1Q7-4 12 5" />
      </g>
      <g id="draw-forest">
        <path d="M0 3v5" />
        <path className="body" d="M0-9C4-5 6-2 5.5 1 5 4-5 4-5.5 1-6-2-4-5 0-9z" />
        <path className="shade" d="M0-9C4-5 6-2 5.5 1 5.2 3 2 3.3 0 3.2 3 0 2-5 0-9z" />
      </g>
      <g id="draw-marsh">
        <path d="M-7 4H7M-3 1Q-4-3-6-4.5M0 1V-7M3 1Q4-3 6-4.5M-3 7.5H4" />
      </g>
      <g id="draw-desert">
        <path d="M-12 3Q-4-6 1-1 4 2 12 1M-3 7.5h.01M3 6h.01M8 7.5h.01" />
      </g>
      <g id="draw-snow">
        <path d="M0-4V4M-3.5-2L3.5 2M-3.5 2L3.5-2" />
      </g>
      <g id="draw-water">
        <path d="M-8 0q2.7-3 5.3 0t5.3 0 5.3 0" />
      </g>
    </defs>
  )
}

/** The ocean's edge and everything painted on the land. It only changes when the ground does. */
export const GroundLayer = memo(function GroundLayer({ map }: { map: WorldMap }) {
  const coast = toPath(landOf(map))
  return (
    <g className="ground">
      <Drawings />
      {[26, 17, 9].map((width) => <path key={width} className="surf" d={coast} strokeWidth={width} />)}
      {GROUNDS.map((g) => map.ground[g] && <path key={g} className="soil" data-ground={g} d={pathOf(map.ground[g])} />)}
      <path className="coast" d={coast} />
      {GROUNDS.map((g) => map.ground[g] && spotsOf[g] && (
        <g key={g} className="drawings" data-ground={g}>
          {spotsOf[g](map.ground[g]).map((p) => <use key={`${p.x} ${p.y}`} href={`#draw-${g}`} transform={`translate(${p.x} ${p.y}) scale(${p.size})`} />)}
        </g>
      ))}
    </g>
  )
}, (a, b) => a.map.ground === b.map.ground)
