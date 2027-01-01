import { describe, expect, it } from 'vitest'
import {
  addLand, blankMap, bordersOf, capitalOf, cropped, distanceText, eraseRegion, eventsOn, fillGround, fillRegion, GROUNDS, landOf, mouthsOf, movePlace, moveRegion, newRegion, paintGround, paintRegion, regionByRelations,
  regionsAbove, regionsAt, removePlace, removeRegion, setCapital, setParent, snapped, tierOf, type WorldMap,
} from '../src/data/atlas'
import { migrate } from '../src/data/migrate'
import { sampleWorld } from '../src/data/sample'
import { addRoad, eraseRoads, joinPlace, lengthOf, linkId, moveNode, networkOf, NO_ROADS, piecesOf, removeNode, stretchOf } from '../src/data/roads'
import { areaOf, brushed, centreOf, curveLength, cut, depths, holds, natural, overlap, parts, thinned, type Shape } from '../src/data/shapes'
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
    map = paintRegion(map, 'b', dab(320, 300, 60))
    sound(map)
    expect(regionsAt(map, { x: 320, y: 300 }).map((r) => r.id)).toEqual(['b'])
  })
  it('inside another one never change the border around them, whatever tool is used', () => {
    let map = countries()
    map = { ...map, regions: [...map.regions, { id: 'q', parentId: 'p', shape: [] }, { id: 's', parentId: 'a', shape: [] }] }
    map = addLand(map, line([300, 300], [300, 700]))
    // Over the coast, over free land and into the other country.
    const far = natural(brushed([{ x: 300, y: 700 }, { x: 300, y: 300 }, { x: 900, y: 300 }], 50), 50, 0.6)
    for (const onLand of [false, true]) {
      const next = paintRegion(map, 'p', far, onLand, 1000)
      expect(next.ground).toBe(map.ground)
      for (const id of ['a', 'b']) expect(shape(next, id)).toBe(shape(map, id))
      expect(regionsAt(next, { x: 460, y: 300 }).map((r) => r.id)).toEqual(['a', 'p'])
      expect(regionsAt(next, { x: 300, y: 650 })).toEqual([])
      sound(next)
      // Two levels down as well, and beside a neighbour, which does give way.
      const deep = paintRegion(next, 'q', far, onLand, 1000)
      for (const id of ['a', 'p', 'b']) expect(shape(deep, id)).toBe(shape(next, id))
      const beside = paintRegion(deep, 's', dab(300, 300, 60), onLand)
      expect(shape(beside, 'a')).toBe(shape(map, 'a'))
      expect(regionsAt(beside, { x: 300, y: 300 }).map((r) => r.id)).toEqual(['a', 's'])
      sound(beside)
    }
    const filled = fillRegion(map, 's', { x: 460, y: 300 })!
    const erased = eraseRegion(filled, 's', far)
    for (const next of [filled, erased]) {
      expect(shape(next, 'a')).toEqual(shape(map, 'a'))
      expect(areaOf(landOf(next))).toBe(areaOf(landOf(map)))
    }
    // Wholly outside, or before there is anything around it, nothing happens.
    expect(paintRegion(map, 'p', dab(900, 300))).toBe(map)
    expect(fillRegion(map, 'p', { x: 900, y: 300 })).toBeNull()
    expect(paintRegion({ ...map, regions: [{ id: 'x', shape: [] }, { id: 'y', parentId: 'x', shape: [] }] }, 'y', dab(300, 300)).regions[1].shape).toEqual([])
  })
  it('that grow hand the new land to the nearest regions inside them', () => {
    const at = (map: WorldMap, x: number, y: number) => regionsAt(map, { x, y }).map((r) => r.id)
    // A country of two halves, and the eastern one has a district that fills it.
    let map: WorldMap = { ...blankMap(''), regions: [{ id: 'a', shape: [] }, ...['w', 'e'].map((id) => ({ id, parentId: 'a', shape: [] as Shape })), { id: 'd', parentId: 'e', shape: [] }] }
    map = paintRegion(map, 'a', [[300, 300, 700, 300, 700, 500, 300, 500]])
    map = paintRegion(map, 'w', [[300, 300, 500, 300, 500, 500, 300, 500]])
    for (const id of ['e', 'd']) map = paintRegion(map, id, [[500, 300, 700, 300, 700, 500, 500, 500]])
    const south = paintRegion(map, 'a', [[320, 450, 680, 450, 680, 600, 320, 600]])
    sound(south)
    expect(at(south, 340, 580)).toEqual(['a', 'w'])
    expect(at(south, 470, 580)).toEqual(['a', 'w'])
    expect(at(south, 530, 580)).toEqual(['a', 'e', 'd'])
    // Nothing is left over.
    expect(areaOf(cut(shape(south, 'a'), shape(south, 'w'), shape(south, 'd')))).toBeLessThan(5)
    // An island goes to the nearest one as a whole.
    expect(at(paintRegion(map, 'a', dab(850, 400, 60)), 890, 400)).toEqual(['a', 'e', 'd'])
    // Painting over what it has already changes nothing inside.
    expect(shape(paintRegion(map, 'a', dab(500, 400, 60)), 'w')).toBe(shape(map, 'w'))
    // Land that is in no province stays so where it grows.
    const free = { ...map, regions: map.regions.filter((r) => r.id === 'a' || r.id === 'w') }
    const both = paintRegion(free, 'a', [[320, 450, 680, 450, 680, 600, 320, 600]])
    expect(at(both, 340, 580)).toEqual(['a', 'w'])
    expect(at(both, 660, 580)).toEqual(['a'])
  })
  it('move with everything in them, over what is there, and leave ocean behind', () => {
    let map = paintGround(countries(), 'forest', dab(300, 300, 40))
    map = { ...map, places: [{ id: 'in', icon: 'city', x: 300, y: 300 }, { id: 'out', icon: 'city', x: 900, y: 300 }], roads: addRoad(NO_ROADS, [{ x: 300, y: 300, placeId: 'in' }, { x: 900, y: 300, placeId: 'out' }], 5) }
    const next = moveRegion(map, 'a', { x: 300, y: 50 })
    sound(next)
    expect(areaOf(shape(next, 'a'))).toBeCloseTo(areaOf(shape(map, 'a')), 0)
    expect(holds(landOf(next), { x: 200, y: 300 })).toBe(false)
    expect(regionsAt(next, { x: 600, y: 350 }).map((r) => r.id)).toEqual(['a', 'p'])
    expect(holds(next.ground.forest!, { x: 600, y: 350 })).toBe(true)
    expect(holds(next.ground.forest!, { x: 300, y: 300 })).toBe(false)
    // The neighbour gives way.
    expect(regionsAt(next, { x: 760, y: 350 }).map((r) => r.id)).toEqual(['a'])
    expect(next.places.map((p) => [p.x, p.y])).toEqual([[600, 350], [900, 300]])
    expect(next.roads.nodes.find((n) => n.placeId === 'in')).toMatchObject({ x: 600, y: 350 })
    expect(next.roads.links).toEqual(map.roads.links)
  })
  it('inside another one move within its border, and leave its plain land behind', () => {
    let map = countries()
    map = { ...map, regions: [...map.regions, { id: 's', parentId: 'a', shape: [] }], places: [{ id: 'west', icon: 'city', x: 240, y: 300 }, { id: 'east', icon: 'city', x: 360, y: 300 }] }
    map = paintGround(paintRegion(map, 's', dab(430, 300, 50)), 'forest', dab(300, 300, 70))
    const next = moveRegion(map, 'p', { x: 150, y: 0 })
    sound(next)
    for (const id of ['a', 'b']) expect(shape(next, id)).toBe(shape(map, id))
    expect(areaOf(landOf(next))).toBeCloseTo(areaOf(landOf(map)), 0)
    expect(regionsAt(next, { x: 250, y: 300 }).map((r) => r.id)).toEqual(['a'])
    expect(holds(next.ground.land!, { x: 250, y: 300 })).toBe(true)
    expect(holds(next.ground.forest!, { x: 450, y: 300 })).toBe(true)
    // It covers its neighbour, and is cut off at the coast.
    expect(regionsAt(next, { x: 430, y: 300 }).map((r) => r.id)).toEqual(['a', 'p'])
    expect(areaOf(shape(next, 'p'))).toBeLessThan(areaOf(shape(map, 'p')))
    expect(next.places.map((p) => p.x)).toEqual([390, 360])
    // Wholly outside, or nowhere, nothing happens.
    expect(moveRegion(map, 'p', { x: 600, y: 0 })).toBe(map)
    expect(moveRegion(map, 'p', { x: 0, y: 0 })).toBe(map)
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
  it('lose what is erased along with what is inside, and the land unless it is kept', () => {
    const at = { x: 300, y: 300 }
    expect(holds(landOf(eraseRegion(countries(), 'a', dab(300, 300, 40))), at)).toBe(false)
    // The country around a province still has the land.
    expect(holds(landOf(eraseRegion(countries(), 'p', dab(300, 300, 40))), at)).toBe(true)
    // A stroke past the coast or over a neighbour leaves both alone.
    const past = eraseRegion(countries(), 'a', line([300, 300], [900, 300]))
    expect(shape(past, 'b')).toEqual(shape(countries(), 'b'))
    expect(holds(landOf(past), { x: 900, y: 300 })).toBe(true)
    const map = eraseRegion(countries(), 'a', dab(300, 300, 40), true)
    expect(regionsAt(map, { x: 300, y: 300 })).toEqual([])
    expect(holds(landOf(map), { x: 300, y: 300 })).toBe(true)
    expect(regionsAt(eraseRegion(countries(), 'p', dab(300, 300, 40)), { x: 300, y: 300 }).map((r) => r.id)).toEqual(['a'])
  })
  it('stay on the coast when told to', () => {
    const map = addLand(blankMap(''), dab(300, 300))
    const { map: with1, id } = newRegion(map)
    expect(areaOf(shape(paintRegion(with1, id, dab(400, 300), true), id))).toBeLessThan(areaOf(dab(400, 300)) * 0.6)
  })
  it('fill up to the coast and the borders', () => {
    const land = addLand(countries(), line([300, 300], [900, 300]))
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
      const size = 10 + next(90)
      const stroke = natural(brushed([from, { x: from.x + next(300) - 150, y: from.y + next(300) - 150 }], size), size, 0.6)
      const what = next(10)
      map = what < 6 ? paintRegion(map, id, stroke, what === 0, 2000) : what === 6 ? eraseRegion(map, id, stroke) : what === 7 ? paintGround(map, 'forest', stroke) : what === 8 ? (i % 2 ? moveRegion(map, id, { x: next(400) - 200, y: next(400) - 200 }) : eraseRegion(map, undefined, stroke)) : setParent(map, id, next(3) ? ids[next(ids.length)] : undefined)
      if (i % 10 === 9) sound(map)
    }
    expect(areaOf(landOf(map))).toBeGreaterThan(100000)
  })
  it('that are removed leave what was inside', () => {
    const map = removeRegion(countries(), 'a')
    expect(map.regions.map((r) => [r.id, r.parentId, r.colour])).toEqual([['b', undefined, 1], ['p', undefined, 1]])
  })
})

describe('borders', () => {
  it('are drawn where land meets land, and the coast is left to be the coast', () => {
    const flat = (map: WorldMap, id: string) => bordersOf(map).get(id)!.flat()
    expect(flat(countries(), 'a')).toEqual([])
    expect(flat(countries(), 'p').length).toBeGreaterThan(20)
    // Beside unclaimed land there is a border, but only on that side.
    const xs = flat(addLand(countries(), dab(500, 300)), 'a').filter((_, i) => i % 2 === 0)
    expect(xs.length).toBeGreaterThan(5)
    expect(Math.min(...xs)).toBeGreaterThan(400)
    // A river to the sea changes nothing about it.
    expect(flat(paintGround(countries(), 'water', line([300, 300], [300, 600])), 'a')).toEqual([])
  })
})

describe('the centre of a region', () => {
  it('is in the middle of its largest part, and always inside it', () => {
    const island = [[900, 0, 950, 0, 950, 50, 900, 50]]
    expect(centreOf([[100, 100, 500, 100, 500, 300, 100, 300], ...island])).toEqual({ x: 300, y: 200 })
    // A country around a bay has its centre of mass in the water.
    const bay = [[0, 0, 600, 0, 600, 600, 500, 600, 500, 100, 100, 100, 100, 600, 0, 600]]
    expect(holds(bay, centreOf(bay)!)).toBe(true)
    expect(centreOf([])).toBeNull()
  })
})

describe('a natural edge', () => {
  it('stays about where the brush was, is the same every time, and is much longer', () => {
    const [plain, coast] = [dab(300, 300), natural(dab(300, 300), 100, 0.6)]
    expect(natural(dab(300, 300), 100, 0.6)).toEqual(coast)
    expect(areaOf(coast) / areaOf(plain)).toBeCloseTo(1, 0)
    expect(coast[0].length).toBeGreaterThan(plain[0].length)
    expect(natural(plain, 100, 0)).toBe(plain)
  })
  it('knows how deep inside a point is', () => {
    const deep = depths(dab(300, 300), 2)
    expect(deep({ x: 300, y: 300 }) / 100).toBeCloseTo(1, 0)
    expect(deep({ x: 390, y: 300 })).toBeLessThan(15)
    expect(deep({ x: 410, y: 300 })).toBe(0)
  })
})

describe('the ground', () => {
  it('that is cleared is plain land, in the same region, and the coast stays', () => {
    let map = paintGround(countries(), 'forest', dab(300, 300, 50))
    map = paintGround(map, 'water', dab(400, 300, 30))
    const before = areaOf(landOf(map)) + areaOf(map.ground.water!)
    const next = paintGround(map, 'land', line([300, 300], [2000, 300]))
    expect(areaOf(next.ground.forest ?? [])).toBeLessThan(areaOf(map.ground.forest!) / 10)
    expect(next.ground.water).toBeUndefined()
    expect(areaOf(landOf(next)) / before).toBeCloseTo(1, 3)
    expect(next.regions).toEqual(map.regions)
  })
  it('has one kind at each spot, and ocean where there is none', () => {
    let map = addLand(blankMap(''), dab(300, 300))
    map = paintGround(map, 'forest', dab(300, 300, 50))
    expect(holds(map.ground.land!, { x: 300, y: 300 })).toBe(false)
    expect(areaOf(landOf(map))).toBeCloseTo(areaOf(dab(300, 300)), -2)
  })
  it('fills what is the same, inside the borders around it', () => {
    const map = fillGround(countries(), 'forest', { x: 300, y: 300 })
    expect(areaOf(map.ground.forest!)).toBeCloseTo(areaOf(shape(map, 'p')), -2)
    const before = countries()
    expect(fillGround(before, 'land', { x: 600, y: 900 })).toBe(before)
  })
  it('opens water that comes close to the ocean, and leaves a lake closed', () => {
    const lake = paintGround(countries(), 'water', dab(300, 300, 30))
    expect(mouthsOf(lake)).toEqual([])
    const river = paintGround(countries(), 'water', brushed([{ x: 300, y: 300 }, { x: 492, y: 300 }], 5))
    expect(holds(mouthsOf(river), { x: 498, y: 300 })).toBe(true)
    expect(holds(mouthsOf(river), { x: 400, y: 300 })).toBe(false)
  })
  it('never makes land or takes it away', () => {
    const before = countries()
    for (const g of GROUNDS) {
      const next = paintGround(before, g, line([100, 300], [1100, 300]))
      const all = Object.values(next.ground).reduce((sum, s) => sum + areaOf(s), 0)
      expect(all / areaOf(landOf(before))).toBeCloseTo(1, 3)
      expect(next.regions).toBe(before.regions)
    }
    expect(paintGround(before, 'land', dab(600, 900))).toBe(before)
  })
  it('keeps every drawing where it was when more is painted', () => {
    const how = { gap: 20, margin: 4, kinds: 2 }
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
    // Also when the hand is quick, and there is no point near the place.
    const ruins: WorldMap = { ...map, places: [...map.places, { id: 'r', icon: 'ruins', x: 500, y: 305 }] }
    expect(snapped(ruins, [{ x: 300, y: 300 }, { x: 900, y: 300 }], 10).map((p) => p.placeId)).toEqual(['c', 'r', 'm'])
    const next = movePlace({ ...map, roads: addRoad(NO_ROADS, points, 10) }, 'c', { x: 250, y: 260 })
    expect(next.roads.nodes[0]).toMatchObject({ x: 250, y: 260, placeId: 'c' })
    expect(removePlace(next, 'c').roads.nodes[0]).not.toHaveProperty('placeId')
    expect(addRoad(NO_ROADS, [{ x: 1, y: 1 }, { x: 1, y: 1 }], 10)).toBe(NO_ROADS)
  })
})

describe('the road network', () => {
  const across = addRoad(NO_ROADS, [{ x: 0, y: 100 }, { x: 200, y: 100 }], 5)
  const cross = addRoad(across, [{ x: 100, y: 0 }, { x: 100, y: 200 }], 5)
  const degree = (net: typeof cross, id: string) => net.links.filter((l) => l.includes(id)).length
  it('joins roads where they cross and where they touch', () => {
    expect(cross.nodes).toHaveLength(5)
    expect(cross.links).toHaveLength(4)
    expect(cross.nodes.filter((n) => degree(cross, n.id) === 4)).toMatchObject([{ x: 100, y: 100 }])
    const tee = addRoad(across, [{ x: 60, y: 200 }, { x: 60, y: 103 }], 5)
    expect(tee.nodes.filter((n) => degree(tee, n.id) === 3)).toMatchObject([{ x: 60, y: 100 }])
    // Segment by segment is the same as in one go.
    const parts = addRoad(across, [{ x: 200, y: 100 }, { x: 300, y: 150 }], 5)
    expect(parts.nodes).toHaveLength(3)
    expect(stretchOf(parts, parts.links[0])).toHaveLength(2)
  })
  it('does not double a road that is drawn over itself', () => {
    expect(addRoad(across, [{ x: 1, y: 101 }, { x: 199, y: 99 }], 5).links).toHaveLength(1)
  })
  it('crosses one road twice, and closes a loop', () => {
    const bow = addRoad(across, [{ x: 50, y: 50 }, { x: 100, y: 150 }, { x: 150, y: 50 }], 5)
    expect(bow.nodes.filter((n) => degree(bow, n.id) === 4)).toHaveLength(2)
    const loop = addRoad(NO_ROADS, [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 2, y: 2 }], 5)
    expect([loop.nodes.length, loop.links.length]).toEqual([3, 3])
    expect(piecesOf(loop)).toHaveLength(3)
  })
  it('loses what is erased and keeps the rest joined', () => {
    const cutOnce = eraseRoads(cross, dab(50, 100, 10))
    expect(lengthOf(piecesOf(cutOnce))).toBeCloseTo(380, -1)
    expect(networkOf(cutOnce, cutOnce.links.find((l) => cutOnce.nodes.find((n) => n.id === l[0] && n.y === 0))!).pieces).toHaveLength(4)
    expect(eraseRoads(cross, dab(500, 500, 10))).toBe(cross)
    const middle = cross.nodes.find((n) => n.x === 100 && n.y === 100)!
    expect(removeNode(cross, middle.id)).toEqual(NO_ROADS)
  })
  it('leads through a place that is put on it, or moved onto it', () => {
    const net = joinPlace(across, { id: 'ruins', x: 80, y: 108 }, 15)
    expect(net.nodes.find((n) => n.placeId === 'ruins')).toMatchObject({ x: 80, y: 108 })
    expect(net.links).toHaveLength(2)
    expect(joinPlace(across, { id: 'ruins', x: 80, y: 130 }, 15)).toBe(across)
    // One that has a road of its own joins the two.
    const two = addRoad(across, [{ x: 100, y: 300 }, { x: 100, y: 105, placeId: 'mine' }], 1)
    const joined = joinPlace(two, { id: 'mine', x: 100, y: 105 }, 15)
    expect(networkOf(joined, joined.links[0]).nodes).toHaveLength(4)
    // And again changes nothing.
    expect(joinPlace(joined, { id: 'mine', x: 100, y: 105 }, 15)).toBe(joined)
  })
  it('joins a point that is dragged onto another road', () => {
    const two = addRoad(across, [{ x: 50, y: 300 }, { x: 50, y: 200 }], 5)
    const end = two.nodes.find((n) => n.y === 200)!
    const next = moveNode(two, end.id, { x: 51, y: 102 }, 5)
    expect(next.links).toHaveLength(3)
    expect(new Set(next.links.map(linkId)).size).toBe(3)
    expect(networkOf(next, next.links[0]).nodes).toHaveLength(4)
  })
})

it('a world saved when roads were still separate opens with a network', () => {
  const world = sampleWorld()
  const saved = { ...world, maps: [{ ...world.maps[0], roads: [{ id: 'x', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }, { id: 'y', points: [{ x: 50, y: -50 }, { x: 50, y: 50 }] }] }, { ...blankMap('Empty'), roads: [] }] }
  const [first, empty] = migrate(saved).maps
  expect(first.roads.links).toHaveLength(4)
  expect(empty.roads).toEqual(NO_ROADS)
  // One that is up to date already is left alone.
  expect(migrate(world).maps).toBe(world.maps)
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
