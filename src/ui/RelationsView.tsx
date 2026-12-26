import { known, t } from '../i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { formatAxis } from '../data/dates'
import { datedEvents, existsAt, holdsAt } from '../data/derive'
import { isMutual, reads, relationType, type Side } from '../data/relationKinds'
import type { ClassId } from '../data/taxonomy'
import { LANGS, type Lang } from '../data/text'
import { classOf, isNote, isParticular, mainName, typeName, type Entry, type Relation, type World } from '../data/types'
import { useCanon, useImageUrl, usePreference } from './context'
import { MapMenu, RelationPicker, type MenuItem } from './MapEditing'
import { boundsBetween, boxPath, boxSelect, insideOf, layOut, RADIUS, regionPath, type MapNode, type Membership, type Point } from './mapLayout'
import { Peek } from './Peek'
import { RelationTypes } from './RelationTypes'
import { TypeFilter, useHiddenTypes } from './TypeFilter'
import { WritingLanguage } from './Writing'

const MAP_CLASSES: ClassId[] = ['character', 'group', 'artifact']
const DIAMOND = RADIUS * 1.25
/** The radius of a group's avatar, before its name. */
const BADGE = 11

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

/** A press on the map that may still become a drag. */
interface Press {
  does: 'move' | 'box' | 'pan'
  /** What was pressed, for when it turns out to be a click. */
  target: EventTarget
  id?: string
  x: number
  y: number
  camera: Camera
  moved: boolean
}

/** The part of the map in view. */
interface Camera {
  left: number
  top: number
  /** How many units of the map one pixel covers. */
  unit: number
}

/** A relation being made or changed, and where its form stands. */
interface Draft {
  from: string[]
  to?: string
  relation?: string
  at: Point
  /** Where an entry goes that was not on the map before. */
  spot: Point
}

export function RelationsView() {
  const { store, world, place, go, asOf, setAsOf, lang } = useCanon()
  const [hidden, setHidden] = useHiddenTypes('relations')
  const [secrets, setSecrets] = usePreference('show-secrets', true)
  const [region, setRegion] = usePreference<RegionStyle>('region-style', { shape: 'fluid', fluid: 0.6, box: 0.5 })
  const [managing, setManaging] = useState(false)
  const [hovered, setHovered] = useState<string | null>(null)
  const [unlinked, setUnlinked] = usePreference('show-unlinked', false)
  const [moving, setMoving] = useState<{ ids: string[]; by: Point } | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [box, setBox] = useState<{ start: Point; end: Point } | null>(null)
  const [linking, setLinking] = useState<{ from: string[]; to: Point | null } | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [menu, setMenu] = useState<{ at: Point; label: string; items: MenuItem[] } | null>(null)

  // Places and ideas stay off the map, and so do things that are not one of a kind.
  const { nodes, roomy, links, memberships } = useMemo(() => {
    const onMap = (e: Entry | undefined) => !!e && MAP_CLASSES.includes(classOf(world, e)!) && isParticular(world, e) && !hidden.includes(e.typeId)
    const shown = world.relations.filter((r) => onMap(store.get(r.from)) && onMap(store.get(r.to)))
    const inside = shown.filter((r) => isInside(world, r))
    const alone = unlinked ? world.entries.filter(onMap).map((e) => e.id) : []
    const halfOf = (e: Entry, l: Lang) => (classOf(world, e) === 'group' ? textWidth(mainName(e, l)) / 2 + 4 : RADIUS)
    const nodes = [...new Set([...shown.flatMap((r) => [r.from, r.to]), ...alone])].sort().map((id): MapNode => {
      const entry = store.get(id)!
      const classId = classOf(world, entry)
      return { id, shape: classId === 'group' ? 'region' : classId === 'artifact' ? 'diamond' : 'circle', half: halfOf(entry, lang) + (classId === 'group' && entry.avatarId ? BADGE + 3 : 0) }
    })
    // Room for a group's name in every language, so that nothing moves when the language changes, or when it gets an avatar.
    const roomy = nodes.map((n) => ({ ...n, half: Math.max(...LANGS.map((l) => halfOf(store.get(n.id)!, l))) }))
    return { nodes, roomy, links: shown.filter((r) => !inside.includes(r)), memberships: inside.map((r) => ({ member: r.from, group: r.to })) }
  }, [world, store, hidden, unlinked, lang])
  const shapeKey = JSON.stringify([roomy, links.map((r) => [r.from, r.to]), memberships])
  // Only a change to who is related to whom, or a drag, needs a new layout.
  const points = useMemo(() => layOut(roomy, links, memberships, world.positions), [shapeKey, world.positions])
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
  const edges = current.filter((r) => !isInside(world, r) || touches(r) || hovered === r.id)
  const belong = current.filter((r) => isInside(world, r)).map((r) => ({ member: r.from, group: r.to }))
  // Several entries can be selected at once, while the address holds only one.
  const several = focus ? [] : picked.filter((id) => here.has(id))
  const chosen = focus && here.has(focus.id) ? [focus.id] : several
  const select = (ids: string[]) => {
    setPicked(ids)
    go({ entryId: ids.length === 1 ? ids[0] : undefined })
  }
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
      return { ...n, depth, size: inside.size, path: (region.shape === 'box' ? boxPath : regionPath)(at(n.id), n.half, members, outsiders, depth, region[region.shape]) }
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
  const [camera, setCamera] = useState<Camera | null>(null)
  const [size, setSize] = useState({ width: 900, height: 640 })
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setSize({ width: e.contentRect.width || 1, height: e.contentRect.height || 1 }))
    observer.observe(svg.current!)
    return () => observer.disconnect()
  }, [])
  const fit = useMemo((): Camera => {
    const all = [...points.values()]
    if (!all.length) return { left: -450, top: -300, unit: 1 }
    // The edge of a region reaches past the name and members inside it.
    const xs = roomy.flatMap(({ id, half }) => [points.get(id)!.x - half - 30, points.get(id)!.x + half + 30])
    const ys = all.map((p) => p.y)
    const width = Math.max(...xs) - Math.min(...xs) + 90
    const height = Math.max(...ys) - Math.min(...ys) + 160
    const unit = Math.max(width / size.width, height / size.height, 500 / size.width)
    return {
      left: (Math.max(...xs) + Math.min(...xs) - size.width * unit) / 2,
      top: (Math.max(...ys) + Math.min(...ys) - size.height * unit) / 2 + 10,
      unit,
    }
  }, [points, size])
  const cam = camera ?? fit
  const { unit } = cam
  /** A place on the screen, measured from the corner of the map. */
  const onScreen = (e: { clientX: number; clientY: number }): Point => {
    const b = svg.current!.getBoundingClientRect()
    return { x: e.clientX - b.left, y: e.clientY - b.top }
  }
  const onMap = (p: Point): Point => ({ x: cam.left + p.x * unit, y: cam.top + p.y * unit })

  // Opening the panel narrows the map. The view stays still, unless that would hide the selected entry.
  const focusId = focus?.id
  useEffect(() => {
    const p = focusId && points.get(focusId)
    if (!camera || !p) return
    const margin = 60 * unit
    const left = Math.min(Math.max(camera.left, p.x + margin - size.width * unit), p.x - margin)
    const top = Math.min(Math.max(camera.top, p.y + margin - size.height * unit), p.y - margin)
    if (left !== camera.left || top !== camera.top) setCamera({ left, top, unit })
  }, [focusId, size])

  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => {
    e.preventDefault()
    const p = onScreen(e)
    const next = Math.min(4000 / size.width, Math.max(200 / size.width, unit * Math.exp(e.deltaY * 0.0015)))
    setCamera({ left: cam.left + p.x * (unit - next), top: cam.top + p.y * (unit - next), unit: next })
  }
  useEffect(() => {
    const el = svg.current!
    const on = (e: WheelEvent) => wheel.current(e)
    el.addEventListener('wheel', on, { passive: false })
    return () => el.removeEventListener('wheel', on)
  }, [])

  // Space turns a drag into a pan, and Escape leaves whatever was started.
  const space = useRef(false)
  const escape = useRef(() => {})
  escape.current = () => {
    if (draft || menu) return
    if (linking || box) {
      setLinking(null)
      setBox(null)
      press.current = null
    } else if (several.length) select([])
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as Element).closest?.('input, textarea, select, button, a, [contenteditable]')
      if (e.key === ' ' && !typing) {
        e.preventDefault()
        space.current = e.type === 'keydown'
      }
      if (e.type === 'keyup' && e.key === ' ') space.current = false
      if (e.type === 'keydown' && e.key === 'Escape' && !typing) escape.current()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
    }
  }, [])

  /** Starts a line from an entry, or from every selected one. */
  const startLink = (id: string) => setLinking({ from: chosen.includes(id) ? chosen : [id], to: null })
  const finishLink = (to: string | undefined, at: Point) => {
    if (!linking || (to && linking.from.includes(to))) return
    setLinking(null)
    setDraft({ from: linking.from, to, at, spot: onMap(at) })
  }
  const relate = ({ type, forward }: Side) => {
    const { from, to, relation, spot } = draft!
    setDraft(null)
    const ends = (id: string) => (forward ? { from: id, to: to! } : { from: to!, to: id })
    if (relation) return store.patch('relations', relation, { typeId: type.id, ...ends(from[0]) })
    const added = from
      .filter((id) => id !== to)
      .map((id): Relation => ({ id: crypto.randomUUID(), typeId: type.id, ...ends(id) }))
      .filter((r) => !world.relations.some((x) => x.typeId === r.typeId && ((x.from === r.from && x.to === r.to) || (isMutual(type) && x.from === r.to && x.to === r.from))))
    const target = store.get(to)!
    if (hidden.includes(target.typeId)) setHidden(hidden.filter((id) => id !== target.typeId))
    // Everything stays where it is, so that a new line does not rearrange the map.
    store.change(
      (w) => ({ ...w, relations: [...w.relations, ...added], positions: { ...w.positions, [to!]: spot, ...Object.fromEntries(points) } }),
      added.length ? t('Added “{name}”.', { name: reads({ type, forward }) }) : t('They are already related that way.'),
    )
    setCamera(cam)
  }

  const nodeMenu = (id: string, at: Point) => {
    const entry = store.get(id)!
    const group = chosen.includes(id) && chosen.length > 1 ? chosen : [id]
    const inside = insideOf(id, belong)
    const items: MenuItem[] = [{ label: group.length > 1 ? t('Relate all {n} to…', { n: group.length }) : t('Add a relation…'), pick: () => setLinking({ from: group, to: null }) }]
    if (group.length === 1) {
      if (inside.size) items.push({ label: t('Select its members'), pick: () => select([...inside]) })
      items.push({ label: t('Open the full entry'), pick: () => go({ view: 'entries', entryId: id }) })
    }
    setMenu({ at, label: group.length > 1 ? t('{n} entries', { n: group.length }) : mainName(entry, lang), items })
  }
  const relationMenu = (id: string, at: Point) => {
    const r = world.relations.find((x) => x.id === id)!
    const type = relationType(world, r.typeId)!
    const [from, to] = [store.get(r.from)!, store.get(r.to)!]
    const turns = !isMutual(type) && type.from.includes(classOf(world, to)!) && type.to.includes(classOf(world, from)!)
    setMenu({
      at,
      label: `${mainName(from, lang)} ${known(type.forward)} ${mainName(to, lang)}`,
      items: [
        { label: t('Change class or type…'), pick: () => setDraft({ from: [r.from], to: r.to, relation: id, at, spot: onMap(at) }) },
        ...(turns ? [{ label: t('Swap direction'), pick: () => store.patch('relations', id, { from: r.to, to: r.from }) }] : []),
        { label: r.secret ? t('Make it known') : t('Make it secret'), pick: () => store.patch('relations', id, { secret: !r.secret }) },
        { label: t('Remove'), danger: true, pick: () => store.change((w) => ({ ...w, relations: w.relations.filter((x) => x.id !== id) }), t('Removed the relation.')) },
      ],
    })
  }

  const press = useRef<Press | null>(null)
  const lastClick = useRef<{ id?: string; x: number; y: number; time: number }>({ x: 0, y: 0, time: 0 })
  const nodeUnder = (target: EventTarget) => (target as Element).closest<SVGElement>('[data-node]')?.dataset.node
  const relationUnder = (target: EventTarget) => (target as Element).closest<SVGElement>('[data-relation]')?.dataset.relation
  const click = (e: React.PointerEvent, { id, target }: Press) => {
    const at = onScreen(e)
    if (linking) return finishLink(id, at)
    const last = lastClick.current
    const twice = e.timeStamp - last.time < 450 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6
    lastClick.current = { id, x: e.clientX, y: e.clientY, time: twice ? 0 : e.timeStamp }
    // The first click may have moved the map, so the entry is the one it hit.
    if (twice && last.id) return startLink(last.id)
    const relation = relationUnder(target)
    if (relation && !id) return relationMenu(relation, at)
    // Keeps the map still while the panel opens beside it.
    setCamera(cam)
    if (!e.shiftKey) select(id ? [id] : [])
    else if (id) select(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id])
  }
  const pointer = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button > 1) return
      // Stops the browser's own scrolling with the middle button.
      if (e.button === 1) e.preventDefault()
      const id = nodeUnder(e.target)
      const area = (e.target as Element).classList.contains('region')
      const pan = e.button === 1 || space.current || (e.pointerType === 'touch' && !id)
      // A group moves by its name, or by its area once selected. Otherwise its area is a place to start a box.
      const does = pan ? 'pan' : id && !linking && (!area || chosen.includes(id)) ? 'move' : 'box'
      press.current = { does, target: e.target, id, x: e.clientX, y: e.clientY, camera: cam, moved: false }
      svg.current!.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (linking) setLinking({ ...linking, to: onMap(onScreen(e)) })
      const d = press.current
      if (!d) return
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return
      d.moved = true
      const by = { x: (e.clientX - d.x) * unit, y: (e.clientY - d.y) * unit }
      if (d.does === 'pan') setCamera({ unit, left: d.camera.left - by.x, top: d.camera.top - by.y })
      else if (d.does === 'move') {
        const ids = chosen.includes(d.id!) ? chosen : [d.id!]
        // A group takes its members along.
        setMoving({ ids: [...new Set(ids.flatMap((id) => [id, ...insideOf(id, memberships)]))], by })
      } else if (!linking) setBox({ start: onMap(onScreen({ clientX: d.x, clientY: d.y })), end: onMap(onScreen(e)) })
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = press.current
      press.current = null
      if (!d) return
      if (!d.moved) {
        if (e.button === 0) click(e, d)
      } else if (moving) {
        // Pin every entry where it is now, so that moving one does not disturb the rest.
        store.change((w) => ({ ...w, positions: { ...w.positions, ...Object.fromEntries(points), ...Object.fromEntries(moving.ids.map((id) => [id, at(id)])) } }))
        setCamera(cam)
      } else if (box) {
        const found = boxSelect(box.start, box.end, nodes.filter((n) => here.has(n.id)), at, belong)
        setCamera(cam)
        select(e.shiftKey ? [...new Set([...chosen, ...found])] : found)
      }
      setMoving(null)
      setBox(null)
    },
    onPointerCancel: () => {
      press.current = null
      setMoving(null)
      setBox(null)
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      press.current = null
      if (linking) return setLinking(null)
      const [id, relation] = [nodeUnder(e.target), relationUnder(e.target)]
      if (id) nodeMenu(id, onScreen(e))
      else if (relation) relationMenu(relation, onScreen(e))
    },
  }
  const lineEnd = (id: string) => ({ ...byId.get(id)!, ...at(id) })
  const boxed = box && new Set(boxSelect(box.start, box.end, nodes.filter((n) => here.has(n.id)), at, belong))
  const marked = (id: string) => (boxed ? boxed.has(id) : several.includes(id))

  return (
    <div className="with-peek">
      <main className="relations">
        <header className="toolbar">
          <h1>{t('Relations')}</h1>
          <TypeFilter classes={MAP_CLASSES} hidden={hidden} onChange={setHidden} />
          <span className="spacer" />
          <label className="check">
            <input type="checkbox" checked={secrets} onChange={(e) => setSecrets(e.target.checked)} />
            {t('Show secrets')}
          </label>
          <label className="check">
            <input type="checkbox" checked={unlinked} onChange={(e) => setUnlinked(e.target.checked)} />
            {t('Show unlinked')}
          </label>
          <button aria-pressed={managing} onClick={() => setManaging(!managing)}>{t('Relation types')}</button>
          <button onClick={() => setCamera(null)}>{t('Fit')}</button>
          {Object.keys(world.positions).length > 0 && (
            <button
              onClick={() => {
                store.change((w) => ({ ...w, positions: {} }), t('Arranged the map again.'))
                setCamera(null)
              }}
            >
              {t('Arrange')}
            </button>
          )}
          <WritingLanguage />
        </header>
        <div className="map-area">
        <svg ref={svg} className="map" data-linking={!!linking || undefined} viewBox={`${cam.left} ${cam.top} ${size.width * unit} ${size.height * unit}`} {...pointer} role="group" aria-label={t('Map of relations')}>
          <defs>
            <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M1 1l5.5 3L1 7" />
            </marker>
          </defs>
          {regions.map((g) => (
            <path key={g.id} className={`region${near && !near.has(g.id) ? ' dim' : ''}`} data-node={g.id} data-class="group" data-selected={focus?.id === g.id || marked(g.id) || undefined} d={g.path} />
          ))}
          {[...fan.values()].flatMap((group) =>
            group.map((r, i) => (
              <Edge key={r.id} relation={r} a={lineEnd(r.from)} b={lineEnd(r.to)} bend={(i - (group.length - 1) / 2) * 46 * (r.from < r.to ? 1 : -1)} named={touches(r) || hovered === r.id} onHover={setHovered} dim={!!near && !touches(r)} />
            )),
          )}
          {nodes.map(({ id, shape, half }) => here.has(id) && (
            <NodeMark key={id} entry={store.get(id)!} shape={shape} half={half} at={at(id)} selected={focus?.id === id || marked(id)} dim={!!near && !near.has(id)} onHover={setHovered} onOpen={() => {
              const p = { x: (at(id).x - cam.left) / unit, y: (at(id).y - cam.top) / unit }
              return linking ? finishLink(id, p) : select([id])
            }} />
          ))}
          {(linking?.to ? linking.from.map((id) => [id, linking.to!] as const) : draft && !draft.relation ? draft.from.map((id) => [id, draft.to && here.has(draft.to) ? at(draft.to) : draft.spot] as const) : []).map(([id, end]) => (
            <line key={id} className="new-line" x1={at(id).x} y1={at(id).y} x2={end.x} y2={end.y} />
          ))}
          {box && <SelectionBox {...box} />}
        </svg>
        {linking ? (
          <p className="map-hint" role="status">{t('Click the entry to relate to, or an empty spot to find or create one. Esc cancels.')}</p>
        ) : several.length > 1 && (
          <p className="map-hint" role="status">
            {t('{n} selected', { n: several.length })}
            <button className="text" onClick={() => setLinking({ from: several, to: null })}>{t('Relate them to…')}</button>
            <button className="text" onClick={() => select([])}>{t('Clear')}</button>
          </p>
        )}
        {regions.length > 0 && <RegionBar value={region} onChange={setRegion} />}
        {menu && <MapMenu key={`${menu.at.x} ${menu.at.y}`} {...menu} onClose={() => setMenu(null)} />}
        {draft && (
          <RelationPicker
            key={draft.to ?? ''}
            at={draft.at}
            from={draft.from.flatMap((id) => store.get(id) ?? [])}
            to={store.get(draft.to)}
            current={world.relations.find((r) => r.id === draft.relation)}
            classes={MAP_CLASSES}
            onTarget={(e) => setDraft({ ...draft, to: e.id })}
            onPick={relate}
            onClose={() => setDraft(null)}
          />
        )}
        </div>
        {!nodes.length && (
          <p className="quiet empty-map">
            {world.relations.length ? t('Nothing to show. The filter may be hiding it, or the relations only involve places, ideas or generic artifacts.') : t('No relations yet. Turn on “Show unlinked” to see your characters and groups, then double-click one to relate it to another.')}
          </p>
        )}
        <Key edges={edges} />
        <p className="map-tips">
          {t('Drag right to select what is fully inside the box, or left to select everything it touches. Double-click or right-click an entry to relate it. Pan with the middle button, or hold Space and drag.')}
        </p>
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

/** Solid when it takes what is inside, dashed when it takes all it touches. */
function SelectionBox({ start, end }: { start: Point; end: Point }) {
  const b = boundsBetween(start, end)
  return <rect className={`selection-box${end.x < start.x ? ' crossing' : ''}`} x={b.left} y={b.top} width={b.right - b.left} height={b.bottom - b.top} />
}

function Edge({ relation, a, b, bend, named, dim, onHover }: { relation: Relation; a: Placed; b: Placed; bend: number; named: boolean; dim: boolean; onHover(id: string | null): void }) {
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
  const mutual = isMutual(type)
  const from = trim(a, mutual ? 5 : 3)
  const to = trim(b, 5)
  const label = { x: from.x / 4 + mid.x / 2 + to.x / 4, y: from.y / 4 + mid.y / 2 + to.y / 4 }
  const path = `M${from.x} ${from.y}Q${mid.x} ${mid.y} ${to.x} ${to.y}`
  return (
    <g data-relation={relation.id} onPointerEnter={() => onHover(relation.id)} onPointerLeave={() => onHover(null)} className={`edge${dim ? ' dim' : ''}${relation.secret ? ' hush' : ''}`} data-colour={world.relationFamilies.find((f) => f.id === type.familyId)?.colour ?? 8}>
      <path className="hit" d={path} />
      <path d={path} markerStart={mutual ? 'url(#arrow)' : undefined} markerEnd="url(#arrow)" />
      {named && <text x={label.x} y={label.y + 3}>{known(type.forward)}</text>}
    </g>
  )
}

function NodeMark({ entry, shape, half, at, selected, dim, onHover, onOpen }: { entry: Entry; shape: MapNode['shape']; half: number; at: Point; selected: boolean; dim: boolean; onHover(id: string | null): void; onOpen(): void }) {
  const { world, lang } = useCanon()
  const url = useImageUrl(entry.avatarId)
  const name = mainName(entry, lang)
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
      aria-label={`${name}, ${typeName(world, entry)}`}
      aria-pressed={selected}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      onPointerEnter={() => onHover(entry.id)}
      onPointerLeave={() => onHover(null)}
    >
      {shape === 'region' ? (
        url ? (
          <>
            <g transform={`translate(${BADGE - half} 0)`}>
              <circle className="back" r={BADGE} />
              <image href={url} x={-BADGE} y={-BADGE} width={BADGE * 2} height={BADGE * 2} preserveAspectRatio="xMidYMid slice" style={{ clipPath: 'circle(50%)' }} />
              <circle className="rim" r={BADGE} />
            </g>
            <text className="group-name" x={BADGE * 2 + 6 - half} y={5} style={{ textAnchor: 'start' }}>{name}</text>
          </>
        ) : (
          <text className="group-name" y={5}>{name}</text>
        )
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

interface RegionStyle {
  shape: 'fluid' | 'box'
  /** How blobby a fluid region is, and how round the corners of a box are. Both from 0 to 1. */
  fluid: number
  box: number
}

/** How groups are drawn, changed right on the map. */
function RegionBar({ value, onChange }: { value: RegionStyle; onChange(next: RegionStyle): void }) {
  const fluid = value.shape === 'fluid'
  return (
    <div className="region-bar" role="group" aria-label={t('Group shape')}>
      <div className="switch">
        <button aria-pressed={fluid} onClick={() => onChange({ ...value, shape: 'fluid' })}>{t('Fluid')}</button>
        <button aria-pressed={!fluid} onClick={() => onChange({ ...value, shape: 'box' })}>{t('Box')}</button>
      </div>
      <label>
        {fluid ? t('Blobbiness') : t('Corners')}
        <input type="range" min={0} max={1} step={0.05} value={value[value.shape]} onChange={(e) => onChange({ ...value, [value.shape]: e.target.valueAsNumber })} />
      </label>
    </div>
  )
}

/** What the shapes and the lines on the map mean. */
function Key({ edges }: { edges: Relation[] }) {
  const { world } = useCanon()
  const used = new Set(edges.map((r) => relationType(world, r.typeId)?.familyId))
  return (
    <div className="map-key" aria-label={t('Key')}>
      <span data-class="character"><svg width="14" height="14"><circle cx="7" cy="7" r="5.5" /></svg>{t('Character')}</span>
      <span data-class="artifact"><svg width="14" height="14"><path d="M7 1L13 7L7 13L1 7Z" /></svg>{t('Unique artifact')}</span>
      <span data-class="group"><svg width="20" height="14"><rect x="1" y="1" width="18" height="12" rx="6" /></svg>{t('Group and its members')}</span>
      {world.relationFamilies.filter((f) => used.has(f.id)).map((f) => (
        <span key={f.id} data-colour={f.colour}><i />{known(f.name)}</span>
      ))}
    </div>
  )
}

/** Steps through history one event at a time. */
function TimeBar({ asOf, setAsOf }: { asOf: number | null; setAsOf(axis: number | null): void }) {
  const { world, lang } = useCanon()
  const events = datedEvents(world)
  if (!events.length) return null
  const reached = asOf === null ? -1 : events.findLastIndex((e) => e.range.from <= asOf)
  const event = events[reached]?.event
  return (
    <footer className="time-bar">
      <label className="check">
        <input type="checkbox" checked={asOf === null} onChange={(e) => setAsOf(e.target.checked ? null : events.at(-1)!.range.from)} />
        {t('All of time')}
      </label>
      <input
        type="range"
        aria-label={t('Moment in history')}
        aria-valuetext={event ? t('After {name}', { name: mainName(event, lang) }) : t('All of time')}
        min={0}
        max={events.length - 1}
        value={asOf === null ? events.length - 1 : Math.max(0, reached)}
        onChange={(e) => setAsOf(events[+e.target.value].range.from)}
      />
      <output>
        {asOf === null ? t('Showing every relation, past and present') : event
            ? t('{date}, after {name}', { date: formatAxis(asOf, world.calendars), name: mainName(event, lang) })
            : formatAxis(asOf, world.calendars)}
      </output>
    </footer>
  )
}
