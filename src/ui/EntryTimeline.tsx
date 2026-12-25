import { t } from '../i18n'
import { useLayoutEffect, useRef, useState } from 'react'
import { ticksBetween } from '../data/dates'
import { datedEvents, entrySpan, eventTime } from '../data/derive'
import { classOf, mainName, type Entry } from '../data/types'
import { useCanon } from './context'
import { bandOf, EventMark, extentOf, LifeLine } from './EventMark'

const NAMES = 96
const MOST = 8

/** A small timeline under an entry: its own life and events, or an event across everyone involved. */
export function EntryTimeline({ entry }: { entry: Entry }) {
  const { store, world, go, lang } = useCanon()
  const ref = useRef<HTMLDivElement>(null)
  const [fullWidth, setWidth] = useState(0)
  const event = classOf(world, entry) === 'event'
  const time = event ? eventTime(entry, world) : null
  const rows = event ? (entry.involved ?? []).flatMap((id) => store.get(id) ?? []) : [entry]
  const events = datedEvents(world).filter(({ event: e }) => e.id === entry.id || rows.some((r) => e.involved?.includes(r.id)))
  const points = [...events.flatMap((e) => [e.range.from, e.range.to]), ...rows.flatMap((r) => Object.values(entrySpan(r, world)))].filter((x) => x !== null)
  const shown = event ? !!time : points.length > 0

  useLayoutEffect(() => {
    if (!shown) return
    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [shown])
  if (!shown) return null

  const names = event && rows.length ? NAMES : 0
  const width = Math.max(1, fullWidth - names)
  const [first, last] = [Math.min(...points), Math.max(...points)]
  const room = Math.max((last - first) * 0.05, 2 / 365)
  const [from, to] = [first - room, last + room]
  const x = (axis: number) => ((axis - from) / (to - from)) * width
  const open = (e: Entry) => go({ view: 'timeline', entryId: e.id })
  const band = time && bandOf(extentOf(time, x))
  return (
    <section className="timeline-preview">
      <h3>
        {t('Timeline')}
        <button className="text" onClick={() => open(entry)}>{t('See on timeline')}</button>
      </h3>
      <div className="entry-timeline" ref={ref}>
        <div className="ticks" style={{ width }}>
          {ticksBetween(from, to, (90 / width) * (to - from), world.calendars)
            .filter((tick) => x(tick.at) < width - 40)
            .map((tick) => (
              <span key={tick.at} style={{ left: x(tick.at) }}>{tick.text}</span>
            ))}
          {band && <i className="band" style={{ left: band.start, width: band.size, top: 0, bottom: 20 }} />}
        </div>
        {event && !rows.length && (
          <div className="row-line">
            <div className="track">
              <EventMark extent={extentOf(time!, x)} id={entry.id} label={mainName(entry, lang)} selected onOpen={() => open(entry)} />
            </div>
          </div>
        )}
        {rows.slice(0, MOST).map((r) => {
          const life = entrySpan(r, world)
          const own = events.filter((e) => e.event.involved?.includes(r.id))
          return (
            <div key={r.id} className="row-line" data-class={classOf(world, r)}>
              {names > 0 && <button data-entry-id={r.id} title={mainName(r, lang)} onClick={() => go({ entryId: r.id })}>{mainName(r, lang)}</button>}
              <div className="track">
                <LifeLine from={x(life.from ?? own[0]?.range.from ?? from)} to={x(life.to ?? to)} openStart={life.from === null} openEnd={life.to === null} />
                {own.toSorted((a, b) => b.range.to - b.range.from - (a.range.to - a.range.from)).map((v) => (
                  <EventMark key={v.event.id} extent={extentOf(v, x)} id={v.event.id} label={mainName(v.event, lang)} selected={v.event.id === entry.id} onOpen={() => open(v.event)} />
                ))}
              </div>
            </div>
          )
        })}
        {rows.length > MOST && <p className="quiet">{t('And {n} more', { n: rows.length - MOST })}</p>}
      </div>
    </section>
  )
}
