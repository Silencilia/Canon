import { addLand, blankMap, eraseRegion, fillRegion, paintGround, paintRegion, setCapital, type Ground, type MapPlace, type WorldMap } from './atlas'
import { addRoad, NO_ROADS, type RoadPoint } from './roads'
import { brushed, curves, natural, type Point } from './shapes'

/** The map of the sample world, painted with the same brushes a user has. */

type Stroke = [radius: number, ...points: [x: number, y: number][]]

/** Paints with the edge a brush has. It is the same every time. */
function stroke([radius, ...points]: Stroke) {
  const path = points.map(([x, y]): Point => ({ x, y }))
  const dots = path.length < 2 ? path : curves(path).flatMap(([a, b, c, d]) => {
    const n = Math.ceil(Math.hypot(d.x - a.x, d.y - a.y) / (radius * 0.55))
    return Array.from({ length: n + 1 }, (_, i) => {
      const [t, u] = [i / n, 1 - i / n]
      const on = (k: 'x' | 'y') => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k]
      return { x: on('x'), y: on('y') }
    })
  })
  return natural(brushed(dots, radius), radius, 0.6)
}

const GROUND: [Ground, Stroke][] = [
  // A long coast in the west, and a bay in the south.
  ['land', [150, [430, 230], [690, 200], [980, 210], [1240, 250]]],
  ['land', [170, [420, 400], [640, 480], [900, 460], [1180, 430]]],
  ['land', [120, [360, 610], [480, 720], [560, 800]]],
  ['land', [130, [760, 640], [980, 690], [1130, 640]]],
  ['land', [60, [300, 470], [262, 560], [300, 650]]],
  ['land', [90, [560, 580], [700, 610]]],
  ['land', [45, [620, 700], [660, 700]]],
  ['land', [46, [1330, 420], [1400, 500], [1392, 590]]],
  ['land', [40, [170, 800], [215, 842]]],
  ['snow', [92, [360, 150], [600, 128], [860, 146], [1100, 130], [1290, 190]]],
  ['land', [70, [1180, 760], [1010, 800], [860, 760]]],
  ['grass', [58, [470, 650], [490, 740]]],
  ['grass', [50, [930, 420], [960, 480]]],
  ['mountains', [44, [1090, 300], [1150, 380], [1210, 470], [1190, 540]]],
  ['hills', [34, [1010, 330], [1040, 420], [1080, 520]]],
  ['forest', [52, [330, 400], [420, 470], [410, 560]]],
  ['forest', [40, [900, 640], [1000, 700]]],
  ['marsh', [34, [560, 690], [610, 610]]],
  ['water', [9, [742, 236], [752, 310], [716, 380], [728, 452], [690, 540], [676, 660], [664, 760]]],
  ['water', [30, [880, 520], [930, 540]]],
]

const PLACES: MapPlace[] = [
  { id: 'askeford', entryId: 'askeford', icon: 'city', x: 690, y: 430 },
  { id: 'drying', entryId: 'drying', icon: 'building', x: 610, y: 352 },
  { id: 'orrery', entryId: 'orrery', icon: 'landmark', x: 856, y: 330 },
  { id: 'shelf', entryId: 'shelf', icon: 'mountain', x: 580, y: 222 },
  { id: 'camp', icon: 'village', x: 392, y: 272 },
  { id: 'harbour', icon: 'port', x: 520, y: 850 },
]
const at = (id: string) => {
  const { x, y } = PLACES.find((p) => p.id === id)!
  return { x, y, placeId: id }
}

const ROADS: RoadPoint[][] = [
  [at('harbour'), { x: 470, y: 720 }, { x: 540, y: 580 }, at('askeford')],
  [at('askeford'), at('drying'), { x: 600, y: 290 }, at('shelf'), at('camp')],
  [at('askeford'), { x: 780, y: 410 }, at('orrery')],
  // It meets the coast road on its way.
  [at('camp'), { x: 372, y: 400 }, { x: 430, y: 520 }, { x: 540, y: 580 }],
]

export function sampleMap(): WorldMap {
  let map: WorldMap = {
    ...blankMap('The river country'),
    id: 'river-country',
    scale: { x: 1180, y: 930, length: 240, distance: 60, unit: 'miles' },
    regions: [
      { id: 'towns', entryId: 'towns', colour: 3, shape: [] },
      { id: 'hallin', entryId: 'hallin', colour: 1, shape: [] },
      { id: 'wardens', entryId: 'wardens', parentId: 'towns', shape: [] },
      { id: 'crew', entryId: 'crew', parentId: 'wardens', shape: [] },
    ],
    places: PLACES,
    roads: ROADS.reduce((net, road) => addRoad(net, road, 8), NO_ROADS),
  }
  for (const [ground, s] of GROUND) map = ground === 'land' ? addLand(map, stroke(s), s[0] ** 2 * 0.6) : paintGround(map, ground, stroke(s))
  const paint = (id: string, s: Stroke) => {
    map = paintRegion(map, id, stroke(s), true, s[0] ** 2 * 0.6)
  }
  paint('hallin', [150, [960, 260], [1040, 400], [1240, 420], [1080, 620], [980, 700], [1000, 800]])
  paint('hallin', [60, [860, 330], [900, 340]])
  paint('hallin', [120, [1240, 250], [1360, 520]])
  // The rest of the land, and the island, go to the Free Towns. The ice belongs to nobody.
  map = fillRegion(map, 'towns', { x: 480, y: 500 }) ?? map
  map = fillRegion(map, 'towns', { x: 190, y: 820 }) ?? map
  map = eraseRegion(map, undefined, stroke([90, [300, 20], [1400, 20]]), true)
  map = eraseRegion(map, undefined, stroke([95, [230, 90], [420, 95], [620, 90], [860, 120], [1100, 95], [1400, 120]]), true)
  paint('wardens', [95, [340, 300], [520, 340], [650, 320]])
  paint('crew', [62, [380, 250], [580, 240]])
  map = setCapital(map, 'towns', 'askeford')
  return setCapital(map, 'crew', 'camp')
}
