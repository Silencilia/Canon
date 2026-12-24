import { useEffect, useMemo, useRef, useState } from 'react'
import { formatAxisYear } from '../data/dates'
import { datedEvents, existsAt, holdsAt } from '../data/derive'
import { isMutual, relationType } from '../data/relationKinds'
import type { ClassId } from '../data/taxonomy'
import { classOf, isNote, isParticular, mainName, typeOf, type Entry, type Relation, type World } from '../data/types'
import { useCanon, useImageUrl, usePreference } from './context'
import { insideOf, layOut, RADIUS, regionPath, type MapNode, type Membership, type Point } from './mapLayout'
import { Peek } from './Peek'
import { RelationTypes } from './RelationTypes'
import { TypeFilter, useHiddenTypes } from './TypeFilter'

const MAP_CLASSES: ClassId[] = ['character', 'group', 'artifact']
const DIAMOND = RADIUS * 1.25

/** Roughly how wide a group's name is, with Chinese characters twice as wide as Latin ones. */
const textWidth = (text: string) => [...text].reduce((w, c) => w + (c > '\u2e80' ? 14 : 7.2), 0)

/** Whether a relation puts its first entry inside the region of the second. */
function isInside(world: World, r: Relation): boolean {
  const to = world.entries.find((e) => e.id === r.to)
  return !!relationType(world, r.typeId)?.inside && !!to && classOf(world, to) === 'group'
}

/** How many layers of groups sit inside this one. */
function nesting(group: string, memberships: Membership[], seen: string[] = []): number {
  const inner = memberships.filter((m) => m.group === group && !seen.includes(m.member) && memberships.some((x) => x.group === m.member))
  return inner.reduce((most, m) => Math.max(most, 1 + nesting(m.member, memberships, [...seen, group])), 0)
}

export function RelationsView() {
  const { store, world, place, go, asOf, setAsOf } = useCanon()
  const [hidden, setHidden] = useHiddenTypes('relations')
  const [secrets, setSecrets] = usePreference('show-secrets', true)
  const [managing, setManaging] = useState(false)
  const [hovered, setHovered] = useState<string | null>(null)
  const [moving, setMoving] = useState<{ ids: string[]; by: Point } | null>(null)

  // Places and ideas stay off the map, and so do things that are not one of a kind.
  const { nodes, links, memberships } = useMemo(() => {
    const onMap = (e: Entry | undefined) => !!e && MAP_CLASSES.includes(classOf(world, e)!) && isParticular(world, e) && !hidden.includes(e.typeId)
    const shown = world.relations.filter((r) => onMap(store.get(r.from)) && onMap(store.get(r.to)))
    const inside = shown.filter((r) => isInside(world, r))
    const nodes = [...new Set(shown.flatMap((r) => [r.from, r.to]))].sort().map((id): MapNode => {
      const entry = store.get(id)!
      const classId = classOf(world, entry)
      return { id, shape: classId === 'group' ? 'region' : classId === 'artifact' ? 'diamond' : 'circle', half: classId === 'group' ? textWidth(mainName(entry)) / 2 + 4 : RADIUS }
    })
    return { nodes, links: shown.filter((r) => !inside.includes(r)), memberships: inside.map((r) => ({ member: r.from, group: r.to })) }
  }, [world, store, hidden])
  const shapeKey = JSON.stringify([nodes, links.map((r) => [r.from, r.to]), memberships])
  // Only a change to who is related to whom, or a drag, needs a new layout.
  const points = useMemo(() => layOut(nodes, links, memberships, world.positions), [shapeKey, world.positions])
  const at = (id: string): Point => {
    const p = points.get(id)!
    return moving?.ids.includes(id) ? { x: p.x + moving.by.x, y: p.y + moving.by.y } : p
  }

  const selected = store.get(place.entryId)
  const focus = selected && isNote(selected) ? undefined : selected
  const here = new Set(nodes.filter((n) => existsAt(store.get(n.id)!, asOf, world)).map((n) => n.id))
  const current = world.relations.filter((r) => here.has(r.from) && here.has(r.to) && (secrets || !r.secret) && holdsAt(r, asOf, world))
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const touches = (r: Relation) => [focus?.id, hovered].some((id) => id && (r.from === id || r.to === id))
  // Being inside a region already says who belongs, so that line only appears on request.
  const edges = current.filter((r) => !isInside(world, r) || touches(r))
  const belong = current.filter((r) => isInside(world, r)).map((r) => ({ member: r.from, group: r.to }))
  const near = focus && here.has(focus.id) ? new Set([focus.id, ...current.filter((r) => r.from === focus.id || r.to === focus.id).flatMap((r) => [r.from, r.to]), ...insideOf(focus.id, belong)]) : undefined

  const regions = nodes
    .filter((n) => n.shape === 'region' && here.has(n.id))
    .map((n) => {
      const inside = insideOf(n.id, belong)
      const depth = nesting(n.id, belong)
      const members = belong.filter((m) => m.group === n.id || inside.has(m.group)).filter((m) => m.member !== n.id).map((m) => {
        const node = byId.get(m.member)!
        return { at: at(m.member), hub: at(m.group), half: node.shape === 'region' ? node.half : 0 }
      })
      const outsiders = [...here].filter((id) => id !== n.id && !inside.has(id) && byId.get(id)!.shape !== 'region').map(at)
      return { ...n, depth, size: inside.size, path: regionPath(at(n.id), n.half, members, outsiders, depth) }
    })
    // The widest go to the back, so that a nested group stays on top of its parent.
    .sort((a, b) => b.depth - a.depth || b.size - a.size)

  // Several relations between the same two entries fan out instead of overlapping.
  const fan = new Map<string, Relation[]>()
  for (const r of edges) {
    const key = [r.from, r.to].sort().join('|')
    fan.set(key, [...(fan.get(key) ?? []), r])
  }

  const svg = useRef<SVGSVGElement>(null)
  const [camera, setCamera] = useState<{ x: number; y: number; width: number } | null>(null)
  const [size, setSize] = useState({ width: 900, height: 640 })
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setSize({ width: e.contentRect.width || 1, height: e.contentRect.height || 1 }))
    observer.observe(svg.current!)
    return () => observer.disconnect()
  }, [])
  const fit = useMemo(() => {
    const all = [...points.values()]
    if (!all.length) return { x: 0, y: 0, width: 900 }
    // The edge of a region reaches past the name and members inside it.
    const xs = nodes.flatMap(({ id, half }) => [points.get(id)!.x - half - 30, points.get(id)!.x + half + 30])
    const ys = all.map((p) => p.y)
    const width = Math.max(...xs) - Math.min(...xs) + 90
    const height = Math.max(...ys) - Math.min(...ys) + 160
    return {
      x: (Math.max(...xs) + Math.min(...xs)) / 2,
      y: (Math.max(...ys) + Math.min(...ys)) / 2 + 10,
      width: Math.max(width, height * (size.width / size.height), 500),
    }
  }, [points, size])
  const cam = camera ?? fit
  const unit = cam.width / size.width
  const viewHeight = size.height * unit
  const box = `${cam.x - cam.width / 2} ${cam.y - viewHeight / 2} ${cam.width} ${viewHeight}`

  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => {
    e.preventDefault()
    const b = svg.current!.getBoundingClientRect()
    const factor = Math.min(4000 / cam.width, Math.max(200 / cam.width, Math.exp(e.deltaY * 0.0015)))
    const dx = (e.clientX - b.left - b.width / 2) * unit
    const dy = (e.clientY - b.top - b.height / 2) * unit
    setCamera({ x: cam.x + dx * (1 - factor), y: cam.y + dy * (1 - factor), width: cam.width * factor })
  }
  useEffect(() => {
    const el = svg.current!
    const on = (e: WheelEvent) => wheel.current(e)
    el.addEventListener('wheel', on, { passive: false })
    return () => el.removeEventListener('wheel', on)
  }, [])

  const drag = useRef<{ id?: string; x: number; y: number; from: Point; moved: boolean } | null>(null)
  const pointer = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return
      const id = (e.target as Element).closest<SVGElement>('[data-node]')?.dataset.node
      drag.current = { id, x: e.clientX, y: e.clientY, from: cam, moved: false }
      svg.current!.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current
      if (!d) return
      const dx = (e.clientX - d.x) * unit
      const dy = (e.clientY - d.y) * unit
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return
      d.moved = true
      // A group takes its members along.
      if (d.id) setMoving({ ids: [d.id, ...insideOf(d.id, memberships)], by: { x: dx, y: dy } })
      else setCamera({ width: cam.width, x: d.from.x - dx, y: d.from.y - dy })
    },
    onPointerUp: () => {
      const d = drag.current
      drag.current = null
      if (!d) return
      if (d.moved) {
        // Pin every entry where it is now, so that moving one does not disturb the rest.
        if (moving) store.change((w) => ({ ...w, positions: { ...w.positions, ...Object.fromEntries(points), ...Object.fromEntries(moving.ids.map((id) => [id, at(id)])) } }))
        setMoving(null)
      } else go({ entryId: d.id })
    },
  }

  return (
    <div className="with-peek">
      <main className="relations">
        <header className="toolbar">
          <h1>Relations</h1>
          <TypeFilter classes={MAP_CLASSES} hidden={hidden} onChange={setHidden} />
          <span className="spacer" />
          <label className="check">
            <input type="checkbox" checked={secrets} onChange={(e) => setSecrets(e.target.checked)} />
            Show secrets
          </label>
          <button aria-pressed={managing} onClick={() => setManaging(!managing)}>Relation types</button>
          <button onClick={() => setCamera(null)}>Fit</button>
          {Object.keys(world.positions).length > 0 && (
            <button
              onClick={() => {
                store.change((w) => ({ ...w, positions: {} }), 'Arranged the map again.')
                setCamera(null)
              }}
            >
              Arrange
            </button>
          )}
        </header>
        <svg ref={svg} className="map" viewBox={box} {...pointer} role="group" aria-label="Map of relations">
          <defs>
            <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M1 1l5.5 3L1 7" />
            </marker>
          </defs>
          {regions.map((g) => (
            <path key={g.id} className={`region${near && !near.has(g.id) ? ' dim' : ''}`} data-node={g.id} data-class="group" data-selected={focus?.id === g.id || undefined} d={g.path} />
          ))}
          {[...fan.values()].flatMap((group) =>
            group.map((r, i) => (
              <Edge key={r.id} relation={r} a={{ ...byId.get(r.from)!, ...at(r.from) }} b={{ ...byId.get(r.to)!, ...at(r.to) }} bend={(i - (group.length - 1) / 2) * 46 * (r.from < r.to ? 1 : -1)} named={touches(r)} dim={!!near && !touches(r)} />
            )),
          )}
          {nodes.map(({ id, shape }) => here.has(id) && (
            <NodeMark key={id} entry={store.get(id)!} shape={shape} at={at(id)} selected={focus?.id === id} dim={!!near && !near.has(id)} onHover={setHovered} onOpen={() => go({ entryId: id })} />
          ))}
        </svg>
        {!nodes.length && (
          <p className="quiet empty-map">
            {world.relations.length ? 'Nothing to show. The filter may be hiding it, or the relations only involve places, ideas or generic artifacts.' : 'No relations yet. Open an entry and add its first relation there.'}
          </p>
        )}
        <Key edges={edges} />
        <TimeBar asOf={asOf} setAsOf={setAsOf} />
      </main>
      {managing ? <RelationTypes onClose={() => setManaging(false)} /> : focus && <Peek key={focus.id} entry={focus} />}
    </div>
  )
}

type Placed = MapNode & Point

/** How far a line must stop from the middle of a node, along one direction. */
function rim(node: MapNode, dx: number, dy: number): number {
  const d = Math.hypot(dx, dy) || 1
  const [ux, uy] = [Math.abs(dx) / d, Math.abs(dy) / d]
  if (node.shape === 'circle') return RADIUS
  if (node.shape === 'diamond') return DIAMOND / (ux + uy)
  return Math.min(node.half / (ux || 1e-6), 13 / (uy || 1e-6))
}

function Edge({ relation, a, b, bend, named, dim }: { relation: Relation; a: Placed; b: Placed; bend: number; named: boolean; dim: boolean }) {
  const { world } = useCanon()
  const type = relationType(world, relation.typeId)
  if (!type) return null
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
  const mid = { x: (a.x + b.x) / 2 + normal.x * bend, y: (a.y + b.y) / 2 + normal.y * bend }
  const trim = (p: Placed, gap: number) => {
    const d = Math.hypot(mid.x - p.x, mid.y - p.y) || 1
    const stop = rim(p, mid.x - p.x, mid.y - p.y) + gap
    return { x: p.x + ((mid.x - p.x) / d) * stop, y: p.y + ((mid.y - p.y) / d) * stop }
  }
  const from = trim(a, 3)
  const to = trim(b, 5)
  const label = { x: from.x / 4 + mid.x / 2 + to.x / 4, y: from.y / 4 + mid.y / 2 + to.y / 4 }
  return (
    <g className={`edge${dim ? ' dim' : ''}${relation.secret ? ' hush' : ''}`} data-colour={world.relationFamilies.find((f) => f.id === type.familyId)?.colour ?? 8}>
      <path d={`M${from.x} ${from.y}Q${mid.x} ${mid.y} ${to.x} ${to.y}`} markerEnd={isMutual(type) ? undefined : 'url(#arrow)'} />
      {named && <text x={label.x} y={label.y + 3}>{type.forward}</text>}
    </g>
  )
}

function NodeMark({ entry, shape, at, selected, dim, onHover, onOpen }: { entry: Entry; shape: MapNode['shape']; at: Point; selected: boolean; dim: boolean; onHover(id: string | null): void; onOpen(): void }) {
  const { world } = useCanon()
  const url = useImageUrl(entry.imageId)
  const name = mainName(entry)
  const outline = shape === 'circle' ? `M${-RADIUS} 0a${RADIUS} ${RADIUS} 0 1 0 ${RADIUS * 2} 0a${RADIUS} ${RADIUS} 0 1 0 ${-RADIUS * 2} 0` : `M0 ${-DIAMOND}L${DIAMOND} 0L0 ${DIAMOND}L${-DIAMOND} 0Z`
  const size = shape === 'circle' ? RADIUS : DIAMOND
  return (
    <g
      className={`node${dim ? ' dim' : ''}`}
      data-node={entry.id}
      data-class={classOf(world, entry)}
      data-shape={shape}
      transform={`translate(${at.x} ${at.y})`}
      role="button"
      tabIndex={0}
      aria-label={`${name}, ${typeOf(world, entry)?.name}`}
      aria-pressed={selected}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen()}
      onPointerEnter={() => onHover(entry.id)}
      onPointerLeave={() => onHover(null)}
    >
      {shape === 'region' ? (
        <text className="group-name" y={5}>{name}</text>
      ) : (
        <>
          <path className="back" d={outline} />
          {url ? (
            <image
              href={url}
              x={-size}
              y={-size}
              width={size * 2}
              height={size * 2}
              preserveAspectRatio="xMidYMid slice"
              style={{ clipPath: shape === 'circle' ? 'circle(50%)' : 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' }}
            />
          ) : (
            <text className="initial" y={6}>{[...name.replace(/^The /, '')][0]}</text>
          )}
          <path className="rim" d={outline} />
          <text className="name" y={size + 16}>{name}</text>
        </>
      )}
    </g>
  )
}

/** What the shapes and the lines on the map mean. */
function Key({ edges }: { edges: Relation[] }) {
  const { world } = useCanon()
  const used = new Set(edges.map((r) => relationType(world, r.typeId)?.familyId))
  return (
    <div className="map-key" aria-label="Key">
      <span data-class="character"><svg width="14" height="14"><circle cx="7" cy="7" r="5.5" /></svg>Character</span>
      <span data-class="artifact"><svg width="14" height="14"><path d="M7 1L13 7L7 13L1 7Z" /></svg>Unique artifact</span>
      <span data-class="group"><svg width="20" height="14"><rect x="1" y="1" width="18" height="12" rx="6" /></svg>Group and its members</span>
      {world.relationFamilies.filter((f) => used.has(f.id)).map((f) => (
        <span key={f.id} data-colour={f.colour}><i />{f.name}</span>
      ))}
    </div>
  )
}

/** Steps through history one event at a time. */
function TimeBar({ asOf, setAsOf }: { asOf: number | null; setAsOf(axis: number | null): void }) {
  const { world } = useCanon()
  const events = datedEvents(world)
  if (!events.length) return null
  const reached = asOf === null ? -1 : events.findLastIndex((e) => e.range.from <= asOf)
  const event = events[reached]?.event
  return (
    <footer className="time-bar">
      <label className="check">
        <input type="checkbox" checked={asOf === null} onChange={(e) => setAsOf(e.target.checked ? null : events.at(-1)!.range.from)} />
        All of time
      </label>
      <input
        type="range"
        aria-label="Moment in history"
        aria-valuetext={event ? `After ${mainName(event)}` : 'All of time'}
        min={0}
        max={events.length - 1}
        value={asOf === null ? events.length - 1 : Math.max(0, reached)}
        onChange={(e) => setAsOf(events[+e.target.value].range.from)}
      />
      <output>
        {asOf === null ? 'Showing every relation, past and present' : `${formatAxisYear(asOf, world.calendars)}${event ? `, after ${mainName(event)}` : ''}`}
      </output>
    </footer>
  )
}
