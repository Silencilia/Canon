import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { calendarAt, epochs, formatAxisYear, formatRange, monthAt, parseDate } from '../data/dates'
import { allScenes, datedEvents, entrySpan } from '../data/derive'
import { CLASSES, ENTITY_CLASSES } from '../data/taxonomy'
import { classOf, isNote, mainName, typeOf, type Entry } from '../data/types'
import { Calendars } from './Calendars'
import { TypeFilter, useHiddenTypes } from './TypeFilter'
import { useCanon, usePreference } from './context'
import { Peek } from './Peek'

interface Span {
  from: number
  to: number
}

const STEPS = [1 / 12, 0.25, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
const LABELS = 190
const LEVEL = 30

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(900)
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

/** Roughly how wide a label is, with Chinese characters twice as wide as Latin ones. */
const labelWidth = (text: string) => [...text].reduce((w, c) => w + (c > '\u2e80' ? 13 : 6.9), 0)

export function TimelineView() {
  const { store, world, place, go, asOf, setAsOf } = useCanon()
  const [ref, fullWidth] = useWidth()
  const width = Math.max(200, fullWidth - LABELS)
  const [settings, setSettings] = useState(false)

  const [calendarId, setCalendarId] = usePreference('years-in', '')
  const [hidden, setHidden] = useHiddenTypes('timeline')
  const yearText = (axis: number) => formatAxisYear(axis, world.calendars, calendarId)

  const events = useMemo(() => datedEvents(world).filter(({ event }) => !hidden.includes(event.typeId)), [world, hidden])
  const undated = world.entries.filter((e) => classOf(world, e) === 'event' && !e.start && !hidden.includes(e.typeId))
  const lives = useMemo(() => {
    const order = new Map(ENTITY_CLASSES.flatMap((c) => world.types.filter((t) => t.classId === c)).map((t, i) => [t.id, i]))
    return world.entries
      .filter((e) => order.has(e.typeId) && !hidden.includes(e.typeId) && (e.start || e.end || events.some((x) => x.event.involved?.includes(e.id))))
      .sort((a, b) => order.get(a.typeId)! - order.get(b.typeId)! || mainName(a).localeCompare(mainName(b)))
  }, [world, events, hidden])

  const all = useMemo<Span>(() => {
    const points = [...events.flatMap((e) => [e.range.from, e.range.to]), ...lives.flatMap((e) => Object.values(entrySpan(e, world)))].filter((x) => x !== null)
    if (!points.length) return { from: 0, to: 100 }
    const [from, to] = [Math.min(...points), Math.max(...points)]
    const room = Math.max(2, (to - from) * 0.06)
    // Extra room on the right for the names of the latest events.
    return { from: from - room, to: to + room * 4.5 }
  }, [events, lives, world])
  /** The later events, which are usually where the story is. */
  const recent = useMemo<Span>(() => {
    const later = events.slice(Math.floor(events.length / 2))
    if (later.length < 2) return all
    const from = later[0].range.from
    const to = later.at(-1)!.range.to
    const room = Math.max(1, (to - from) * 0.08)
    return { from: from - room, to: to + room * 4 }
  }, [events, all])

  const [span, setSpan] = useState<Span>(recent)
  // Removing the main calendar moves the start of the axis, so the view has to find the events again.
  const calendarIds = world.calendars.map((c) => c.id).join()
  const seenIds = useRef(calendarIds)
  useEffect(() => {
    if (seenIds.current !== calendarIds) setSpan(recent)
    seenIds.current = calendarIds
  }, [calendarIds, recent])
  const x = (axis: number) => ((axis - span.from) / (span.to - span.from)) * width
  const perYear = width / (span.to - span.from)

  const zoom = (factor: number, at = 0.5) =>
    setSpan((s) => {
      const size = Math.min(20000, Math.max(0.5, (s.to - s.from) * factor))
      const pivot = s.from + (s.to - s.from) * at
      return { from: pivot - size * at, to: pivot + size * (1 - at) }
    })
  const pan = (px: number) => setSpan((s) => ({ from: s.from + (px / width) * (s.to - s.from), to: s.to + (px / width) * (s.to - s.from) }))

  // Ctrl and wheel, or a pinch, zooms. Sideways scrolling pans. Plain scrolling still moves down the rows.
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => {
    const sideways = e.shiftKey ? e.deltaY : e.deltaX
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      const box = ref.current!.getBoundingClientRect()
      zoom(Math.exp(e.deltaY * 0.004), Math.min(1, Math.max(0, (e.clientX - box.left - LABELS) / width)))
    } else if (sideways) {
      e.preventDefault()
      pan(sideways)
    }
  }
  useEffect(() => {
    const el = ref.current!
    const on = (e: WheelEvent) => wheel.current(e)
    el.addEventListener('wheel', on, { passive: false })
    return () => el.removeEventListener('wheel', on)
  }, [ref])

  const drag = useRef<{ x: number; moved: boolean } | null>(null)
  const canvas = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || (e.target as Element).closest('button')) return
      drag.current = { x: e.clientX, moved: false }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current
      if (!d) return
      const by = d.x - e.clientX
      if (!d.moved && Math.abs(by) < 4) return
      d.moved = true
      d.x = e.clientX
      pan(by)
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = drag.current
      drag.current = null
      if (!d || d.moved) return
      const px = e.clientX - ref.current!.getBoundingClientRect().left - LABELS
      if (px >= 0) setAsOf(span.from + (px / width) * (span.to - span.from))
    },
  }

  const step = STEPS.find((s) => s * perYear > 78) ?? 2000
  const ticks: number[] = []
  // Ticks fall on round years of the calendar being shown.
  const shownCalendar = calendarAt((span.from + span.to) / 2, world.calendars, calendarId)
  const gap = step * shownCalendar.yearLength
  const zero = epochs(world.calendars).get(shownCalendar.id)! - shownCalendar.yearLength
  for (let t = zero + Math.ceil((span.from - zero) / gap) * gap; t < span.to; t += gap) ticks.push(t)

  const selected = store.get(place.entryId)
  const focus = selected && isNote(selected) ? undefined : selected
  const related = (event: Entry) => !focus || event.id === focus.id || !!event.involved?.includes(focus.id) || !!focus.involved?.includes(event.id)

  // Which scenes show each event, so the story is visible against history.
  const told = useMemo(() => {
    const map = new Map<string, { id: string; number: string; title: string }[]>()
    for (const { scene, number } of allScenes(world)) {
      for (const id of scene.eventIds) map.set(id, [...(map.get(id) ?? []), { id: scene.id, number, title: scene.title }])
    }
    return map
  }, [world])

  // Stack event labels so that none overlap.
  const ends: number[] = []
  const placed = events
    .filter((e) => e.range.to >= span.from && e.range.from <= span.to)
    .map((e) => {
      const left = x(e.range.from)
      const long = (e.range.to - e.range.from) * perYear
      const wide = long > 14
      const scenes = told.get(e.event.id) ?? []
      const right = left + Math.max(long, labelWidth(mainName(e.event)) + 26 + scenes.length * 34) + 10
      let level = ends.findIndex((end) => end < left)
      if (level < 0) level = ends.length
      ends[level] = right
      return { ...e, left, long, wide, level, scenes }
    })

  const addEvent = () => {
    const at = asOf ?? (span.from + span.to) / 2
    const event = store.createEntry('New event', store.firstType('event'), {
      start: parseDate(yearText(at), world.calendars) ?? undefined,
      involved: focus && classOf(world, focus) !== 'event' ? [focus.id] : [],
    })
    go({ entryId: event.id })
  }

  const open = (e: Entry) => go({ entryId: e.id })
  return (
    <div className="with-peek">
      <main className="timeline">
        <header className="toolbar">
          <h1>Timeline</h1>
          <button onClick={addEvent}>New event</button>
          <TypeFilter classes={[...ENTITY_CLASSES, 'event']} hidden={hidden} onChange={setHidden} />
          <span className="spacer" />
          <button aria-label="Zoom out" onClick={() => zoom(1.5)}>−</button>
          <button aria-label="Zoom in" onClick={() => zoom(1 / 1.5)}>+</button>
          <button onClick={() => setSpan(recent)}>Recent</button>
          <button onClick={() => setSpan(all)}>All</button>
          <button aria-expanded={settings} onClick={() => setSettings(!settings)}>Calendars</button>
        </header>
        {settings && <Calendars shownIn={calendarId} onShowIn={setCalendarId} />}
        <div className="lanes" ref={ref} {...canvas}>
          <div className="axis">
            {ticks.map((t) => (
              <span key={t} style={{ left: LABELS + x(t) }}>
                {yearText(t + 1e-6)}
                {step < 1 && `, month ${monthAt(t + 1e-6, world.calendars, calendarId)}`}
              </span>
            ))}
          </div>
          <div className="grid" aria-hidden="true">
            {ticks.map((t) => (
              <i key={t} style={{ left: LABELS + x(t) }} />
            ))}
          </div>
          <div className="lane events" style={{ height: Math.max(2, ends.length) * LEVEL + 20 }}>
            <span className="lane-label">Events</span>
            <div className="track">
              {placed.map(({ event, left, long, wide, level, scenes }) => (
                <div key={event.id} className={`event${related(event) ? '' : ' dim'}`} data-wide={wide || undefined} style={{ left, top: level * LEVEL + 10 }}>
                  <button
                    data-entry-id={event.id}
                    aria-pressed={focus?.id === event.id}
                    title={formatRange(event.start, event.end, world.calendars)}
                    onClick={() => open(event)}
                  >
                    <i className={`mark${event.start?.approximate ? ' vague' : ''}`} style={wide ? { width: long } : undefined} />
                    {/* Keep the name in view when a long event starts off screen. */}
                    <span style={wide && left < 0 ? { marginLeft: Math.min(-left, long) } : undefined}>{mainName(event)}</span>
                  </button>
                  {scenes.map((s) => (
                    <button key={s.id} className="scene-badge" title={`Scene ${s.number}: ${s.title}`} onClick={() => go({ view: 'story', sceneId: s.id })}>
                      {s.number}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
          {lives.map((e, i) => {
            const classId = classOf(world, e)!
            const first = i === 0 || classOf(world, lives[i - 1]) !== classId
            const life = entrySpan(e, world)
            const own = events.filter((v) => v.event.involved?.includes(e.id))
            const from = life.from ?? (own.length ? own[0].range.from : span.from)
            const to = life.to ?? Math.max(all.to, span.to)
            const dim = focus && focus.id !== e.id && !focus.involved?.includes(e.id)
            return (
              <Fragment key={e.id}>
              {first && <h2 className="lane-class">{CLASSES[classId].name}</h2>}
              <div className={`lane life${dim ? ' dim' : ''}`} data-class={classId} data-selected={focus?.id === e.id || undefined}>
                <button className="lane-label" data-entry-id={e.id} title={typeOf(world, e)?.name} onClick={() => open(e)}>
                  <i className="dot" />
                  <span>{mainName(e)}</span>
                </button>
                <div className="track">
                  {to > span.from && from < span.to && (
                    <i
                      className={`life-line${life.from === null ? ' open-start' : ''}${life.to === null ? ' open-end' : ''}`}
                      style={{ left: Math.max(-4, x(from)), width: Math.min(width + 4, x(to)) - Math.max(-4, x(from)) }}
                    />
                  )}
                  {own.map((v) => (
                    <button
                      key={v.event.id}
                      className="life-event"
                      data-entry-id={v.event.id}
                      aria-label={mainName(v.event)}
                      style={{ left: x(v.range.from) }}
                      onClick={() => open(v.event)}
                    />
                  ))}
                </div>
              </div>
              </Fragment>
            )
          })}
          {asOf !== null && asOf >= span.from && asOf <= span.to && (
            <div className="as-of" style={{ left: LABELS + x(asOf) }}>
              <span>{yearText(asOf)}</span>
            </div>
          )}
        </div>
        <footer className="timeline-foot">
          {asOf === null ? (
            <p className="quiet">Click a year to look at the world at that time. Drag to move, and hold Ctrl while scrolling to zoom.</p>
          ) : (
            <p>
              Looking at {yearText(asOf)}.{' '}
              <button className="text" onClick={() => go({ view: 'relations' })}>See relations then</button>{' '}
              <button className="text" onClick={() => setAsOf(null)}>Clear</button>
            </p>
          )}
          {undated.length > 0 && (
            <div className="chips">
              <span className="quiet">Events without a date</span>
              {undated.map((e) => (
                <button key={e.id} className="undated" data-entry-id={e.id} onClick={() => open(e)}>
                  {mainName(e)}
                </button>
              ))}
            </div>
          )}
        </footer>
      </main>
      {focus && <Peek key={focus.id} entry={focus} />}
    </div>
  )
}
