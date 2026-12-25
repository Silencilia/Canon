import { t } from '../i18n'
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { calendarAt, convertDate, epochs, formatAxis, formatDate, toAxis, yearAt, type WorldDate } from '../data/dates'
import { entrySpan, type EventTime } from '../data/derive'
import { shown } from '../data/text'
import { ENTITY_CLASSES } from '../data/taxonomy'
import { classOf, mainName, typeName, type Entry } from '../data/types'
import { useCanon, useImageUrl, usePreference } from './context'
import { bandOf, EventMark, LifeLine, type Extent } from './EventMark'
import { Icon } from './Icon'
import { EntryChip, EntryPicker } from './pickers'
import type { TimelineProps } from './TimelineView'

/** From the top of a card to its dot. */
const DOT = 20
const DATES = 116
const TRACK = 16
const LIFE = 76

/**
 * Time from top to bottom, with room to read what happened. The cards set the
 * scale: time passes evenly between one event and the next, and long empty
 * stretches are drawn short.
 */
export function ReadTimeline({ events, focus, related, told, calendarId, open }: TimelineProps) {
  const { store, world, asOf, setAsOf, lang } = useCanon()
  const [followed, setFollowed] = usePreference<string[]>(`followed-${world.id}`, [])
  const { calendars } = world
  const isEvent = !!focus && classOf(world, focus) === 'event'

  // Lines are shown for those being followed, and for whoever the selection involves.
  const involved = !focus ? [] : isEvent ? (focus.involved ?? []) : [focus.id]
  const columns = [...new Set([...followed, ...involved])].flatMap((id) => store.get(id) ?? []).filter((e) => ENTITY_CLASSES.includes(classOf(world, e)!))
  const shownCalendars = [...calendars].sort((a, b) => Number(b.id === calendarId) - Number(a.id === calendarId)).slice(0, 3)

  // Where each card ended up on the page, which everything else lines up with.
  const page = useRef<HTMLDivElement>(null)
  const [tops, setTops] = useState<number[]>([])
  const measure = () => {
    const next = [...page.current!.querySelectorAll<HTMLElement>('.moment')].map((el) => el.offsetTop)
    setTops((now) => (now.length === next.length && now.every((y, i) => y === next[i]) ? now : next))
  }
  useLayoutEffect(measure)
  useEffect(() => {
    const observer = new ResizeObserver(measure)
    observer.observe(page.current!)
    return () => observer.disconnect()
  }, [])
  const ready = tops.length === events.length
  const end = Math.max(...events.map((e) => e.range.to))

  /** Where a point in time falls on the page. */
  const y = (axis: number): number => {
    const i = events.findLastIndex((e) => e.range.from <= axis + 1e-9)
    if (i < 0) return tops[0] + DOT - 34
    const here = tops[i] + DOT
    const from = events[i].range.from
    const [to, there] = i + 1 < events.length ? [events[i + 1].range.from, tops[i + 1] + DOT] : [end, here + 70]
    return here + (there - here) * Math.min(1, (axis - from) / (to - from || 1))
  }
  const extent = (e: EventTime): Extent => {
    const start = tops[events.indexOf(e)] + DOT
    return { start, size: e.lasting ? Math.max(18, y(e.range.to) - start) : 0, lasting: e.lasting, rough: [e.start.approximate, e.end.approximate] }
  }

  // Events that overlap get tracks of their own beside each other.
  const tracks: { until: number; index: number }[] = []
  const trackOf = events.map((e, index) => {
    let track = tracks.findIndex((t) => t.until <= e.range.from + 1e-9)
    if (track < 0) track = tracks.length
    tracks[track] = { until: e.lasting ? e.range.to : e.range.from, index }
    return track
  })
  const spine = Math.max(1, tracks.length) * TRACK + 14
  const left = shownCalendars.length * DATES

  useEffect(() => {
    if (!focus) return
    const first = events.find(({ event }) => event.id === focus.id || event.involved?.includes(focus.id))
    // Choosing an entry in the page keeps its place, and anything out of sight is brought in.
    if (first && (isEvent || !events.some(({ event }) => event.involved?.includes(focus.id) && inSight(page.current!, event.id)))) {
      page.current!.querySelector(`.moment[data-event="${CSS.escape(first.event.id)}"]`)?.scrollIntoView({ block: 'nearest' })
    }
  }, [focus?.id])

  const whole = end - events[0].range.from
  const period = (axis: number): string => {
    const cal = calendarAt(axis, calendars, calendarId)
    const year = yearAt(axis, cal.id, calendars)
    if (whole > 150) return formatDate({ calendarId: cal.id, year: year > 0 ? Math.floor((year - 1) / 100) * 100 + 1 : -Math.ceil(-year / 100) * 100, precision: 'century' }, calendars)
    if (whole > 15 && Math.abs(year) >= 10) return formatDate({ calendarId: cal.id, year: Math.trunc(year / 10) * 10, precision: 'decade' }, calendars)
    return formatDate({ calendarId: cal.id, year, precision: 'year' }, calendars)
  }

  const eras: { name: string; first: number; end: number }[] = []
  events.forEach((e, i) => {
    const name = period(e.range.from)
    if (eras.at(-1)?.name === name) eras.at(-1)!.end = i + 1
    else eras.push({ name, first: i, end: i + 1 })
  })

  const chosen = events.find((e) => e.event.id === focus?.id)
  const band = ready && chosen && bandOf(extent(chosen))
  const lastInvolved = columns.findLastIndex((e) => chosen?.event.involved?.includes(e.id))
  const style = { '--dates': `${left}px`, '--spine': `${spine}px`, '--lives': `${columns.length * LIFE}px` } as CSSProperties

  return (
    <div className="chronicle" style={style}>
      <header className="follow">
        <EntryPicker
          label={t('Follow someone or something')}
          placeholder={t('Follow someone or something')}
          classes={ENTITY_CLASSES}
          createIn={[]}
          exclude={followed}
          onPick={(e) => setFollowed([...followed, e.id])}
        />
        {columns.map((e) => {
          const kept = followed.includes(e.id)
          return (
            <span key={e.id} data-class={classOf(world, e)} data-selected={focus?.id === e.id || undefined}>
              <button className="name" data-entry-id={e.id} title={mainName(e, lang)} onClick={() => open(e)}>{mainName(e, lang)}</button>
              <button
                className="text"
                aria-label={kept ? t('Stop following {name}', { name: mainName(e, lang) }) : t('Keep following {name}', { name: mainName(e, lang) })}
                onClick={() => setFollowed(kept ? followed.filter((id) => id !== e.id) : [...followed, e.id])}
              >
                {kept ? <Icon name="close" size={11} /> : t('Follow')}
              </button>
            </span>
          )
        })}
      </header>
      <div className="chronicle-page" ref={page}>
        {eras.map((era) => (
          // Each heading stays in view until the next one takes its place.
          <section key={events[era.first].event.id}>
            <h2>{era.name}</h2>
            {events.slice(era.first, era.end).map((time, n) => {
              const before = events[era.first + n - 1]
              const since = before ? time.range.from - before.range.from : 0
              return (
                <Fragment key={time.event.id}>
                  {before && (
                    <p className="since" style={{ height: 10 + 40 * (Math.log1p(since) / Math.log1p(whole)) }}>
                      {since > Math.max(3, whole * 0.08) && t('{n} years later', { n: Math.round(since) })}
                    </p>
                  )}
                  <Moment
                    time={time}
                    calendars={shownCalendars.map((c) => c.id)}
                    selected={focus?.id === time.event.id}
                    aside={!related(time.event)}
                    scenes={told.get(time.event.id) ?? []}
                    open={open}
                    onDate={() => setAsOf(time.range.from)}
                  />
                </Fragment>
              )
            })}
          </section>
        ))}
        {ready && (
          <div className="overlay">
            {band && <i className="band" style={{ top: band.start, height: band.size, left: left + trackOf[events.indexOf(chosen)] * TRACK + 7, right: (columns.length - 1 - lastInvolved) * LIFE }} />}
            {events.map((e, i) => (
              <div key={e.event.id} className={`spine${related(e.event) ? '' : ' dim'}`} style={{ left: left + trackOf[i] * TRACK }}>
                <EventMark extent={extent(e)} vertical inert id={e.event.id} label={mainName(e.event, lang)} selected={focus?.id === e.event.id} onOpen={() => open(e.event)} />
              </div>
            ))}
            {columns.map((e, i) => {
              const life = entrySpan(e, world)
              const own = events.filter((v) => v.event.involved?.includes(e.id))
              const top = life.from === null ? (own.length ? extent(own[0]).start : 0) : y(life.from)
              const bottom = life.to === null ? y(Infinity) + 40 : y(life.to)
              return (
                <div key={e.id} className="column" data-class={classOf(world, e)} data-selected={focus?.id === e.id || undefined} style={{ right: (columns.length - 1 - i) * LIFE }}>
                  {band && chosen.event.involved?.includes(e.id) && <i className="band here" style={{ top: band.start, height: band.size }} />}
                  <LifeLine vertical from={top} to={bottom} openStart={life.from === null} openEnd={life.to === null} />
                  {own.toSorted((a, b) => b.range.to - b.range.from - (a.range.to - a.range.from)).map((v) => (
                    <EventMark key={v.event.id} vertical extent={extent(v)} id={v.event.id} label={mainName(v.event, lang)} selected={focus?.id === v.event.id} onOpen={() => open(v.event)} />
                  ))}
                </div>
              )
            })}
            {asOf !== null && (
              <div className="as-of-line" style={{ top: y(asOf) }}>
                <span>{formatAxis(asOf, calendars, calendarId)}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

const inSight = (page: HTMLElement, id: string): boolean => {
  const card = page.querySelector(`.moment[data-event="${CSS.escape(id)}"]`)?.getBoundingClientRect()
  const frame = page.parentElement!.getBoundingClientRect()
  return !!card && card.bottom > frame.top + 50 && card.top < frame.bottom
}

/** One event, with its date in each calendar. */
function Moment({ time: { event, range, lasting }, calendars: ids, selected, aside, scenes, open, onDate }: {
  time: EventTime
  calendars: string[]
  selected: boolean
  aside: boolean
  scenes: { id: string; number: string; title: string }[]
  open(entry: Entry): void
  onDate(): void
}) {
  const { store, world, go, lang } = useCanon()
  const { calendars } = world
  const url = useImageUrl(event.imageId)
  const summary = shown(event, lang, 'summary')
  const involved = (event.involved ?? []).flatMap((id) => store.get(id) ?? [])
  const inCalendar = (date: WorldDate, id: string) => {
    // A calendar that had not begun yet says nothing useful, unless the date was written in it.
    if (date.calendarId !== id && toAxis(date, calendars).from < epochs(calendars).get(id)! - 1e-9) return ''
    return formatDate(convertDate(date, id, calendars), calendars)
  }
  return (
    <article className={`moment${aside ? ' aside' : ''}`} data-event={event.id} data-selected={selected || undefined}>
      <button className="dates" title={t('Look at the world in {name}', { name: formatAxis(range.from, calendars) })} onClick={onDate}>
        {ids.map((id) => (
          <span key={id} data-own={event.start!.calendarId === id || undefined}>
            {inCalendar(event.start!, id)}
            {lasting && inCalendar(event.start!, id) && <small>{t('to {date}', { date: inCalendar(event.end!, id) })}</small>}
          </span>
        ))}
      </button>
      {/* The name is the button for the keyboard, and the rest of the card only makes it easier to hit. */}
      <div className="card" onClick={(e) => !(e.target as Element).closest('button') && open(event)}>
        {url && <img src={url} alt="" />}
        <div>
          <button className="name" data-entry-id={event.id} aria-pressed={selected} onClick={() => open(event)}>{mainName(event, lang)}</button>
          <small className="quiet">{typeName(world, event)}</small>
          {scenes.map((s) => (
            <button key={s.id} className="scene-badge" title={t('Scene {n}: {name}', { n: s.number, name: s.title })} onClick={() => go({ view: 'story', sceneId: s.id })}>{s.number}</button>
          ))}
          {summary && <p>{summary}</p>}
          {involved.length > 0 && (
            <div className="chips">
              {involved.map((e) => (
                <EntryChip key={e.id} entry={e} />
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}
