import { describe, expect, it } from 'vitest'
import {
  blankMap, capitalOf, cropped, distanceText, eraseRegion, eventsOn, fillGround, fillRegion, landOf, movePlace, newRegion, newRoad, paintGround, paintRegion, regionByRelations,
  regionsAbove, regionsAt, removePlace, removeRegion, setCapital, setParent, snapped, tierOf, type WorldMap,
} from '../src/data/atlas'
import { sampleWorld } from '../src/data/sample'
import { areaOf, brushed, curveLength, cut, holds, overlap, parts, thinned, type Shape } from '../src/data/shapes'
import { CodexStore } from '../src/data/store'
import type { Repository } from '../src/data/repository'
import { framed } from '../src/ui/AtlasView'
import { scattered } from '../src/ui/AtlasMarks'

const dab = (x: number, y: number, r = 100) => brushed([{ x, y }], r)
const line = (...points: [number, number][]) => brushed(points.map(([x, y]) => ({ x, y })), 50)
const shape = (map: WorldMap, id: string) => map.regions.find((r) => r.id === id)!.shape
/** A country with a province inside it, and a second country. */
function countries() {
  let map: WorldMap = { ...blankMap('Test'), regions: ['a', 'b'].map((id) => ({ id, colour: 1, shape: [] as Shape })) }
  map = { ...map, regions: [...map.regions, { id: 'p', parentId: 'a', shape: [] }] }
  map = paintRegion(map, 'a', dab(300, 300, 200))
  map = paintRegion(map, 'b', dab(900, 300, 200))
  return paintRegion(map, 'p', dab(300, 300, 80))
}
/** What must hold after any change. */
function sound(map: WorldMap) {
  for (const r of map.regions) {
    for (const o of map.regions) {
      if (r === o) continue
      const both = areaOf(overlap(r.shape, o.shape))
      const kin = regionsAbove(map, r.id).includes(o) || regionsAbove(map, o.id).includes(r)
      if (!kin) expect(both).toBeLessThan(40)
      if (r.parentId === o.id) expect(areaOf(cut(r.shape, o.shape))).toBeLessThan(40)
    }
  }
}

describe('shapes', () => {
  it('a brush covers a circle, and a line with round ends', () => {
    expect(areaOf(dab(0, 0))).toBeCloseTo(Math.PI * 100 ** 2, -3)
    expect(areaOf(line([0, 0], [200, 0])) / (200 * 100 + Math.PI * 50 ** 2)).toBeCloseTo(1, 1)
  })
  it('a ring has a hole, and an island in the hole is a part of its own', () => {
    const ring = cut(dab(0, 0, 100), dab(0, 0, 60))
    expect(holds(ring, { x: 0, y: 0 })).toBe(false)
    const both = [...ring, ...dab(0, 0, 20)]
    expect(parts(both).map((s) => s.length).sort()).toEqual([1, 2])
  })
  it('keeps the points of a line that shape it, and the ones it is told to', () => {
    const points = [{ x: 0, y: 0 }, { x: 5, y: 0.1, placeId: 'x' }, { x: 7, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]
    expect(thinned(points, 1, (p) => !!p.placeId)).toEqual([points[0], points[1], points[3], points[4]])
    expect(curveLength([{ x: 0, y: 0 }, { x: 30, y: 40 }])).toBeCloseTo(50)
  })
})

describe('regions', () => {
  it('make land where there was ocean', () => {
    const map = countries()
    expect(holds(landOf(map), { x: 300, y: 300 })).toBe(true)
    expect(holds(landOf(map), { x: 600, y: 900 })).toBe(false)
  })
  it('never overlap, and one inside another never sticks out', () => {
    let map = paintRegion(countries(), 'p', line([300, 300], [850, 300]))
    sound(map)
    // The province took land for its country too, from the other one.
    expect(regionsAt(map, { x: 800, y: 300 }).map((r) => r.id)).toEqual(['a', 'p'])
    map = paintRegion(map, 'b', dab(320, 300, 60))
    sound(map)
    expect(regionsAt(map, { x: 320, y: 300 }).map((r) => r.id)).toEqual(['b'])
  })
  it('get their class from who they belong to', () => {
    let map = countries()
    expect(['a', 'p'].map((id) => tierOf(map, id))).toEqual([1, 2])
    map = setParent(map, 'b', 'p')
    expect(tierOf(map, 'b')).toBe(3)
    sound(map)
    // Nothing can belong to what is inside it.
    expect(setParent(map, 'a', 'b')).toBe(map)
    // Set free, it takes its land along.
    const free = setParent(countries(), 'p', undefined)
    expect(regionsAt(free, { x: 300, y: 300 }).map((r) => r.id)).toEqual(['p'])
    // And a colour of its own, to tell it from the country it left.
    expect(free.regions.find((r) => r.id === 'p')!.colour).toBe(4)
    sound(free)
  })
  it('lose what is erased along with what is inside, and leave the land', () => {
    const map = eraseRegion(countries(), 'a', dab(300, 300, 40))
    expect(regionsAt(map, { x: 300, y: 300 })).toEqual([])
    expect(holds(landOf(map), { x: 300, y: 300 })).toBe(true)
    expect(regionsAt(eraseRegion(countries(), 'p', dab(300, 300, 40)), { x: 300, y: 300 }).map((r) => r.id)).toEqual(['a'])
  })
  it('stay on the coast when told to', () => {
    const map = paintGround(blankMap(''), 'land', dab(300, 300))
    const { map: with1, id } = newRegion(map)
    expect(areaOf(shape(paintRegion(with1, id, dab(400, 300), true), id))).toBeLessThan(areaOf(dab(400, 300)) * 0.6)
  })
  it('fill up to the coast and the borders', () => {
    const land = paintGround(countries(), 'land', line([300, 300], [900, 300]))
    const { map, id } = newRegion(land)
    const next = fillRegion(map, id, { x: 600, y: 300 })!
    sound(next)
    expect(regionsAt(next, { x: 520, y: 320 }).map((r) => r.id)).toEqual([id])
    expect(regionsAt(next, { x: 300, y: 300 })[0].id).toBe('a')
    expect(fillRegion(map, id, { x: 600, y: 900 })).toBeNull()
  })
  it('stay sound through a long session of painting, erasing and moving about', () => {
    let seed = 7
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    let map = countries()
    for (const id of ['c', 'd']) map = { ...map, regions: [...map.regions, { id, parentId: id === 'c' ? 'b' : 'p', shape: [] }] }
    const ids = map.regions.map((r) => r.id)
    for (let i = 0; i < 120; i++) {
      const id = ids[next(ids.length)]
      const from = { x: next(1600), y: next(1000) }
      const stroke = brushed([from, { x: from.x + next(300) - 150, y: from.y + next(300) - 150 }], 10 + next(90))
      const what = next(10)
      map = what < 6 ? paintRegion(map, id, stroke, what === 0) : what === 6 ? eraseRegion(map, id, stroke) : what === 7 ? paintGround(map, 'forest', stroke) : what === 8 ? paintGround(map, null, stroke) : setParent(map, id, next(3) ? ids[next(ids.length)] : undefined)
      if (i % 10 === 9) sound(map)
    }
    expect(areaOf(landOf(map))).toBeGreaterThan(100000)
  })
  it('that are removed leave what was inside', () => {
    const map = removeRegion(countries(), 'a')
    expect(map.regions.map((r) => [r.id, r.parentId, r.colour])).toEqual([['b', undefined, 1], ['p', undefined, 1]])
  })
})

describe('the ground', () => {
  it('has one kind at each spot, and ocean where there is none', () => {
    let map = paintGround(blankMap(''), 'land', dab(300, 300))
    map = paintGround(map, 'forest', dab(300, 300, 50))
    expect(holds(map.ground.land!, { x: 300, y: 300 })).toBe(false)
    map = paintGround(map, null, dab(300, 300, 50))
    expect(map.ground.forest).toBeUndefined()
    expect(holds(landOf(map), { x: 300, y: 300 })).toBe(false)
  })
  it('fills what is the same, inside the borders around it', () => {
    const map = fillGround(countries(), 'forest', { x: 300, y: 300 })
    expect(areaOf(map.ground.forest!)).toBeCloseTo(areaOf(shape(map, 'p')), -2)
    const sea = fillGround(countries(), 'land', { x: 600, y: 900 })
    expect(areaOf(landOf(sea))).toBeCloseTo(1600 * 1000, -3)
  })
  it('that becomes ocean belongs to nobody', () => {
    expect(regionsAt(paintGround(countries(), null, dab(300, 300)), { x: 300, y: 300 })).toEqual([])
  })
  it('keeps every drawing where it was when more is painted', () => {
    const how = { gap: 20, margin: 4 }
    const before = scattered(dab(300, 300), how)
    const after = new Set(scattered(line([300, 300], [600, 300]).concat(dab(300, 300)).slice(1), how).map((p) => `${p.x} ${p.y}`))
    expect(before.length).toBeGreaterThan(20)
    expect(before.every((p) => after.has(`${p.x} ${p.y}`))).toBe(true)
  })
})

describe('places and roads', () => {
  const withCity = (): WorldMap => ({ ...countries(), places: [{ id: 'c', icon: 'city', x: 300, y: 300 }, { id: 'm', icon: 'mountain', x: 900, y: 300 }] })
  it('a city is the capital of any region around it, and only while it is inside', () => {
    let map = setCapital(setCapital(withCity(), 'a', 'c'), 'p', 'c')
    expect(capitalOf(map, map.places[0]).map((r) => r.id)).toEqual(['a', 'p'])
    map = movePlace(map, 'c', { x: 300, y: 450 })
    expect(capitalOf(map, map.places[0]).map((r) => r.id)).toEqual(['a'])
    expect(removePlace(map, 'c').regions.every((r) => !r.capitalId)).toBe(true)
  })
  it('a road is tied to the places it passes, and follows them', () => {
    const map = withCity()
    const points = snapped(map, [{ x: 296, y: 300 }, { x: 304, y: 300 }, { x: 600, y: 350 }, { x: 895, y: 300 }], 10)
    expect(points.map((p) => p.placeId)).toEqual(['c', undefined, 'm'])
    const next = movePlace({ ...map, roads: [newRoad(points)!] }, 'c', { x: 250, y: 260 })
    expect(next.roads[0].points[0]).toEqual({ x: 250, y: 260, placeId: 'c' })
    expect(removePlace(next, 'c').roads[0].points[0]).toEqual({ x: 250, y: 260 })
    expect(newRoad([{ x: 1, y: 1 }, { x: 1, y: 1 }])).toBeNull()
  })
})

describe('scale and frame', () => {
  it('a longer bar makes everything shorter, and the map stays the same', () => {
    const map: WorldMap = { ...blankMap(''), scale: { x: 0, y: 0, length: 200, distance: 100, unit: 'km' } }
    expect(distanceText(map, 400)).toBe('200 km')
    expect(distanceText({ ...map, scale: { ...map.scale!, length: 400 } }, 400)).toBe('100 km')
  })
  it('crops to a proportion around the middle, and keeps it while a corner is dragged', () => {
    expect(cropped({ left: 0, top: 0, width: 1600, height: 1000 }, 1)).toEqual({ left: 300, top: 0, width: 1000, height: 1000 })
    expect(framed({ left: 0, top: 0, width: 400, height: 200 }, 'nw', { x: 100, y: 0 }, 2)).toEqual({ left: 0, top: 0, width: 400, height: 200 })
    expect(framed({ left: 0, top: 0, width: 400, height: 200 }, 'se', { x: 200, y: 0 }, 2)).toEqual({ left: 0, top: 0, width: 600, height: 300 })
  })
})

describe('a map and the rest of the world', () => {
  const world = sampleWorld()
  const [map] = world.maps
  it('shows the events of what is on it', () => {
    const ids = eventsOn(world, map).map((e) => e.id)
    expect(ids).toContain('crowning')
    expect(ids).toContain('fire')
    expect(ids).not.toContain('jackdaw')
  })
  it('knows what a group is part of', () => {
    expect(regionByRelations(world, map, 'crew')?.id).toBe('wardens')
  })
  it('keeps the shape of something whose entry is deleted', () => {
    const store = new CodexStore({ save: async () => {} } as unknown as Repository, world)
    store.deleteEntry('hallin', '')
    const gone = store.world.maps[0].regions.find((r) => r.id === 'hallin')!
    expect(gone.entryId).toBeUndefined()
    expect(gone.shape.length).toBeGreaterThan(0)
  })
})
