import { t } from '../i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { calendarAt, dateAt, formatAxis } from '../data/dates'
import { allScenes, datedEvents, entrySpan, type EventTime } from '../data/derive'
import { ENTITY_CLASSES } from '../data/taxonomy'
import { classOf, isNote, mainName, titleOf, type Entry } from '../data/types'
import { Avatar } from './Avatar'
import { Calendars } from './Calendars'
import { CompareTimeline, precisionOf, zoomed, type Span } from './CompareTimeline'
import { ReadTimeline } from './ReadTimeline'
import { TypeFilter, useHiddenTypes } from './TypeFilter'
import { useCanon, usePreference } from './context'
import { Peek } from './Peek'
import { WritingLanguage } from './Writing'

/** What both ways of looking at time need to know. */
export interface TimelineProps {
  events: EventTime[]
  /** The selected entry, which may be an event or someone who takes part in them. */
  focus?: Entry
  related(event: Entry): boolean
  /** The scenes that show each event, so the story is visible against history. */
  told: Map<string, { id: string; number: string; title: string }[]>
  calendarId: string
  open(entry: Entry): void
}

export function TimelineView() {
  const { store, world, place, go, asOf, setAsOf, lang } = useCanon()
  const [reading, setReading] = usePreference('timeline-reading', true)
  const [settings, setSettings] = useState(false)
  const [calendarId, setCalendarId] = usePreference('years-in', '')
  const [hidden, setHidden] = useHiddenTypes('timeline')
  const [onlyInvolved, setOnlyInvolved] = useState(false)

  const events = useMemo(() => datedEvents(world).filter(({ event }) => !hidden.includes(event.typeId)), [world, hidden])
  const undated = world.entries.filter((e) => classOf(world, e) === 'event' && !e.start && !hidden.includes(e.typeId))
  const lives = useMemo(() => {
    const order = new Map(ENTITY_CLASSES.flatMap((c) => world.types.filter((t) => t.classId === c)).map((t, i) => [t.id, i]))
    return world.entries
      .filter((e) => order.has(e.typeId) && !hidden.includes(e.typeId) && (e.start || e.end || events.some((x) => x.event.involved?.includes(e.id))))
      .sort((a, b) => order.get(a.typeId)! - order.get(b.typeId)! || mainName(a, lang).localeCompare(mainName(b, lang), lang))
  }, [world, events, hidden, lang])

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

  const selected = store.get(place.entryId)
  const focus = selected && isNote(selected) ? undefined : selected
  const focusTime = events.find((e) => e.event.id === focus?.id)
  const told = useMemo(() => {
    const map: TimelineProps['told'] = new Map()
    for (const { scene, number } of allScenes(world)) {
      for (const id of scene.eventIds) map.set(id, [...(map.get(id) ?? []), { id: scene.id, number, title: titleOf(scene, lang) }])
    }
    return map
  }, [world, lang])
  const shared: TimelineProps = {
    events,
    focus,
    related: (event) => !focus || event.id === focus.id || !!event.involved?.includes(focus.id) || !!focus.involved?.includes(event.id),
    told,
    calendarId,
    open: (e) => go({ entryId: e.id }),
  }

  const addEvent = () => {
    const at = asOf ?? (reading ? (focusTime ?? events.at(-1))?.range.from : (span.from + span.to) / 2) ?? 1
    const event = store.createBlank(store.firstType('event'), {
      start: dateAt(at, calendarAt(at, world.calendars, calendarId).id, world.calendars, reading ? 'year' : precisionOf(span)),
      involved: focus && classOf(world, focus) !== 'event' ? [focus.id] : [],
    })
    go({ entryId: event.id })
  }

  return (
    <div className="with-peek">
      <main className="timeline">
        <header className="toolbar">
          <h1>{t('Timeline')}</h1>
          <div className="switch" role="group" aria-label={t('Way of looking')}>
            <button aria-pressed={reading} onClick={() => setReading(true)}>{t('Read')}</button>
            <button aria-pressed={!reading} onClick={() => setReading(false)}>{t('Compare')}</button>
          </div>
          <button onClick={addEvent}>{t('New event')}</button>
          <TypeFilter classes={[...ENTITY_CLASSES, 'event']} hidden={hidden} onChange={setHidden} />
          <span className="spacer" />
          {!reading && (
            <>
              <button aria-label={t('Zoom out')} onClick={() => setSpan(zoomed(span, 1.5))}>−</button>
              <button aria-label={t('Zoom in')} onClick={() => setSpan(zoomed(span, 1 / 1.5))}>+</button>
              {focusTime && (
                <button
                  title={t('Zoom in on the selected event')}
                  onClick={() => {
                    const { from, to } = focusTime.range
                    const room = Math.max((to - from) * 0.8, 10 / 365)
                    setSpan({ from: from - room, to: to + room })
                  }}
                >
                  {t('Selected')}
                </button>
              )}
              <button onClick={() => setSpan(recent)}>{t('Recent')}</button>
              <button onClick={() => setSpan(all)}>{t('All')}</button>
            </>
          )}
          <button aria-expanded={settings} onClick={() => setSettings(!settings)}>{t('Calendars')}</button>
          <WritingLanguage />
        </header>
        {settings && <Calendars shownIn={calendarId} onShowIn={setCalendarId} />}
        {reading ? (
          events.length ? <ReadTimeline {...shared} /> : <p className="quiet no-events">{t('No events with a date yet. Choose New event to add the first one.')}</p>
        ) : (
          <CompareTimeline {...shared} lives={focusTime && onlyInvolved ? lives.filter((e) => focus!.involved?.includes(e.id)) : lives} last={all.to} span={span} setSpan={setSpan} />
        )}
        <footer className="timeline-foot">
          {asOf !== null ? (
            <p>
              {t('Looking at {date}.', { date: formatAxis(asOf, world.calendars, calendarId) })}{' '}
              <button className="text" onClick={() => go({ view: 'relations' })}>{t('See relations then')}</button>{' '}
              <button className="text" onClick={() => setAsOf(null)}>{t('Clear')}</button>
            </p>
          ) : (
            <p className="quiet">
              {reading ? t('Click a date to look at the world at that time.') : t('Click a point in time to look at the world then. Drag to move, and hold Ctrl while scrolling to zoom, down to single days.')} {t('A hollow dot means the date is only roughly known.')}
            </p>
          )}
          {!reading && focusTime && (
            <label className="check">
              <input type="checkbox" checked={onlyInvolved} onChange={(e) => setOnlyInvolved(e.target.checked)} />
              {t('Only those involved')}
            </label>
          )}
          {undated.length > 0 && (
            <div className="chips">
              <span className="quiet">{t('Events without a date')}</span>
              {undated.map((e) => (
                <button key={e.id} className="undated" data-entry-id={e.id} onClick={() => shared.open(e)}>
                  <Avatar entry={e} />
                  {mainName(e, lang)}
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
