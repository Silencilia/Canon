import { t } from '../i18n'
import { Fragment, useEffect, useRef, useState } from 'react'
import { calendarAt, dateAt, formatAxis, formatRange, ticksBetween, toAxis } from '../data/dates'
import { entrySpan } from '../data/derive'
import { CLASSES } from '../data/taxonomy'
import { classOf, mainName, typeName, type Entry } from '../data/types'
import { AvatarOrDot } from './Avatar'
import { bandOf, EventMark, extentOf, LifeLine } from './EventMark'
import type { TimelineProps } from './TimelineView'
import { useCanon } from './context'

export interface Span {
  from: number
  to: number
}

const LABELS = 190
const LEVEL = 30
const AXIS = 30
const LANE = 26
const HEADING = 30

export const zoomed = (span: Span, factor: number, at = 0.5): Span => {
  const size = Math.min(20000, Math.max(10 / 365, (span.to - span.from) * factor))
  const pivot = span.from + (span.to - span.from) * at
  return { from: pivot - size * at, to: pivot + size * (1 - at) }
}

/** How exact a click can be at this zoom. */
export const precisionOf = ({ from, to }: Span) => (to - from < 0.7 ? 'day' : to - from < 8 ? 'month' : 'year')

/** Roughly how wide a label is, with Chinese characters twice as wide as Latin ones. */
const labelWidth = (text: string) => [...text].reduce((w, c) => w + (c > '\u2e80' ? 13 : 6.9), 0)

/** Time from left to right, with a line for each life, to see who and what overlaps. */
export function CompareTimeline({ events, lives, last, focus, related, told, calendarId, open, span, setSpan }: TimelineProps & {
  lives: Entry[]
  /** The end of the last thing that happens, up to which open lives are drawn. */
  last: number
  span: Span
  setSpan(span: Span): void
}) {
  const { world, go, asOf, setAsOf, lang } = useCanon()
  const ref = useRef<HTMLDivElement>(null)
  const [fullWidth, setFullWidth] = useState(900)
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setFullWidth(e.contentRect.width))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const width = Math.max(200, fullWidth - LABELS)
  const perYear = width / (span.to - span.from)
  const x = (axis: number) => (axis - span.from) * perYear
  const pan = (px: number) => setSpan({ from: span.from + px / perYear, to: span.to + px / perYear })

  // Ctrl and wheel, or a pinch, zooms. Sideways scrolling pans. Plain scrolling still moves down the rows.
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => {
    const sideways = e.shiftKey ? e.deltaY : e.deltaX
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      const box = ref.current!.getBoundingClientRect()
      setSpan(zoomed(span, Math.exp(e.deltaY * 0.004), Math.min(1, Math.max(0, (e.clientX - box.left - LABELS) / width))))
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
  }, [])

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
      if (px < 0) return
      const at = span.from + px / perYear
      setAsOf(toAxis(dateAt(at, calendarAt(at, world.calendars, calendarId).id, world.calendars, precisionOf(span)), world.calendars).from)
    },
  }

  const ticks = ticksBetween(span.from, span.to, 100 / perYear, world.calendars, calendarId)

  // Stack events so that none of their names overlap.
  const ends: number[] = []
  const placed = events
    .filter((e) => e.range.to >= span.from && e.range.from <= span.to)
    .map((e) => {
      const extent = extentOf(e, x)
      const scenes = told.get(e.event.id) ?? []
      const text = labelWidth(mainName(e.event, lang)) + 14 + scenes.length * 34
      // A long enough event carries its name on its own line. Otherwise the name follows it.
      const within = extent.size > text + 24
      // Where the name lies over something, it covers it.
      const covers = within || !!extent.maybe
      const left = Math.min(extent.start, extent.maybe?.start ?? extent.start)
      const label = within ? Math.max(extent.start + 12, Math.min(8, extent.start + extent.size - text)) : extent.start + extent.size + 12
      const right = Math.max(extent.start + extent.size, label + text, (extent.maybe?.start ?? 0) + (extent.maybe?.size ?? 0)) + 14
      let level = ends.findIndex((end) => end < left)
      if (level < 0) level = ends.length
      ends[level] = right
      return { ...e, extent, label, covers, level, scenes }
    })
  const eventsHeight = Math.max(2, ends.length) * LEVEL + 20

  // The band of the selected event runs down from it to the last of those involved.
  const chosen = placed.find((e) => e.event.id === focus?.id)
  const band = chosen && bandOf(chosen.extent)
  const involved = (e: Entry) => !!chosen?.event.involved?.includes(e.id)
  const lastInvolved = lives.findLastIndex(involved)
  const startsClass = (i: number) => i === 0 || classOf(world, lives[i - 1]) !== classOf(world, lives[i])
  const bandTop = chosen ? AXIS + 10 + chosen.level * LEVEL + 12 : 0
  const bandBottom = lastInvolved < 0 ? AXIS + eventsHeight : AXIS + eventsHeight + (lastInvolved + 1) * LANE + lives.slice(0, lastInvolved + 1).filter((_, i) => startsClass(i)).length * HEADING

  return (
    <div className="lanes" ref={ref} {...canvas}>
      <div className="axis">
        {ticks.map((t) => (
          <span key={t.at} style={{ left: LABELS + x(t.at) }}>{t.text}</span>
        ))}
      </div>
      <div className="grid" aria-hidden="true">
        {ticks.map((t) => (
          <i key={t.at} style={{ left: LABELS + x(t.at) }} />
        ))}
      </div>
      {band && <i className="band" style={{ left: LABELS + band.start, width: band.size, top: bandTop, height: bandBottom - bandTop }} />}
      <div className="lane events" style={{ height: eventsHeight }}>
        <span className="lane-label">{t('Events')}</span>
        <div className="track">
          {placed.map(({ event, extent, label, covers, level, scenes }) => (
            <div key={event.id} className={`event${related(event) ? '' : ' dim'}`} style={{ top: level * LEVEL + 10 }}>
              <EventMark extent={extent} id={event.id} label={mainName(event, lang)} selected={focus?.id === event.id} inert onOpen={() => open(event)} />
              <div className="event-label" data-covers={covers || undefined} style={{ left: label }}>
                <button data-entry-id={event.id} aria-pressed={focus?.id === event.id} title={formatRange(event.start, event.end, world.calendars)} onClick={() => open(event)}>
                  {mainName(event, lang)}
                </button>
                {scenes.map((s) => (
                  <button key={s.id} className="scene-badge" title={t('Scene {n}: {name}', { n: s.number, name: s.title })} onClick={() => go({ view: 'story', sceneId: s.id })}>
                    {s.number}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      {lives.map((e, i) => {
        const classId = classOf(world, e)!
        const life = entrySpan(e, world)
        const own = events.filter((v) => v.event.involved?.includes(e.id))
        const from = life.from ?? own[0]?.range.from ?? span.from
        const to = life.to ?? Math.max(last, span.to)
        const dim = focus && focus.id !== e.id && !focus.involved?.includes(e.id)
        return (
          <Fragment key={e.id}>
            {startsClass(i) && <h2 className="lane-class">{t(CLASSES[classId].name)}</h2>}
            <div className={`lane life${dim ? ' dim' : ''}`} data-class={classId} data-selected={focus?.id === e.id || undefined}>
              <button className="lane-label" data-entry-id={e.id} title={typeName(world, e)} onClick={() => open(e)}>
                <AvatarOrDot entry={e} />
                <span>{mainName(e, lang)}</span>
              </button>
              <div className="track">
                {band && involved(e) && <i className="band here" style={{ left: band.start, width: band.size }} />}
                {to > span.from && from < span.to && <LifeLine from={Math.max(-4, x(from))} to={Math.min(width + 4, x(to))} openStart={life.from === null} openEnd={life.to === null} />}
                {/* Long events go underneath, so that moments within them can still be clicked. */}
                {own.toSorted((a, b) => b.range.to - b.range.from - (a.range.to - a.range.from)).map((v) => (
                  <EventMark key={v.event.id} extent={extentOf(v, x)} id={v.event.id} label={mainName(v.event, lang)} selected={focus?.id === v.event.id} onOpen={() => open(v.event)} />
                ))}
              </div>
            </div>
          </Fragment>
        )
      })}
      {asOf !== null && asOf >= span.from && asOf <= span.to && (
        <div className="as-of" style={{ left: LABELS + x(asOf) }}>
          <span>{formatAxis(asOf, world.calendars, calendarId)}</span>
        </div>
      )}
    </div>
  )
}
