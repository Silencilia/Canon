import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as Press } from 'react'
import {
  blankMap, capitalOf, colourOf, cropped, distanceText, eraseRegion, eventsOn, extentOf, fillGround, fillRegion, GROUNDS, inFrame, movePlace, nearestPlace, newRegion, newRoad,
  paintGround, paintRegion, PLACE_ICONS, regionsAt, removePlace, removeRegion, snapped, tierOf,
  type Frame, type Ground, type MapPlace, type MapRegion, type PlaceIcon, type RoadPoint, type WorldMap,
} from '../data/atlas'
import { formatRange } from '../data/dates'
import { byDate } from '../data/derive'
import { brushed, curvePath, cut, middleOf, roundPoint, thinned, type Point } from '../data/shapes'
import { classOf, mainName, titleOf, type Entry } from '../data/types'
import { t } from '../i18n'
import { AtlasPanel, regionTree, type Thing } from './AtlasPanel'
import { extent, GROUND_NAMES, GroundLayer, pathOf, PLACE_NAMES, PlaceSign, signPath } from './AtlasMarks'
import { useCanon, usePreference } from './context'
import { DRAG } from './EntryTree'
import { Icon, type IconName } from './Icon'
import { PlacesNav } from './PlacesView'
import { WritingLanguage } from './Writing'

type Tool = 'select' | 'regions' | 'ground' | 'places' | 'roads' | 'scale' | 'crop'
export const TOOLS: [Tool, IconName, string][] = [
  ['select', 'pointer', 'Select and move'],
  ['ground', 'ground', 'Paint the land'],
  ['regions', 'regions', 'Paint regions'],
  ['places', 'places', 'Add places'],
  ['roads', 'road', 'Draw roads'],
  ['scale', 'scale', 'Scale'],
  ['crop', 'crop', 'Crop'],
]
type Way = 'brush' | 'bucket' | 'eraser'

/** How wide a border is on the screen, by class. */
const BORDERS = [3.4, 1.9, 1.1, 0.7]
const borderOf = (tier: number) => BORDERS[Math.min(tier, BORDERS.length) - 1]
/** The radius of a place, and how close something has to come to snap to it. Both in pixels of the screen. */
const PLACE = 12
const SNAP = 16

/** The proportions a map can be cropped to. */
const RATIOS = ['16:9', '3:2', '4:3', '1:1', '2:1', '9:16'] as const
const ratioOf = (words: string) => {
  const [w, h] = words.split(':').map(Number)
  return w > 0 && h > 0 ? w / h : null
}

interface Camera {
  left: number
  top: number
  /** How many units of the map one pixel covers. */
  unit: number
}

/** What a press on the map is doing until it is let go. */
type Drag =
  | { does: 'pan'; x: number; y: number; camera: Camera; moved: boolean; target: Element }
  | { does: 'place'; id: string; from: Point; moved: boolean }
  | { does: 'paint'; points: Point[] }
  | { does: 'road'; points: Point[] }
  | { does: 'point'; road: string; index: number; moved: boolean }
  | { does: 'scale'; part: 'bar' | 'end'; from: Point; x: number; y: number; length: number; moved: boolean }
  | { does: 'frame'; corner: string; from: Point; frame: Frame }

export function AtlasView() {
  const { store, world, place, go, lang } = useCanon()
  const map = world.maps.find((m) => m.id === place.mapId) ?? world.maps[0]
  const [listed, setListed] = usePreference('map-list', true)
  return (
    <div className="entries-view atlas-view" data-folded={!listed || undefined}>
      {listed && <PlacesNav currentId={place.entryId} mapId={map?.id} />}
      {map ? (
        <Atlas key={map.id} map={map} listed={listed} onList={() => setListed(!listed)} />
      ) : (
        <main className="page">
          <p className="quiet">{t('No maps yet. On a map you paint land and countries, and link them to your entries.')}</p>
          <p className="first-map">
            <button
              onClick={() => {
                const made = blankMap(lang === 'zh' ? '世界地图' : 'World map')
                store.add('maps', made)
                go({ mapId: made.id })
              }}
            >
              {t('New map')}
            </button>
          </p>
        </main>
      )}
    </div>
  )
}

function Atlas({ map, listed, onList }: { map: WorldMap; listed: boolean; onList(): void }) {
  const { store, world, place, go, lang } = useCanon()
  const [tool, setToolNow] = useState<Tool>('select')
  const [way, setWay] = useState<Way>('brush')
  const [size, setSize] = usePreference('map-brush', 45)
  const [onLand, setOnLand] = usePreference('map-on-land', false)
  const [ground, setGround] = useState<Ground | null>('land')
  const [icon, setIcon] = useState<PlaceIcon>('city')
  /** An entry that the next place on the map will stand for. */
  const [placing, setPlacing] = useState<string | null>(null)
  const [line, setLine] = useState<'freehand' | 'points'>('freehand')
  const [snap, setSnap] = usePreference('map-snap', true)
  const [showEvents, setShowEvents] = usePreference('map-events', true)
  const [picked, setPicked] = useState<(Thing & { entryId?: string }) | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [road, setRoad] = useState<RoadPoint[]>([])
  const [cursor, setCursor] = useState<Point | null>(null)
  const [crop, setCrop] = useState<Frame | null>(null)
  const [ratio, setRatio] = useState('')
  const [card, setCard] = useState<{ at: Point; events: Entry[] } | null>(null)
  const [pointed, setPointed] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  /** Goes up when the panel should ask for a name again. */
  const [asked, setAsked] = useState(0)
  const svg = useRef<SVGSVGElement>(null)

  // Selecting something linked selects its entry as well, so the address and the list beside the map follow.
  const entry = store.get(place.entryId)
  const has = (x: Thing) => x.kind === 'scale' ? !!map.scale : [map.regions, map.places, map.roads].some((list) => list.some((y) => y.id === x.id))
  const thing = useMemo((): Thing | null => {
    if (picked && picked.entryId === place.entryId && has(picked)) return picked
    if (!entry) return null
    const region = map.regions.find((r) => r.entryId === entry.id)
    const spot = map.places.find((p) => p.entryId === entry.id)
    return spot ? { kind: 'place', id: spot.id } : region ? { kind: 'region', id: region.id } : null
  }, [picked, place.entryId, entry, map])
  const region = thing?.kind === 'region' ? map.regions.find((r) => r.id === thing.id) : undefined
  const select = (next: Thing | null, from: WorldMap = map) => {
    const linked = [...from.regions, ...from.places].find((x) => x.id === next?.id)?.entryId
    setPicked(next && { ...next, entryId: linked })
    if (place.entryId !== linked) go({ entryId: linked })
  }

  // Every step on the map can be taken back, as long as the map stays open.
  const history = useRef<{ past: WorldMap[]; future: WorldMap[] }>({ past: [], future: [] })
  const latest = () => store.world.maps.find((m) => m.id === map.id) ?? map
  const put = (next: WorldMap) => store.change((w) => ({ ...w, maps: w.maps.map((m) => (m.id === map.id ? next : m)) }))
  const edit = (change: (map: WorldMap) => WorldMap) => {
    const now = latest()
    const next = change(now)
    if (next === now) return
    history.current = { past: [...history.current.past.slice(-99), now], future: [] }
    put(next)
  }
  const step = (from: 'past' | 'future') => {
    const back = history.current[from].at(-1)
    if (!back) return
    const to = from === 'past' ? 'future' : 'past'
    const now = latest()
    history.current = { ...history.current, [from]: history.current[from].slice(0, -1), [to]: [...history.current[to], now] }
    // The name is typed and not drawn, so it stays.
    put({ ...back, name: now.name })
  }

  const setTool = (next: Tool) => {
    setToolNow(next)
    setPlacing(null)
    setRoad([])
    setSaid('')
    setCrop(next === 'crop' ? map.frame : null)
    if (next === 'crop') setCamera(null)
    if (next !== 'regions' && next !== 'ground') setCursor(null)
  }

  // The camera
  const [view, setView] = useState({ width: 900, height: 640 })
  const [camera, setCamera] = useState<Camera | null>(null)
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setView({ width: e.contentRect.width || 1, height: e.contentRect.height || 1 }))
    observer.observe(svg.current!)
    return () => observer.disconnect()
  }, [])
  const whole = useMemo(() => (tool === 'crop' ? extentOf(map) : map.frame), [tool === 'crop', map.frame])
  const fit = useMemo((): Camera => {
    const unit = Math.max(whole.width / view.width, whole.height / view.height) * (tool === 'crop' ? 1.15 : 1.02)
    return { left: whole.left + (whole.width - view.width * unit) / 2, top: whole.top + (whole.height - view.height * unit) / 2, unit }
  }, [whole, view, tool === 'crop'])
  const cam = camera ?? fit
  const k = cam.unit
  const onScreen = (e: { clientX: number; clientY: number }): Point => {
    const b = svg.current!.getBoundingClientRect()
    return { x: e.clientX - b.left, y: e.clientY - b.top }
  }
  const toMap = (p: Point): Point => ({ x: cam.left + p.x * k, y: cam.top + p.y * k })
  const toScreen = (p: Point): Point => ({ x: (p.x - cam.left) / k, y: (p.y - cam.top) / k })
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => {
    e.preventDefault()
    const p = onScreen(e)
    const unit = Math.min(fit.unit * 2, Math.max(0.08, k * Math.exp(e.deltaY * 0.0015)))
    setCamera({ left: cam.left + p.x * (k - unit), top: cam.top + p.y * (k - unit), unit })
    setCard(null)
  }
  useEffect(() => {
    const el = svg.current!
    const on = (e: WheelEvent) => wheel.current(e)
    el.addEventListener('wheel', on, { passive: false })
    return () => el.removeEventListener('wheel', on)
  }, [])

  // Roads
  /** Where a new point of a road goes: on a place that is close, or else on another road. */
  const roadPoint = (p: Point, tied = snap): RoadPoint => {
    if (!tied) return roundPoint(p)
    const near = nearestPlace(map, p, SNAP * k)
    if (near) return { x: near.x, y: near.y, placeId: near.id }
    const others = map.roads.flatMap((r) => r.points).map((q) => ({ q, d: Math.hypot(q.x - p.x, q.y - p.y) })).filter(({ d }) => d < SNAP * 0.7 * k)
    const joint = others.sort((a, b) => a.d - b.d)[0]?.q
    return roundPoint(joint ?? p)
  }
  const finishRoad = (points: RoadPoint[]) => {
    setRoad([])
    const made = newRoad(points)
    if (made) edit((m) => ({ ...m, roads: [...m.roads, made] }))
  }

  // Places
  const addPlace = (at: Point, entryId?: string, sign = icon) => {
    const spot: MapPlace = { id: crypto.randomUUID(), icon: sign, ...roundPoint(at), ...(entryId && { entryId }) }
    edit((m) => ({ ...m, places: [...m.places, spot] }))
    select({ kind: 'place', id: spot.id }, latest())
  }
  const signFor = (e: Entry): PlaceIcon => PLACE_ICONS.find((x) => x === e.typeId) ?? 'area'
  const drop = (e: DragEvent) => {
    const dropped = store.get(e.dataTransfer.getData(DRAG))
    if (!dropped || classOf(world, dropped) !== 'place') return
    e.preventDefault()
    const at = toMap(onScreen(e))
    if (!inFrame(map.frame, at)) return
    const there = map.places.find((p) => p.entryId === dropped.id)
    if (!there) return addPlace(at, dropped.id, signFor(dropped))
    edit((m) => movePlace(m, there.id, at))
    select({ kind: 'place', id: there.id })
  }

  // Painting
  const erasing = way === 'eraser'
  const finishPaint = (points: Point[]) => {
    const stroke = brushed(points, size)
    if (tool === 'ground') return edit((m) => paintGround(m, erasing ? null : ground, stroke, onLand))
    if (erasing) return edit((m) => eraseRegion(m, region?.id, stroke))
    if (region) {
      setAsked(asked + 1)
      return edit((m) => paintRegion(m, region.id, stroke, onLand))
    }
    const made = newRegion(latest())
    edit(() => paintRegion(made.map, made.id, stroke, onLand))
    select({ kind: 'region', id: made.id }, latest())
  }
  const fill = (p: Point) => {
    setSaid('')
    if (!inFrame(map.frame, p)) return
    if (tool === 'ground') return edit((m) => fillGround(m, ground, p))
    const made = region ? { map: latest(), id: region.id } : newRegion(latest())
    const next = fillRegion(made.map, made.id, p)
    if (!next) return setSaid(t('There is no land here to fill. Paint some first, or use the brush, which makes land as it goes.'))
    edit(() => next)
    if (!region) select({ kind: 'region', id: made.id }, latest())
  }
  const startRegion = (parentId?: string) => {
    const made = newRegion(latest(), parentId)
    edit(() => made.map)
    select({ kind: 'region', id: made.id }, latest())
    setToolNow('regions')
    setWay('brush')
  }

  const applyCrop = () => {
    if (crop) edit((m) => ({ ...m, frame: crop }))
    setTool('select')
    setCamera(null)
  }
  const remove = (x: Thing) => {
    edit((m) =>
      x.kind === 'region' ? removeRegion(m, x.id) : x.kind === 'place' ? removePlace(m, x.id) : x.kind === 'road' ? { ...m, roads: m.roads.filter((r) => r.id !== x.id) } : { ...m, scale: undefined },
    )
    select(null)
  }

  // Keys
  const space = useRef(false)
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const field = (e.target as Element).closest?.<HTMLInputElement>('input:not([type="range"], [type="checkbox"]), textarea, select, [contenteditable]')
    // The name of something new is waiting to be typed after each stroke. Until it is, the keys still belong to the map.
    if (field && (field.value !== '' || field.tagName !== 'INPUT')) return
    const command = e.ctrlKey || e.metaKey
    const key = e.key.toLowerCase()
    if (command && (key === 'z' || key === 'y')) {
      e.preventDefault()
      if (road.length && key === 'z') return setRoad(road.slice(0, -1))
      return step(key === 'y' || e.shiftKey ? 'future' : 'past')
    }
    if (command) return
    if ((e.key === '[' || e.key === ']') && (tool === 'regions' || tool === 'ground')) {
      e.preventDefault()
      return setSize(Math.round(Math.min(160, Math.max(4, size * (e.key === ']' ? 1.2 : 1 / 1.2)))))
    }
    if (e.key === 'Enter' && road.length) return finishRoad(road)
    if (e.key === 'Enter' && crop && !(e.target as Element).closest?.('button')) return applyCrop()
    if (e.key === 'Backspace' && road.length) return setRoad(road.slice(0, -1))
    if ((e.key === 'Delete' || e.key === 'Backspace') && thing && !road.length && !field) return remove(thing)
    if (e.key !== 'Escape') return
    if (drag) setDrag(null)
    else if (road.length) setRoad([])
    else if (tool !== 'select') setTool('select')
    else select(null)
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === ' ' && !(e.target as Element).closest?.('input, textarea, select, button, a, summary, [contenteditable]')) {
        e.preventDefault()
        space.current = true
      } else keys.current(e)
    }
    const up = (e: KeyboardEvent) => e.key === ' ' && (space.current = false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  // The pointer
  const lastClick = useRef({ x: 0, y: 0, time: 0 })
  const click = (target: Element, p: Point) => {
    const roadId = target.closest<SVGElement>('[data-road]')?.dataset.road
    if (roadId) return select({ kind: 'road', id: roadId })
    if (!inFrame(map.frame, p)) return select(null)
    // Clicking the same spot again goes from a district to its province to its country.
    const chain = regionsAt(map, p)
    const at = chain.findIndex((r) => r.id === region?.id)
    const next = at > 0 ? chain[at - 1] : at === 0 ? undefined : chain.at(-1)
    select(next ? { kind: 'region', id: next.id } : null)
  }
  const pointer = {
    onPointerDown: (e: Press) => {
      if (e.button > 1) return
      if (e.button === 1) e.preventDefault()
      else (document.activeElement as HTMLElement | null)?.blur?.()
      const target = e.target as Element
      const p = toMap(onScreen(e))
      svg.current!.setPointerCapture(e.pointerId)
      setCard(null)
      const pan = (): Drag => ({ does: 'pan', x: e.clientX, y: e.clientY, camera: cam, moved: false, target })
      const last = lastClick.current
      const twice = e.timeStamp - last.time < 400 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6
      lastClick.current = { x: e.clientX, y: e.clientY, time: twice ? 0 : e.timeStamp }
      if (e.button === 1 || space.current) return setDrag(pan())
      if (tool === 'crop') {
        const corner = target.closest<SVGElement>('[data-corner]')?.dataset.corner
        return setDrag(corner && crop ? { does: 'frame', corner, from: p, frame: crop } : pan())
      }
      if (tool === 'regions' || tool === 'ground') return way === 'bucket' ? fill(p) : setDrag({ does: 'paint', points: [p] })
      if (tool === 'roads') {
        if (line === 'freehand') return setDrag({ does: 'road', points: [p] })
        if (twice) return finishRoad(road)
        return setRoad([...road, roadPoint(p)])
      }
      if (tool === 'places') {
        if (!inFrame(map.frame, p)) return
        addPlace(p, placing ?? undefined)
        if (placing) setTool('select')
        return
      }
      const scale = target.closest<SVGElement>('[data-scale]')?.dataset.scale
      if (scale && map.scale) {
        select({ kind: 'scale', id: 'scale' })
        return setDrag({ does: 'scale', part: scale as 'bar' | 'end', from: p, ...map.scale, moved: false })
      }
      if (tool === 'scale') {
        if (map.scale || !inFrame(map.frame, p)) return
        // A bar starts out as a round part of the map, and the user says what it stands for.
        edit((m) => ({ ...m, scale: { ...roundPoint(p), length: Math.round(m.frame.width / 8), distance: 100, unit: lang === 'zh' ? '公里' : 'km' } }))
        select({ kind: 'scale', id: 'scale' })
        return setTool('select')
      }
      const point = target.closest<SVGElement>('[data-point]')?.dataset.point
      if (point && thing?.kind === 'road') {
        const index = Number(point)
        const own = map.roads.find((r) => r.id === thing.id)!
        if (twice && own.points.length > 2) return edit((m) => ({ ...m, roads: m.roads.map((r) => (r.id === own.id ? { ...r, points: r.points.toSpliced(index, 1) } : r)) }))
        return setDrag({ does: 'point', road: thing.id, index, moved: false })
      }
      const spot = target.closest<SVGElement>('[data-place]')?.dataset.place
      if (spot) {
        select({ kind: 'place', id: spot })
        return setDrag({ does: 'place', id: spot, from: p, moved: false })
      }
      setDrag(pan())
    },
    // A press would take the cursor out of a name field that it has just opened.
    onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
    onPointerMove: (e: Press) => {
      if (card && !(e.target as Element).closest('.event-flag')) setCard(null)
      const p = toMap(onScreen(e))
      if (tool === 'regions' || tool === 'ground' || road.length) setCursor(p)
      if (!drag) return
      if (drag.does === 'pan') {
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return
        setCamera({ unit: k, left: drag.camera.left - (e.clientX - drag.x) * k, top: drag.camera.top - (e.clientY - drag.y) * k })
        if (!drag.moved) setDrag({ ...drag, moved: true })
      } else if (drag.does === 'paint' || drag.does === 'road') {
        const last = drag.points.at(-1)!
        if (Math.hypot(p.x - last.x, p.y - last.y) > 1.5 * k) setDrag({ ...drag, points: [...drag.points, p] })
      } else if (drag.does === 'frame') setCrop(framed(drag.frame, drag.corner, { x: p.x - drag.from.x, y: p.y - drag.from.y }, ratioOf(ratio)))
      else {
        setCursor(p)
        const from = drag.does === 'point' ? map.roads.find((r) => r.id === drag.road)!.points[drag.index] : drag.from
        if (!drag.moved && Math.hypot(p.x - from.x, p.y - from.y) > 3 * k) setDrag({ ...drag, moved: true })
      }
    },
    onPointerUp: (e: Press) => {
      const d = drag
      setDrag(null)
      if (!d) return
      const p = toMap(onScreen(e))
      if (d.does === 'pan') {
        if (!d.moved && e.button === 0 && tool === 'select') click(d.target, p)
      } else if (d.does === 'paint') finishPaint(d.points)
      else if (d.does === 'road') {
        const points: RoadPoint[] = snap ? snapped(map, d.points, SNAP * k) : d.points
        const ends = points.map((q, i) => (!q.placeId && (i === 0 || i === points.length - 1) ? roadPoint(q) : q))
        finishRoad(thinned(ends, 2.5 * k, (q) => !!q.placeId))
      } else if (d.does !== 'frame' && d.moved) edit(() => shown)
    },
    onPointerCancel: () => setDrag(null),
    onPointerLeave: () => !drag && setCursor(null),
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      if (road.length) finishRoad(road)
    },
  }

  /** The map as it is while something on it is being dragged. */
  const shown = useMemo((): WorldMap => {
    if (!drag || !cursor || !('moved' in drag) || !drag.moved) return map
    const p = { x: Math.min(map.frame.left + map.frame.width, Math.max(map.frame.left, cursor.x)), y: Math.min(map.frame.top + map.frame.height, Math.max(map.frame.top, cursor.y)) }
    if (drag.does === 'place') return movePlace(map, drag.id, p)
    if (drag.does === 'point') return { ...map, roads: map.roads.map((r) => (r.id === drag.road ? { ...r, points: r.points.map((q, i) => (i === drag.index ? roadPoint(p) : q)) } : r)) }
    if (drag.does === 'scale' && map.scale) {
      const by = { x: p.x - drag.from.x, y: p.y - drag.from.y }
      return { ...map, scale: { ...map.scale, ...(drag.part === 'end' ? { length: Math.round(Math.max(10, drag.length + by.x)) } : roundPoint({ x: drag.x + by.x, y: drag.y + by.y })) } }
    }
    return map
  }, [map, drag, cursor])

  // Events
  const events = useMemo(() => eventsOn(world, map), [world.entries, world.calendars, map])
  const eventsOf = (entryId: string | undefined) => (entryId ? events.filter((e) => e.involved!.includes(entryId)) : [])
  const event = store.get(pointed ?? undefined) ?? (entry && classOf(world, entry) === 'event' ? entry : undefined)
  const involved = new Set(event?.involved)
  const openEvents = (at: Point, entryId: string) => setCard({ at: toScreen(at), events: byDate(world, eventsOf(entryId)) })
  const flag = (at: Point, entryId: string | undefined) => {
    const count = showEvents ? eventsOf(entryId).length : 0
    return count > 0 && (
      <g
        className="event-flag"
        transform={`translate(${at.x} ${at.y}) scale(${k})`}
        role="button"
        tabIndex={0}
        aria-label={t('Events: {n}', { n: count })}
        onPointerEnter={() => !drag && tool === 'select' && openEvents(at, entryId!)}
        onKeyDown={(e) => e.key === 'Enter' && openEvents(at, entryId!)}
      >
        <path d="M0 0V-15H15L11.5-10.5 15-6H0" />
        <text x={5.5} y={-7}>{count}</text>
      </g>
    )
  }

  const { frame } = shown
  const inside = (p: Point) => !!crop || inFrame(frame, p)
  // The first class goes on top, because its borders are the widest.
  const tiers = shown.regions.map((r) => ({ r, tier: tierOf(shown, r.id) })).sort((a, b) => b.tier - a.tier)
  /** Each region's name stands where its own land is, clear of the regions and places inside it. */
  const spots = useMemo(() => {
    const own = (r: MapRegion) => cut(r.shape, ...map.regions.filter((x) => x.parentId === r.id).map((x) => x.shape))
    return new Map(map.regions.map((r) => [r.id, middleOf(own(r), map.places) ?? middleOf(r.shape, map.places)]))
  }, [map.regions, map.places])
  const painting = tool === 'regions' || tool === 'ground'
  const paintColour = tool === 'regions' ? { 'data-colour': erasing ? 8 : region ? colourOf(map, region) : 4 } : { 'data-ground': erasing || !ground ? 'ocean' : ground }
  const planned = [...road, ...(road.length && cursor ? [roadPoint(cursor)] : [])]
  const found = event ? [...map.regions, ...map.places].filter((x) => x.entryId && involved.has(x.entryId)).length : 0
  const label = (e: Entry | undefined, otherwise: string) => (e ? mainName(e, lang) : otherwise)
  const hint =
    said ||
    (placing && t('Click where {name} goes. Esc cancels.', { name: label(store.get(placing), '') })) ||
    (tool === 'scale' && !map.scale && t('Click where the scale goes.')) ||
    (tool === 'roads' && line === 'points' && (road.length ? t('Double-click or press Enter to finish. Backspace takes back the last point.') : t('Click to place the points of the road.'))) ||
    (event && `${titleOf(event, lang)} · ${found ? t('{n} of those involved are on this map', { n: found }) : t('Nobody involved is on this map')}`)

  return (
    <div className="with-peek">
      <main className="atlas">
        <header className="toolbar">
          <button className="list-toggle" aria-pressed={listed} title={t('Show the list of places')} aria-label={t('Show the list of places')} onClick={onList}><Icon name="entries" /></button>
          <div className="tools-bar" role="group" aria-label={t('Tools')}>
            {TOOLS.map(([id, sign, name]) => (
              <button key={id} aria-pressed={tool === id} title={t(name)} aria-label={t(name)} onClick={() => setTool(id)}>
                <Icon name={sign} size={20} />
              </button>
            ))}
          </div>
          <span className="spacer" />
          <button className="round" title={`${t('Undo')} (Ctrl+Z)`} aria-label={t('Undo')} disabled={!history.current.past.length} onClick={() => step('past')}><Icon name="undo" /></button>
          <button className="round" title={`${t('Redo')} (Ctrl+Y)`} aria-label={t('Redo')} disabled={!history.current.future.length} onClick={() => step('future')}><Icon name="redo" /></button>
          <label className="check">
            <input type="checkbox" checked={showEvents} onChange={(e) => setShowEvents(e.target.checked)} />
            {t('Show events')}
          </label>
          <button onClick={() => setCamera(null)}>{t('Fit')}</button>
          <WritingLanguage />
        </header>
        <div className="map-area">
          <svg
            ref={svg}
            className="map atlas-map"
            data-tool={tool}
            data-panning={drag?.does === 'pan' && drag.moved ? true : undefined}
            viewBox={`${cam.left} ${cam.top} ${view.width * k} ${view.height * k}`}
            role="group"
            aria-label={map.name || t('Map')}
            onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
            onDrop={drop}
            {...pointer}
          >
            <defs>
              <clipPath id="atlas-frame"><rect x={frame.left} y={frame.top} width={frame.width} height={frame.height} /></clipPath>
              {tiers.map(({ r }) => <clipPath key={r.id} id={`atlas-${r.id}`}><path d={pathOf(r.shape)} clipRule="evenodd" /></clipPath>)}
            </defs>
            <g clipPath={crop ? undefined : 'url(#atlas-frame)'}>
              <rect className="ocean" x={Math.min(whole.left, frame.left)} y={Math.min(whole.top, frame.top)} width={Math.max(whole.width, frame.width)} height={Math.max(whole.height, frame.height)} />
              <GroundLayer map={shown} />
              {tiers.toReversed().map(({ r, tier }) => r.shape.length > 0 && (tier === 1 || r.colour) && (
                <g key={r.id} className="territory" data-colour={colourOf(shown, r)} clipPath={`url(#atlas-${r.id})`}>
                  <path className="tint" d={pathOf(r.shape)} />
                  <path className="edge-tint" d={pathOf(r.shape)} strokeWidth={14 * k} />
                </g>
              ))}
              {tiers.map(({ r, tier }) => r.shape.length > 0 && (
                <path key={r.id} className="border" data-tier={tier} data-selected={region?.id === r.id || undefined} data-involved={(r.entryId && involved.has(r.entryId)) || undefined} d={pathOf(r.shape)} strokeWidth={borderOf(tier) * k} />
              ))}
              {region && region.shape.length > 0 && <path className="chosen-border" d={pathOf(region.shape)} strokeWidth={(borderOf(tierOf(map, region.id)) + 3.5) * k} />}
              {tiers.map(({ r }) => r.entryId && involved.has(r.entryId) && <path key={r.id} className="involved-border" d={pathOf(r.shape)} strokeWidth={3 * k} />)}
              {shown.roads.map((r) => {
                const d = curvePath(r.points)
                return (
                  <g key={r.id} className="road" data-road={r.id} data-selected={(thing?.kind === 'road' && thing.id === r.id) || undefined}>
                    <path className="hit" d={d} strokeWidth={14 * k} />
                    <path className="bed" d={d} strokeWidth={4.5 * k} />
                    <path className="way" d={d} strokeWidth={2 * k} />
                  </g>
                )
              })}
              {planned.length > 0 && <path className="new-road" d={curvePath(planned)} strokeWidth={2.5 * k} />}
              {drag?.does === 'road' && <path className="new-road" d={`M${drag.points.map((p) => `${p.x} ${p.y}`).join('L')}`} strokeWidth={2.5 * k} />}
              {drag?.does === 'paint' && <path className="paint" {...paintColour} data-erase={erasing || undefined} d={`M${drag.points.map((p) => `${p.x} ${p.y}`).join('L')}h.01`} strokeWidth={size * 2} />}
            </g>
            {shown.scale && inside(shown.scale) && <ScaleBar map={shown} k={k} selected={thing?.kind === 'scale'} />}
            {tiers.toReversed().map(({ r, tier }) => <RegionName key={r.id} region={r} at={spots.get(r.id)} tier={tier} k={k} name={label(store.get(r.entryId), t('Unnamed region'))} linked={!!r.entryId} inside={inside}>{(at) => flag(at, r.entryId)}</RegionName>)}
            {shown.places.filter(inside).map((p) => {
              const top = capitalOf(shown, p)[0]
              return (
                <PlaceMark
                  key={p.id}
                  place={p}
                  k={k}
                  name={label(store.get(p.entryId), t('Unnamed place'))}
                  linked={!!p.entryId}
                  capital={top && tierOf(shown, top.id)}
                  selected={thing?.kind === 'place' && thing.id === p.id}
                  involved={!!p.entryId && involved.has(p.entryId)}
                  onOpen={() => select({ kind: 'place', id: p.id })}
                />
              )
            })}
            {shown.places.filter(inside).map((p) => <g key={p.id}>{flag({ x: p.x + PLACE * 0.75 * k, y: p.y - PLACE * 0.75 * k }, p.entryId)}</g>)}
            {thing?.kind === 'road' && tool === 'select' && shown.roads.find((r) => r.id === thing.id)?.points.map((p, i) => <circle key={i} className="road-point" data-point={i} data-tied={!!p.placeId || undefined} cx={p.x} cy={p.y} r={5 * k} strokeWidth={1.5 * k} />)}
            {planned.map((p, i) => <circle key={i} className="road-point" data-tied={!!p.placeId || undefined} cx={p.x} cy={p.y} r={4 * k} strokeWidth={1.5 * k} />)}
            {painting && way !== 'bucket' && cursor && <circle className="brush-ring" cx={cursor.x} cy={cursor.y} r={size} strokeWidth={1.2 * k} />}
            {crop && <CropFrame frame={crop} around={{ ...cam, width: view.width * k, height: view.height * k }} k={k} />}
          </svg>
          {tool !== 'select' && tool !== 'scale' && (
            <div className="atlas-options" role="group" aria-label={t(TOOLS.find(([id]) => id === tool)![2])}>
              {painting && (
                <>
                  <div className="switch">
                    {([['brush', 'Brush'], ['bucket', 'Bucket'], ['eraser', 'Eraser']] as const).map(([id, name]) => (
                      <button key={id} aria-pressed={way === id} title={t(name)} aria-label={t(name)} onClick={() => setWay(id)}><Icon name={id} /></button>
                    ))}
                  </div>
                  {way !== 'bucket' && (
                    <label title={t('The keys [ and ] change it too')}>
                      {t('Size')}
                      <input type="range" min={4} max={160} value={size} onChange={(e) => setSize(e.target.valueAsNumber)} />
                    </label>
                  )}
                  {way === 'brush' && (
                    <label className="check" title={t('Paints only where there is land already, up to the coast')}>
                      <input type="checkbox" checked={onLand} onChange={(e) => setOnLand(e.target.checked)} />
                      {t('Only on land')}
                    </label>
                  )}
                </>
              )}
              {tool === 'ground' && !erasing && (
                <div className="swatches" role="group" aria-label={t('Ground')}>
                  {[...GROUNDS, null].map((g) => (
                    <button key={g ?? 'ocean'} aria-pressed={ground === g} onClick={() => setGround(g)}>
                      <i data-ground={g ?? 'ocean'} />
                      {t(g ? GROUND_NAMES[g] : 'Ocean')}
                    </button>
                  ))}
                </div>
              )}
              {tool === 'regions' && (
                <p>
                  <select aria-label={t('Region to paint')} value={region?.id ?? ''} onChange={(e) => select(e.target.value ? { kind: 'region', id: e.target.value } : null)}>
                    <option value="">{erasing ? t('Every region') : t('A new region')}</option>
                    {regionTree(map).map(({ region: r, tier }) => <option key={r.id} value={r.id}>{'\u2003'.repeat(tier - 1) + label(store.get(r.entryId), t('Unnamed region'))}</option>)}
                  </select>
                  {region && !erasing && <button className="text" onClick={() => startRegion(region.id)}>{t('New region inside it')}</button>}
                </p>
              )}
              {tool === 'places' && !placing && (
                <div className="signs" role="group" aria-label={t('Kind of place')}>
                  {PLACE_ICONS.map((x) => (
                    <button key={x} aria-pressed={icon === x} title={t(PLACE_NAMES[x])} aria-label={t(PLACE_NAMES[x])} onClick={() => setIcon(x)}><PlaceSign icon={x} /></button>
                  ))}
                </div>
              )}
              {tool === 'roads' && (
                <>
                  <div className="switch">
                    <button aria-pressed={line === 'freehand'} onClick={() => setLine('freehand')}>{t('Freehand')}</button>
                    <button aria-pressed={line === 'points'} onClick={() => setLine('points')}>{t('Point by point')}</button>
                  </div>
                  <label className="check">
                    <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
                    {t('Snap to places')}
                  </label>
                </>
              )}
              {crop && <CropOptions ratio={ratio} onRatio={(next) => { setRatio(next); const r = ratioOf(next); if (r) setCrop(cropped(crop, r)) }} onApply={applyCrop} onCancel={() => { setTool('select'); setCamera(null) }} />}
            </div>
          )}
          {hint && <p className="map-hint" role="status">{hint}</p>}
          {card && card.events.length > 0 && (
            <div className="map-form event-card" style={{ '--x': `${card.at.x - 8}px`, '--y': `${card.at.y - 4}px`, '--w': '300px', '--h': `${50 + card.events.length * 27}px` } as React.CSSProperties} onPointerLeave={() => setCard(null)}>
              {card.events.map((e) => (
                <button key={e.id} className="row" onClick={() => { setCard(null); go({ entryId: e.id }) }}>
                  <span>{titleOf(e, lang)}</span>
                  <small>{formatRange(e.start, e.end, world.calendars) || t('No date')}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      </main>
      <AtlasPanel
        map={map}
        thing={thing}
        asked={asked}
        events={events}
        edit={edit}
        select={select}
        remove={remove}
        onPaint={(id) => { select({ kind: 'region', id }); setTool('regions'); setWay('brush') }}
        onNewInside={startRegion}
        onPlace={(e) => { setTool('places'); setIcon(signFor(e)); setPlacing(e.id) }}
        onPointAt={setPointed}
      />
    </div>
  )
}

/** Roughly how wide a name is in pixels. */
const nameWidth = (name: string, size: number) => [...name].reduce((w, c) => w + (c > '\u2e80' ? 1.05 : 0.6), 0) * size

function RegionName({ region, at, tier, k, name, linked, inside, children }: { region: MapRegion; at: Point | null | undefined; tier: number; k: number; name: string; linked: boolean; inside(p: Point): boolean; children(at: Point): React.ReactNode }) {
  if (!at || !inside(at)) return null
  const size = [19, 14.5, 12.5, 11.5][Math.min(tier, 4) - 1]
  const b = extent(region.shape)
  const width = nameWidth(name, size)
  // A name much wider than its region would only hide the ones around it.
  if (width > ((b.right - b.left) / k) * 1.9) return <>{children(at)}</>
  return (
    <>
      <text className="region-name" data-tier={Math.min(tier, 4)} data-unlinked={!linked || undefined} transform={`translate(${at.x} ${at.y}) scale(${k})`} fontSize={size}>{name}</text>
      {children({ x: at.x + (width / 2 + 7) * k, y: at.y })}
    </>
  )
}

function PlaceMark({ place, k, name, linked, capital, selected, involved, onOpen }: { place: MapPlace; k: number; name: string; linked: boolean; capital?: number; selected: boolean; involved: boolean; onOpen(): void }) {
  return (
    <g
      className="map-place"
      data-place={place.id}
      data-capital={capital && Math.min(capital, 3)}
      data-selected={selected || undefined}
      data-involved={involved || undefined}
      data-unlinked={!linked || undefined}
      transform={`translate(${place.x} ${place.y}) scale(${k})`}
      role="button"
      tabIndex={0}
      aria-label={`${name}, ${t(PLACE_NAMES[place.icon])}`}
      aria-pressed={selected}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
    >
      {involved && <circle className="ring" r={PLACE + 6} />}
      <circle className="disc" r={PLACE} />
      {capital && <circle className="double" r={PLACE + 3} />}
      <path className="sign" d={signPath(place.icon)} transform="scale(.74) translate(-12 -12)" />
      {capital && <path className="star" transform={`translate(${-PLACE + 1} ${-PLACE + 1}) scale(${[1, 0.85, 0.7][Math.min(capital, 3) - 1]})`} d="M0-7.5L2.1-2.7 7.3-2.2 3.4 1.3 4.5 6.4 0 3.7-4.5 6.4-3.4 1.3-7.3-2.2-2.1-2.7z" />}
      <text y={PLACE + 15}>{name}</text>
    </g>
  )
}

function ScaleBar({ map, k, selected }: { map: WorldMap; k: number; selected: boolean }) {
  const { x, y, length } = map.scale!
  return (
    <g className="scale-bar" data-selected={selected || undefined} transform={`translate(${x} ${y})`} strokeWidth={1.6 * k}>
      <rect className="hit" data-scale="bar" x={-6 * k} y={-24 * k} width={length + 12 * k} height={34 * k} />
      <path data-scale="bar" d={`M0 ${-7 * k}V0H${length}V${-7 * k}M${length / 2} ${-4 * k}V0`} />
      <text data-scale="bar" transform={`translate(${length / 2} ${-11 * k}) scale(${k})`}>{distanceText(map, length)}</text>
      <circle className="grip" data-scale="end" cx={length} cy={0} r={6 * k} />
    </g>
  )
}

/** The frame after dragging one of its corners, or all of it, by some distance. */
export function framed(frame: Frame, corner: string, by: Point, ratio: number | null): Frame {
  if (corner === 'all') return { ...frame, left: Math.round(frame.left + by.x), top: Math.round(frame.top + by.y) }
  const [west, north] = [corner.includes('w'), corner.includes('n')]
  let width = Math.max(100, frame.width + (west ? -by.x : by.x))
  let height = Math.max(100, frame.height + (north ? -by.y : by.y))
  if (ratio) {
    width = Math.max(width, height * ratio, 100 * ratio)
    height = width / ratio
  }
  ;[width, height] = [Math.round(width), Math.round(height)]
  // The opposite corner stays where it is.
  return { left: west ? frame.left + frame.width - width : frame.left, top: north ? frame.top + frame.height - height : frame.top, width, height }
}

function CropFrame({ frame: { left, top, width, height }, around, k }: { frame: Frame; around: Frame; k: number }) {
  const corners = { nw: [left, top], ne: [left + width, top], sw: [left, top + height], se: [left + width, top + height] }
  return (
    <g className="crop-frame">
      <path className="outside" fillRule="evenodd" d={`M${around.left} ${around.top}h${around.width}v${around.height}h${-around.width}zM${left} ${top}h${width}v${height}h${-width}z`} />
      <rect data-corner="all" x={left} y={top} width={width} height={height} strokeWidth={1.5 * k} />
      {Object.entries(corners).map(([id, [x, y]]) => <rect key={id} className="corner" data-corner={id} x={x - 7 * k} y={y - 7 * k} width={14 * k} height={14 * k} strokeWidth={1.5 * k} />)}
    </g>
  )
}

function CropOptions({ ratio, onRatio, onApply, onCancel }: { ratio: string; onRatio(next: string): void; onApply(): void; onCancel(): void }) {
  const [own, setOwn] = useState(['', ''])
  return (
    <>
      <div className="ratios" role="group" aria-label={t('Proportion')}>
        <button aria-pressed={ratio === ''} onClick={() => onRatio('')}>{t('Free')}</button>
        {RATIOS.map((r) => <button key={r} aria-pressed={ratio === r} onClick={() => onRatio(r)}>{r}</button>)}
      </div>
      <span className="own-ratio">
        {[t('Width'), t('Height')].map((name, i) => (
          <input
            key={i}
            inputMode="decimal"
            aria-label={name}
            placeholder={name}
            value={own[i]}
            onChange={(e) => {
              const next = own.with(i, e.target.value)
              setOwn(next)
              if (ratioOf(next.join(':'))) onRatio(next.join(':'))
            }}
          />
        ))}
      </span>
      <button onClick={onApply}>{t('Crop')}</button>
      <button className="text" onClick={onCancel}>{t('Cancel')}</button>
    </>
  )
}
