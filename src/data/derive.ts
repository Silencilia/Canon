import { formatDate, toAxis, type AxisRange, type WorldDate } from './dates'
import { t } from '../i18n'
import { linkedIds } from './links'
import type { Lang } from './text'
import { classOf, mainName, type Chapter, type Entry, type Moment, type Relation, type Scene, type World } from './types'

/**
 * Everything the four systems tell each other. Nothing here is stored: it is all
 * worked out from the world, so the systems cannot drift apart.
 */

export const findEntry = (world: World, id: string | undefined): Entry | undefined =>
  id === undefined ? undefined : world.entries.find((e) => e.id === id)

/** An entry's whole time on the axis. Open ends are null. */
export function entrySpan(entry: Entry, world: World): { from: number | null; to: number | null } {
  const start = entry.start && toAxis(entry.start, world.calendars)
  const end = entry.end && toAxis(entry.end, world.calendars)
  return { from: start?.from ?? null, to: end?.to ?? null }
}

/** When an event happens. Without an end date it lasts as long as its start date is vague. */
export function eventRange(event: Entry, world: World): AxisRange | null {
  if (!event.start) return null
  const start = toAxis(event.start, world.calendars)
  return event.end ? { from: start.from, to: Math.max(start.to, toAxis(event.end, world.calendars).to) } : start
}

/** How closely a date is known. */
export interface Known {
  /** The length of time it covers. */
  within: number
  approximate: boolean
  /** Known to the day, which is as close as dates go. */
  exact: boolean
}

/** How an event is drawn: a moment is one dot, and something lasting is two with a line between. */
export interface EventTime {
  event: Entry
  /** From its start to its end. For a moment, the whole time in which it may have happened. */
  range: AxisRange
  lasting: boolean
  start: Known
  end: Known
}

export function eventTime(event: Entry, world: World): EventTime | null {
  const range = eventRange(event, world)
  if (!range) return null
  const known = (date: WorldDate): Known => {
    const { from, to } = toAxis(date, world.calendars)
    return { within: to - from, approximate: !!date.approximate || date.precision === 'decade' || date.precision === 'century', exact: date.precision === 'day' && !date.approximate }
  }
  const lasting = !!event.end && range.to > toAxis(event.start!, world.calendars).to
  return { event, range, lasting, start: known(event.start!), end: known((lasting && event.end) || event.start!) }
}

export function datedEvents(world: World): EventTime[] {
  return world.entries
    .filter((e) => classOf(world, e) === 'event')
    .flatMap((event) => eventTime(event, world) ?? [])
    .sort((a, b) => a.range.from - b.range.from || a.range.to - b.range.to)
}

/** Events by when they begin. Those without a date come last. */
export function byDate(world: World, events: Entry[]): Entry[] {
  const at = new Map(events.map((e) => [e, eventRange(e, world)?.from ?? Number.MAX_VALUE]))
  return [...events].sort((a, b) => at.get(a)! - at.get(b)!)
}

export const eventsInvolving = (world: World, id: string): Entry[] => byDate(world, world.entries.filter((e) => classOf(world, e) === 'event' && e.involved?.includes(id)))

// Relations

function momentRange(moment: Moment | undefined, world: World): AxisRange | null {
  if (!moment) return null
  if ('date' in moment) return toAxis(moment.date, world.calendars)
  const event = findEntry(world, moment.eventId)
  return event ? eventRange(event, world) : null
}

/** Whether a relation holds at a time. A relation begun by an event holds from that event on. */
export function holdsAt(relation: Relation, axis: number | null, world: World): boolean {
  if (axis === null) return true
  const start = momentRange(relation.start, world)
  const end = momentRange(relation.end, world)
  return (!start || start.from <= axis) && (!end || end.from > axis)
}

export function existsAt(entry: Entry, axis: number | null, world: World): boolean {
  if (axis === null) return true
  const { from, to } = entrySpan(entry, world)
  return (from === null || from <= axis) && (to === null || to > axis)
}

export function momentText(moment: Moment, world: World, lang: Lang): string {
  if ('date' in moment) return formatDate(moment.date, world.calendars)
  const event = findEntry(world, moment.eventId)
  return event ? mainName(event, lang) : t('a deleted event')
}

export const relationsOf = (world: World, id: string) => world.relations.filter((r) => r.from === id || r.to === id)

// Story

export interface PlacedScene {
  scene: Scene
  chapter: Chapter
  /** Such as "2.3", for the third scene of the second chapter. */
  number: string
}

/** A storyline's scenes in the order they are told. */
export function scenesInOrder(world: World, storylineId: string): PlacedScene[] {
  return world.chapters
    .filter((c) => c.storylineId === storylineId)
    .flatMap((chapter, i) =>
      world.scenes.filter((s) => s.chapterId === chapter.id).map((scene, j) => ({ scene, chapter, number: `${i + 1}.${j + 1}` })),
    )
}

export const allScenes = (world: World) => world.storylines.flatMap((s) => scenesInOrder(world, s.id))

/** A scene's date: its earliest dated event, or else the date set on the scene. */
export function sceneRange(scene: Scene, world: World): AxisRange | null {
  const ranges = scene.eventIds.flatMap((id) => {
    const event = findEntry(world, id)
    const range = event && eventRange(event, world)
    return range ? [range] : []
  })
  if (ranges.length) return ranges.reduce((a, b) => (b.from < a.from ? b : a))
  return scene.date ? toAxis(scene.date, world.calendars) : null
}

export function sceneDate(scene: Scene, world: World): WorldDate | undefined {
  const range = sceneRange(scene, world)
  const event = scene.eventIds.map((id) => findEntry(world, id)).find((e) => e && eventRange(e, world)?.from === range?.from)
  return event?.start ?? scene.date
}

/** Characters in a scene: the point of view, plus every character its text links to. */
export function castOf(scene: Scene, world: World): Entry[] {
  const ids = linkedIds(scene.texts)
  if (scene.povId) ids.add(scene.povId)
  return world.entries.filter((e) => classOf(world, e) === 'character' && ids.has(e.id))
}

/** Scenes an entry appears in, in any role. */
export function scenesWith(world: World, id: string): PlacedScene[] {
  return allScenes(world).filter(
    ({ scene }) => scene.povId === id || scene.placeId === id || scene.eventIds.includes(id) || linkedIds(scene.texts).has(id),
  )
}

/** How the telling jumps in time from the previous dated scene. */
export function timeJump(scenes: PlacedScene[], position: number, world: World): { years: number; back: boolean } | null {
  const here = sceneRange(scenes[position].scene, world)
  if (!here) return null
  for (let i = position - 1; i >= 0; i--) {
    const before = sceneRange(scenes[i].scene, world)
    if (!before) continue
    // Vague dates that overlap are not a jump.
    if (here.from < before.to && before.from < here.to) return null
    const years = Math.round(Math.abs(here.from - before.from))
    return { years, back: here.from < before.from }
  }
  return null
}

/** Places where the scene contradicts the rest of the world. Vague dates get the benefit of the doubt. */
export function continuityIssues(scene: Scene, world: World, lang: Lang): string[] {
  const at = sceneRange(scene, world)
  if (!at) return []
  const present = [...castOf(scene, world)]
  const place = findEntry(world, scene.placeId)
  if (place) present.push(place)
  return present.flatMap((entry) => {
    const name = mainName(entry, lang)
    const { from, to } = entrySpan(entry, world)
    const person = classOf(world, entry) === 'character'
    if (from !== null && at.to <= from) {
      const date = formatDate(entry.start!, world.calendars)
      return [person ? t('{name} is not born until {date}.', { name, date }) : t('{name} does not exist until {date}.', { name, date })]
    }
    if (to !== null && at.from >= to) {
      const date = formatDate(entry.end!, world.calendars)
      return [person ? t('{name} died in {date}, before this scene.', { name, date }) : t('{name} ended in {date}, before this scene.', { name, date })]
    }
    return []
  })
}
