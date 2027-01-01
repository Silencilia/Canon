import { byDate } from './derive'
import { NO_ROADS, type RoadNet, type RoadPoint } from './roads'
import { boundsOf, box, cut, grown, holds, join, outlineOutside, overlap, partAt, pits, rim, round, roundPoint, shared, shifted, withoutPits, type Point, type Shape } from './shapes'
import { classOf, type Entry, type World } from './types'

/**
 * Maps of the world: who governs what, the places in it, the roads and the land itself.
 * A map only keeps shapes and points. Names, texts and events stay with the entries
 * that its parts are linked to.
 *
 * Some things always hold, because every change goes through the functions below:
 * - A region covers everything inside it, so a province never sticks out of its country.
 * - Regions that are not inside one another never overlap.
 * - Roads are one network, see roads.ts.
 * - Every spot has one kind of ground. One with none is ocean, and no region is on ocean.
 * - Only painting and erasing regions changes where there is land.
 */

/** What the ground can be. Ocean is not one of them: it is wherever nothing is painted. */
export const GROUNDS = ['land', 'grass', 'mountains', 'hills', 'forest', 'marsh', 'desert', 'snow', 'snowy-mountains', 'snowy-hills', 'snowy-forest', 'water'] as const
export type Ground = (typeof GROUNDS)[number]

export const PLACE_ICONS = ['city', 'village', 'fortress', 'port', 'building', 'temple', 'ruins', 'landmark', 'mountain', 'forest', 'water', 'cave', 'area'] as const
export type PlaceIcon = (typeof PLACE_ICONS)[number]
/** The ones that can be a capital. */
const SETTLEMENTS: PlaceIcon[] = ['city', 'village', 'fortress', 'port']

/** Land under one government: a country, a province, a city state. */
export interface MapRegion {
  id: string
  /** The group or place it stands for, once the user has said. */
  entryId?: string
  /** The region this one belongs to. Without one it is first class. */
  parentId?: string
  /** A number from 1 to 8. Without one it looks like the region it belongs to. */
  colour?: number
  /** Which of the map's places is its capital. */
  capitalId?: string
  shape: Shape
}

export interface MapPlace extends Point {
  id: string
  entryId?: string
  icon: PlaceIcon
}

/** The part of the map in use. What is painted outside of it is kept, but not shown. */
export interface Frame {
  left: number
  top: number
  width: number
  height: number
}

/** A bar on the map that says how far something is. The map itself never changes with it. */
export interface MapScale extends Point {
  /** How long the bar is, in units of the map. */
  length: number
  /** What that length stands for. */
  distance: number
  unit: string
}

export interface WorldMap {
  id: string
  name: string
  frame: Frame
  scale?: MapScale
  regions: MapRegion[]
  places: MapPlace[]
  roads: RoadNet
  ground: Partial<Record<Ground, Shape>>
}

export const FRAME: Frame = { left: 0, top: 0, width: 1600, height: 1000 }

export const blankMap = (name: string): WorldMap => ({ id: crypto.randomUUID(), name, frame: FRAME, regions: [], places: [], roads: NO_ROADS, ground: {} })

export const frameShape = ({ left, top, width, height }: Frame): Shape => box(width, height).map((ring) => ring.map((n, i) => n + (i % 2 ? top : left)))
export const inFrame = ({ left, top, width, height }: Frame, p: Point) => p.x >= left && p.x <= left + width && p.y >= top && p.y <= top + height

// Who belongs to whom

const regionOf = (map: WorldMap, id: string | undefined) => (id === undefined ? undefined : map.regions.find((r) => r.id === id))

/** The regions around one, from the one it is directly in to the first-class one. */
export function regionsAbove(map: WorldMap, id: string): MapRegion[] {
  const above: MapRegion[] = []
  let up = regionOf(map, regionOf(map, id)?.parentId)
  while (up && up.id !== id && !above.includes(up)) {
    above.push(up)
    up = regionOf(map, up.parentId)
  }
  return above
}

/** The region right around another one. */
export const parentOf = (map: WorldMap, id: string): MapRegion | undefined => regionOf(map, regionOf(map, id)?.parentId)

/** Everything inside a region, however deep. */
export const regionsWithin = (map: WorldMap, id: string): MapRegion[] => map.regions.filter((r) => regionsAbove(map, r.id).some((a) => a.id === id))

/** First class is 1. */
export const tierOf = (map: WorldMap, id: string): number => regionsAbove(map, id).length + 1

export const colourOf = (map: WorldMap, region: MapRegion): number => [region, ...regionsAbove(map, region.id)].find((r) => r.colour)?.colour ?? 8

/** The regions around a point, first class first. */
export const regionsAt = (map: WorldMap, p: Point): MapRegion[] =>
  map.regions
    .filter((r) => holds(r.shape, p))
    .map((r) => ({ r, tier: tierOf(map, r.id) }))
    .sort((a, b) => a.tier - b.tier)
    .map(({ r }) => r)

const allGround = (map: WorldMap): Shape => join(...Object.values(map.ground))

/** Everything but water. */
export const landOf = (map: WorldMap): Shape => withoutPits(join(...GROUNDS.filter((g) => g !== 'water').map((g) => map.ground[g] ?? [])), 12)

/** How close to the ocean water has to come to flow into it. */
const MOUTH = 6
/** Where a river or a lake opens into the ocean. No coast and no border is drawn across it. */
export const mouthsOf = (map: WorldMap): Shape => (map.ground.water ? overlap(rim(allGround(map), MOUTH), grown(map.ground.water, MOUTH)) : [])

/**
 * The borders of a region where it meets other land. Where it meets the ocean, the coast
 * is its edge and nothing more is drawn, as on most maps. So nothing has to break where a
 * river runs out to sea.
 */
export const bordersOf = (map: WorldMap): Map<string, number[][]> => {
  const shore = rim(allGround(map), 1.5)
  return new Map(map.regions.map((r) => [r.id, outlineOutside(r.shape, shore)]))
}

const withGround = (map: WorldMap, change: (ground: Ground, shape: Shape) => Shape): WorldMap => ({
  ...map,
  ground: Object.fromEntries(GROUNDS.flatMap((g) => [[g, change(g, map.ground[g] ?? [])] as const]).filter(([, shape]) => shape.length)),
})

const sameShape = (a: Shape, b: Shape) => JSON.stringify(a) === JSON.stringify(b)

/** Strips of land narrower than this between regions are only left over from painting. */
const STRIP = 8
/**
 * When a region has grown, what it gained goes on to the regions inside it, each getting
 * what is nearest to it. Land of its own that is in none of them keeps what is nearest to
 * that, so that a country with one small province can still grow without it.
 */
function handedOn(before: WorldMap, after: WorldMap, id: string): WorldMap {
  const old = regionOf(before, id)!.shape
  const gained = old.length ? cut(regionOf(after, id)!.shape, old) : []
  const children = before.regions.filter((r) => r.parentId === id && r.shape.length)
  if (!gained.length || !children.length) return after
  const own = grown(grown(cut(old, ...children.map((r) => r.shape)), -STRIP / 2), STRIP / 2)
  const shares = shared(gained, [...children.map((r) => r.shape), ...(own.length ? [own] : [])])
  return children.reduce((map, child, i) => {
    if (!shares[i].length) return map
    const next = { ...map, regions: map.regions.map((r) => (r.id === child.id ? { ...r, shape: join(r.shape, shares[i]) } : r)) }
    return handedOn(before, next, child.id)
  }, after)
}

/** Gives an area inside a region's parent to it, and away from the others in there. The parent and everything outside it stay exactly as they are. */
function allotted(map: WorldMap, id: string, parentId: string, area: Shape): WorldMap {
  const inside = new Set(regionsWithin(map, id).map((r) => r.id))
  const beside = new Set(regionsWithin(map, parentId).map((r) => r.id).filter((x) => !inside.has(x)))
  let changed = false
  const regions = map.regions.map((r) => {
    if (!beside.has(r.id)) return r
    const shape = r.id === id ? join(r.shape, area) : cut(r.shape, area)
    if (sameShape(shape, r.shape)) return r
    changed = true
    return { ...r, shape }
  })
  return changed ? handedOn(map, { ...map, regions }, id) : map
}

/** Gives an area to a region: to the ones around it as well, and away from every other. */
function claimed(map: WorldMap, id: string, area: Shape): WorldMap {
  if (!area.length) return map
  const gains = new Set([id, ...regionsAbove(map, id).map((r) => r.id)])
  const inside = new Set(regionsWithin(map, id).map((r) => r.id))
  const regions = map.regions.map((r) => {
    if (inside.has(r.id)) return r
    const shape = gains.has(r.id) ? join(r.shape, area) : cut(r.shape, area)
    return sameShape(shape, r.shape) ? r : { ...r, shape }
  })
  const sea = cut(area, allGround(map))
  return { ...withGround(map, (g, shape) => (g === 'land' && sea.length ? join(shape, sea) : shape)), regions }
}

/**
 * Paints a region. One inside another stops at the border around it, which never changes.
 * Any other makes land where it is painted on ocean, unless it is told to stay on the coast.
 * Gaps smaller than `gap` between strokes close.
 */
export function paintRegion(map: WorldMap, id: string, stroke: Shape, onLand = false, gap = 0): WorldMap {
  const kin = new Set([id, ...regionsAbove(map, id).map((r) => r.id), ...regionsWithin(map, id).map((r) => r.id)])
  const small = pits(join(regionOf(map, id)?.shape ?? [], stroke), gap)
  const gaps = small.length ? cut(small, ...map.regions.filter((r) => !kin.has(r.id)).map((r) => r.shape)) : []
  const within = overlap(gaps.length ? join(stroke, gaps) : stroke, frameShape(map.frame))
  const parent = parentOf(map, id)
  if (parent) {
    const area = overlap(within, parent.shape)
    return area.length ? allotted(map, id, parent.id, area) : map
  }
  return handedOn(map, claimed(map, id, onLand ? overlap(within, allGround(map)) : within), id)
}

/**
 * Takes an area from a region and all inside it, or from every region. Those around it keep it.
 * What then belongs to nobody is ocean again, unless the land is to stay.
 */
export function eraseRegion(map: WorldMap, id: string | undefined, stroke: Shape, keepLand = false): WorldMap {
  const loses = id === undefined ? undefined : new Set([id, ...regionsWithin(map, id).map((r) => r.id)])
  const next = { ...map, regions: map.regions.map((r) => (!loses || loses.has(r.id) ? { ...r, shape: cut(r.shape, stroke) } : r)) }
  if (keepLand) return next
  const freed = id === undefined ? stroke : cut(overlap(stroke, regionOf(map, id)?.shape ?? []), ...next.regions.map((r) => r.shape))
  return freed.length ? withGround(next, (_, shape) => cut(shape, freed)) : next
}

/** Fills the land around a point, up to the coast and the nearest borders. Null when there is only ocean, or when it is outside the region around this one. */
export function fillRegion(map: WorldMap, id: string, p: Point): WorldMap | null {
  const parent = parentOf(map, id)
  if (parent && !holds(parent.shape, p)) return null
  const kin = new Set([id, ...regionsAbove(map, id).map((r) => r.id), ...regionsWithin(map, id).map((r) => r.id)])
  const room = parent ? parent.shape : overlap(allGround(map), frameShape(map.frame))
  const area = partAt(cut(room, ...map.regions.filter((r) => !kin.has(r.id)).map((r) => r.shape)), p)
  if (!area.length) return null
  return parent ? allotted(map, id, parent.id, area) : handedOn(map, claimed(map, id, area), id)
}

/**
 * Moves a region with everything in it: the regions inside, the terrain, the places and the
 * roads. It covers what it comes to lie on. What it leaves behind is ocean, or plain land of
 * the region around it. That one never changes, so whatever would stick out of it is cut off,
 * and a place that would end up outside stays where it was.
 */
export function moveRegion(map: WorldMap, id: string, distance: Point): WorldMap {
  const region = regionOf(map, id)
  const by = roundPoint(distance)
  if (!region?.shape.length || (!by.x && !by.y)) return map
  const parent = parentOf(map, id)
  const fitting = (shape: Shape) => (parent ? overlap(shifted(shape, by), parent.shape) : shifted(shape, by))
  const old = region.shape
  const now = fitting(old)
  if (!now.length) return map

  const inside = new Set(regionsWithin(map, id).map((r) => r.id))
  const around = new Set(regionsAbove(map, id).map((r) => r.id))
  const regions = map.regions.map((r) => {
    if (r.id === id) return { ...r, shape: now }
    if (around.has(r.id)) return r
    const shape = inside.has(r.id) ? fitting(r.shape) : cut(r.shape, now)
    return sameShape(shape, r.shape) ? r : { ...r, shape }
  })

  const brought = new Map(GROUNDS.map((g) => [g, fitting(overlap(map.ground[g] ?? [], old))]))
  // Inside another region there is land wherever it was before, also in the hairlines that rounding leaves.
  const plain = parent ? join(cut(old, now), cut(now, ...brought.values())) : []
  const next = withGround(map, (g, shape) => join(cut(shape, old, now), brought.get(g)!, g === 'land' ? plain : []))

  const move = <T extends Point>(p: T): T => {
    if (!holds(old, p)) return p
    const to = roundPoint({ x: p.x + by.x, y: p.y + by.y })
    return !parent || holds(now, to) ? { ...p, ...to } : p
  }
  return { ...next, regions, places: map.places.map(move), roads: { ...map.roads, nodes: map.roads.nodes.map(move) } }
}

/** The colour that the fewest regions have, so that neighbours can be told apart. */
function rarestColour(map: WorldMap): number {
  const times = (c: number) => map.regions.filter((r) => r.colour === c).length
  return [4, 7, 1, 6, 5, 2, 3, 8].reduce((a, b) => (times(b) < times(a) ? b : a))
}

/** Puts a region in another one, or makes it first class. It brings its land along, so the ones around it grow by what they did not have. */
export function setParent(map: WorldMap, id: string, parentId: string | undefined): WorldMap {
  if (parentId === id || (parentId && regionsWithin(map, id).some((r) => r.id === parentId))) return map
  const next = { ...map, regions: map.regions.map((r) => (r.id === id ? { ...r, parentId, ...(!parentId && !r.colour && { colour: rarestColour(map) }) } : r)) }
  return claimed(next, id, regionOf(next, id)!.shape)
}

export function newRegion(map: WorldMap, parentId?: string): { map: WorldMap; id: string } {
  const id = crypto.randomUUID()
  return { id, map: { ...map, regions: [...map.regions, { id, ...(parentId ? { parentId } : { colour: rarestColour(map) }), shape: [] }] } }
}

/** What was inside it moves up a level. */
export function removeRegion(map: WorldMap, id: string): WorldMap {
  const gone = regionOf(map, id)
  if (!gone) return map
  return {
    ...map,
    regions: map.regions.flatMap((r) => (r.id === id ? [] : r.parentId === id ? [{ ...r, parentId: gone.parentId, ...(!gone.parentId && !r.colour && { colour: gone.colour }) }] : [r])),
  }
}

// Ground

/** Makes land that belongs to nobody. In the app only regions make land. */
export function addLand(map: WorldMap, stroke: Shape, gap = 0): WorldMap {
  const all = allGround(map)
  const sea = cut(overlap(join(stroke, pits(join(all, stroke), gap)), frameShape(map.frame)), all)
  return withGround(map, (g, shape) => (g === 'land' ? join(shape, sea) : shape))
}

/** Changes what the land looks like. It never makes land or takes it away, and the regions stay as they are. */
export function paintGround(map: WorldMap, ground: Ground, stroke: Shape): WorldMap {
  const area = overlap(overlap(stroke, frameShape(map.frame)), allGround(map))
  return area.length ? withGround(map, (g, shape) => (g === ground ? join(shape, area) : cut(shape, area))) : map
}

/** Changes the ground around a point as far as it is the same, up to the nearest border. */
export function fillGround(map: WorldMap, ground: Ground, p: Point): WorldMap {
  const here = GROUNDS.find((g) => holds(map.ground[g] ?? [], p))
  if (!here) return map
  const chain = regionsAt(map, p)
  const inside = chain.at(-1)
  const others = map.regions.filter((r) => !chain.includes(r)).map((r) => r.shape)
  return paintGround(map, ground, partAt(cut(inside ? overlap(map.ground[here]!, inside.shape) : map.ground[here]!, ...others), p))
}

// Places and roads

export const isSettlement = (place: MapPlace) => SETTLEMENTS.includes(place.icon)

/** The regions a place is the capital of, first class first. A capital outside its region's borders doesn't count. */
export const capitalOf = (map: WorldMap, place: MapPlace): MapRegion[] => (isSettlement(place) ? regionsAt(map, place).filter((r) => r.capitalId === place.id) : [])

/** A region has one capital, so another one stops being it. */
export const setCapital = (map: WorldMap, regionId: string, placeId: string | undefined): WorldMap => ({ ...map, regions: map.regions.map((r) => (r.id === regionId ? { ...r, capitalId: placeId } : r)) })

const withNodes = (net: RoadNet, placeId: string, change: (node: RoadNet['nodes'][number]) => RoadNet['nodes'][number]): RoadNet =>
  net.nodes.some((n) => n.placeId === placeId) ? { ...net, nodes: net.nodes.map((n) => (n.placeId === placeId ? change(n) : n)) } : net

export function movePlace(map: WorldMap, id: string, to: Point): WorldMap {
  const at = roundPoint(to)
  return {
    ...map,
    places: map.places.map((p) => (p.id === id ? { ...p, ...at } : p)),
    roads: withNodes(map.roads, id, (n) => ({ ...n, ...at })),
  }
}

export function removePlace(map: WorldMap, id: string): WorldMap {
  return {
    ...map,
    places: map.places.filter((p) => p.id !== id),
    regions: map.regions.map((r) => (r.capitalId === id ? { ...r, capitalId: undefined } : r)),
    roads: withNodes(map.roads, id, ({ placeId: _, ...n }) => n),
  }
}

export const nearestPlace = (map: WorldMap, p: Point, within: number): MapPlace | undefined =>
  map.places
    .map((place) => ({ place, d: Math.hypot(place.x - p.x, place.y - p.y) }))
    .filter(({ d }) => d <= within)
    .sort((a, b) => a.d - b.d)[0]?.place

/** Ties a line to every place it passes, whatever kind it is, also between two of its points. Several points in a row near the same place become one. */
export function snapped(map: WorldMap, points: RoadPoint[], within: number): RoadPoint[] {
  const found: RoadPoint[] = []
  points.forEach((p, i) => {
    const last = points[i - 1] ?? p
    // A quick hand leaves long gaps between points.
    const steps = Math.max(1, Math.ceil((Math.hypot(p.x - last.x, p.y - last.y) / within) * 3))
    for (let n = 1; n <= steps; n++) {
      const at = n === steps ? p : { x: last.x + ((p.x - last.x) * n) / steps, y: last.y + ((p.y - last.y) * n) / steps }
      const place = nearestPlace(map, at, within)
      if (!place) n === steps && found.push(p)
      else if (found.at(-1)?.placeId !== place.id) found.push({ x: place.x, y: place.y, placeId: place.id })
    }
  })
  return found
}

/** A length on the map in the user's own unit, once there is a scale. */
export function distanceText(map: WorldMap, length: number): string | null {
  if (!map.scale) return null
  const far = (length / map.scale.length) * map.scale.distance
  const digits = far >= 100 ? 0 : far >= 10 ? 1 : 2
  return `${Number(far.toFixed(digits))} ${map.scale.unit}`.trim()
}

// Entries

export const mapsWith = (world: World, entryId: string): WorldMap[] => world.maps.filter((m) => m.regions.some((r) => r.entryId === entryId) || m.places.some((p) => p.entryId === entryId))

/** The map without any mention of an entry that is gone. What stood for it stays, without a name. */
export function withoutEntry(map: WorldMap, entryId: string): WorldMap {
  const free = <T extends { entryId?: string }>(items: T[]): T[] => (items.some((x) => x.entryId === entryId) ? items.map((x) => (x.entryId === entryId ? { ...x, entryId: undefined } : x)) : items)
  const [regions, places] = [free(map.regions), free(map.places)]
  return regions === map.regions && places === map.places ? map : { ...map, regions, places }
}

/** Every event that involves something on the map, in the order they happen. */
export function eventsOn(world: World, map: WorldMap): Entry[] {
  const ids = new Set([...map.regions, ...map.places].flatMap((x) => x.entryId ?? []))
  return byDate(world, world.entries.filter((e) => classOf(world, e) === 'event' && e.involved?.some((id) => ids.has(id))))
}

/** Which of the other regions a group already is a part of, going by its relations. */
export function regionByRelations(world: World, map: WorldMap, entryId: string): MapRegion | undefined {
  const inside = new Set(world.relationTypes.filter((x) => x.inside).map((x) => x.id))
  const above = new Set(world.relations.filter((r) => r.from === entryId && inside.has(r.typeId)).map((r) => r.to))
  return map.regions.find((r) => r.entryId && above.has(r.entryId))
}

// Cropping

/** The largest frame of a proportion that fits in another one, around the same middle. */
export function cropped(frame: Frame, ratio: number): Frame {
  const width = Math.min(frame.width, frame.height * ratio)
  const height = width / ratio
  return { left: round(frame.left + (frame.width - width) / 2), top: round(frame.top + (frame.height - height) / 2), width: round(width), height: round(height) }
}

/** Everything on the map, also outside its frame. */
export function extentOf(map: WorldMap): Frame {
  const { frame } = map
  const b = boundsOf([...Object.values(map.ground).flat(), ...frameShape(frame), ...map.places.map((p) => [p.x, p.y])])
  return { left: b.left, top: b.top, width: b.right - b.left, height: b.bottom - b.top }
}
