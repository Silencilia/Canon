import type { JSONContent } from '@tiptap/core'
import { t } from '../i18n'
import { FRAME, GROUNDS, PLACE_ICONS, regionsAbove, type MapPlace, type MapRegion, type PlaceIcon, type WorldMap } from './atlas'
import { addRoad, NO_ROADS, type RoadLink, type RoadNet, type RoadNode, type RoadPoint } from './roads'
import { artOf, withArt } from './art'
import { SEXES, withForms, withWord, WORD_FIELDS } from './forms'
import type { Calendar, Precision, WorldDate } from './dates'
import { blankWorld } from './sample'
import { CLASS_IDS, defaultTypes, NOTE, type ClassId } from './taxonomy'
import type { Point, Shape } from './shapes'
import { LANGS, type Texts } from './text'
import type { Alias, ArtVersion, Entry, Folder, Form, Moment, SceneStatus, StagedGroup, World } from './types'

/**
 * Makes sure that a file someone chose is a whole world before it is saved. It may have
 * been edited by hand or written by another program. What is missing gets its usual
 * value, a reference that leads nowhere is dropped and counted, and a part that can't
 * be read stops the import, so that nothing is lost without a word.
 */
export function checked(file: World): { world: World; dropped: number } {
  const data = file as unknown as Loose
  const blank = blankWorld('')
  let dropped = 0
  const keep = <T>(value: T | undefined, given: unknown): T | undefined => {
    if (value === undefined && given !== undefined && given !== null) dropped++
    return value
  }

  /** Reads one list. `read` gives undefined for an item that has lost what it belongs to. */
  function list<T>(key: keyof World, read: (item: Loose, id: string, where: string) => T | undefined): T[] {
    const items = data[key] ?? blank[key]
    if (!Array.isArray(items)) throw damaged(key)
    const seen = new Set<string>()
    return items.flatMap((item: unknown, i) => {
      const where = `${key}[${i}]`
      if (!isObject(item) || typeof item.id !== 'string' || !item.id || seen.has(item.id)) throw damaged(where)
      seen.add(item.id)
      const found = read(item, item.id, where)
      return found === undefined ? [] : [found]
    })
  }
  const text = (value: unknown, where: string): string => {
    if (value === undefined || value === null) return ''
    if (typeof value !== 'string') throw damaged(where)
    return value
  }
  const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((x) => typeof x === 'string') : [])
  const oneOf = <T extends { id: string }>(items: T[]) => {
    const ids = new Set(items.map((x) => x.id))
    return (id: unknown): string | undefined => keep(typeof id === 'string' && ids.has(id) ? id : undefined, id)
  }
  const manyOf = (known: (id: unknown) => string | undefined, value: unknown) => (Array.isArray(value) ? value.flatMap((id) => known(id) ?? []) : [])
  const classes = (value: unknown): ClassId[] => CLASS_IDS.filter((c) => Array.isArray(value) && value.includes(c))

  const calendars = list('calendars', (c, id, where): Calendar => {
    const months = Number.isInteger(c.months) && (c.months as number) > 0 ? (c.months as number) : 12
    const days = c.monthDays
    const anchor = c.anchor
    return {
      id,
      name: text(c.name, where),
      abbr: text(c.abbr, where),
      aliases: strings(c.aliases),
      yearLength: isNumber(c.yearLength) && c.yearLength > 0 ? c.yearLength : 1,
      months,
      ...(Array.isArray(days) && days.length === months && days.every((d) => Number.isInteger(d) && d > 0) && { monthDays: days }),
      ...(Array.isArray(c.monthNames) && c.monthNames.every((n) => typeof n === 'string') && { monthNames: c.monthNames as string[] }),
      ...(isObject(anchor) && typeof anchor.calendarId === 'string' && isYear(anchor.year) && isYear(anchor.own) && { anchor: { calendarId: anchor.calendarId, year: anchor.year, own: anchor.own } }),
      ...(typeof c.note === 'string' && c.note && { note: c.note }),
    }
  })
  if (!calendars.length) calendars.push(...blank.calendars)
  const calendar = oneOf(calendars)
  for (const c of calendars) if (c.anchor && !calendar(c.anchor.calendarId)) delete c.anchor

  const date = (value: unknown): WorldDate | undefined => {
    if (!isObject(value) || !isYear(value.year) || !PRECISIONS.includes(value.precision as Precision)) return keep(undefined, value)
    const calendarId = calendar(value.calendarId)
    const precision = value.precision as Precision
    const count = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 ? (n as number) : 1)
    return calendarId === undefined
      ? undefined
      : {
          calendarId,
          year: value.year,
          precision,
          ...((precision === 'month' || precision === 'day') && { month: count(value.month) }),
          ...(precision === 'day' && { day: count(value.day) }),
          ...(value.approximate === true && { approximate: true }),
        }
  }
  const moment = (value: unknown): Moment | undefined => {
    if (!isObject(value)) return keep(undefined, value)
    if ('date' in value) {
      const found = date(value.date)
      return found && { date: found }
    }
    const eventId = entry(value.eventId)
    return eventId === undefined ? undefined : { eventId }
  }
  const body = (value: unknown, where: string): JSONContent | null => {
    if (value === undefined || value === null) return null
    if (!isObject(value) || value.type !== 'doc' || !isText(value)) throw damaged(where)
    return value as JSONContent
  }
  const texts = (value: unknown, where: string): Texts => {
    if (value === undefined) return {}
    if (!isObject(value)) throw damaged(where)
    return Object.fromEntries(
      LANGS.flatMap((lang) => {
        const own = value[lang]
        if (own === undefined || own === null) return []
        if (!isObject(own)) throw damaged(where)
        return [[lang, { title: text(own.title, where), summary: text(own.summary, where), body: body(own.body, where) }]]
      }),
    )
  }

  const types = list('types', (x, id, where) => {
    if (!CLASS_IDS.includes(x.classId as ClassId)) throw damaged(where)
    return { id, classId: x.classId as ClassId, name: text(x.name, where) }
  })
  // The app counts on every class having a type.
  for (const c of CLASS_IDS) {
    if (types.some((x) => x.classId === c)) continue
    const usual = defaultTypes().find((x) => x.classId === c)!
    types.push(types.some((x) => x.id === usual.id) ? { ...usual, id: crypto.randomUUID() } : usual)
  }
  const type = oneOf(types)

  const folders = list('folders', (f, id, where): Folder | undefined => {
    const typeId = type(f.typeId)
    return typeId === undefined ? undefined : { id, typeId, name: text(f.name, where), ...(typeof f.parentId === 'string' && { parentId: f.parentId }) }
  })
  const folderById = new Map(folders.map((f) => [f.id, f]))
  for (const f of folders) {
    // Folders inside each other in a circle would have no way in.
    const above = new Set([f.id])
    let up = f.parentId
    while (up !== undefined && !above.has(up) && folderById.has(up)) {
      above.add(up)
      up = folderById.get(up)!.parentId
    }
    if (up === undefined && (!f.parentId || folderById.get(f.parentId)!.typeId === f.typeId)) continue
    delete f.parentId
    dropped++
  }

  const art = (e: Loose): Pick<Entry, 'imageId' | 'art'> => {
    const imageId = typeof e.imageId === 'string' && e.imageId ? e.imageId : undefined
    const seen = new Set<string>()
    const versions = (Array.isArray(e.art) ? e.art : []).flatMap((v: unknown): ArtVersion[] => {
      if (!isObject(v) || typeof v.imageId !== 'string' || !v.imageId || seen.has(v.imageId)) return []
      seen.add(v.imageId)
      return [{ imageId: v.imageId, name: typeof v.name === 'string' ? v.name : '' }]
    })
    return withArt(artOf({ imageId, art: versions }), imageId)
  }
  const forms = (value: unknown): Pick<Entry, 'forms'> => {
    const seen = new Set<string>()
    const found = (Array.isArray(value) ? value : []).flatMap((f: unknown): Form[] => {
      if (!isObject(f)) return []
      // A form without an id of its own is still worth keeping, because nothing refers to it.
      const id = typeof f.id === 'string' && f.id && !seen.has(f.id) ? f.id : crypto.randomUUID()
      seen.add(id)
      const sex = SEXES.find((s) => s === f.sex)
      const age = typeof f.age === 'number' ? String(f.age) : f.age
      const form: Form = {
        id,
        ...(sex && { sex }),
        ...(typeof age === 'string' && age && { age }),
        ...(isNumber(f.height) && f.height >= 0 && { height: f.height }),
        ...(isNumber(f.weight) && f.weight >= 0 && { weight: f.weight }),
        texts: {},
      }
      const written = isObject(f.texts) ? f.texts : {}
      return [
        LANGS.reduce((all, lang) => {
          const words = isObject(written[lang]) ? written[lang] : {}
          return (['title', ...WORD_FIELDS] as const).reduce((next, field) => withWord(next, lang, field, typeof words[field] === 'string' ? words[field] : ''), all)
        }, form),
      ]
    })
    return found.length ? withForms(found) : {}
  }
  const stagedGroups = (value: unknown): StagedGroup[] => {
    const seen = new Set<string>()
    return (Array.isArray(value) ? value : []).flatMap((g: unknown): StagedGroup[] => {
      if (!isObject(g) || typeof g.id !== 'string' || !g.id || seen.has(g.id)) return []
      seen.add(g.id)
      const count = g.count === 'plural' || (Number.isInteger(g.count) && (g.count as number) > 0) ? (g.count as StagedGroup['count']) : undefined
      return [{ id: g.id, ...(typeof g.formId === 'string' && { formId: g.formId }), ...(count && { count }) }]
    })
  }
  const entries = list('entries', (e, id, where): Entry => {
    const typeId = e.typeId === NOTE ? NOTE : (type(e.typeId) ?? types.find((x) => x.classId === 'idea')!.id)
    const event = types.find((x) => x.id === typeId)?.classId === 'event'
    const folderId = keep(typeof e.folderId === 'string' && folderById.get(e.folderId)?.typeId === typeId ? e.folderId : undefined, e.folderId)
    const [start, end] = [date(e.start), date(e.end)]
    return {
      id,
      typeId,
      texts: texts(e.texts, where),
      aliases: (Array.isArray(e.aliases) ? e.aliases : []).flatMap((a: unknown): Alias[] => (isObject(a) && typeof a.text === 'string' ? [{ text: a.text, kind: a.kind === 'former' || a.kind === 'assumed' ? a.kind : 'alias' }] : [])),
      ...art(e),
      ...(typeof e.avatarId === 'string' && e.avatarId && { avatarId: e.avatarId }),
      ...forms(e.forms),
      ...(folderId && { folderId }),
      ...(isNumber(e.order) && { order: e.order }),
      ...(e.unique === true && { unique: true }),
      ...(e.generic === true && { generic: true }),
      ...(isObject(e.staged) && { staged: Object.fromEntries(Object.entries(e.staged).map(([id, groups]) => [id, stagedGroups(groups)])) }),
      ...(start && { start }),
      ...(end && { end }),
      ...((event || Array.isArray(e.involved)) && { involved: strings(e.involved) }),
    }
  })
  const entry = oneOf(entries)
  for (const e of entries) if (e.involved) e.involved = manyOf(entry, e.involved)
  for (const e of entries) {
    if (!e.staged) continue
    const staged = Object.entries(e.staged).filter(([id, groups]) => entry(id) !== undefined && groups.length)
    if (staged.length) e.staged = Object.fromEntries(staged)
    else delete e.staged
  }

  const relationFamilies = list('relationFamilies', (f, id, where) => ({ id, name: text(f.name, where), colour: Number.isInteger(f.colour) && (f.colour as number) >= 1 && (f.colour as number) <= 8 ? (f.colour as number) : 8 }))
  if (!relationFamilies.length) relationFamilies.push(...blank.relationFamilies)
  const family = oneOf(relationFamilies)
  const relationTypes = list('relationTypes', (r, id, where) => ({
    id,
    familyId: family(r.familyId) ?? relationFamilies[0].id,
    forward: text(r.forward, where),
    inverse: text(r.inverse, where),
    from: classes(r.from),
    to: classes(r.to),
    ...(r.inside === true && { inside: true }),
  }))
  const relationType = oneOf(relationTypes)
  const relations = list('relations', (r, id) => {
    const [from, to, typeId] = [r.from, r.to].map(entry).concat(relationType(r.typeId))
    if (from === undefined || to === undefined || typeId === undefined) return undefined
    const [start, end] = [moment(r.start), moment(r.end)]
    return { id, from, typeId, to, ...(start && { start }), ...(end && { end }), ...(r.secret === true && { secret: true }) }
  })

  const storylines = list('storylines', (s, id, where) => ({ id, texts: texts(s.texts, where) }))
  const storyline = oneOf(storylines)
  // Without its storyline a chapter would be out of reach, and writing must not vanish.
  const chapters = list('chapters', (c, id, where) => {
    const storylineId = storyline(c.storylineId)
    if (storylineId === undefined) throw damaged(where)
    return { id, storylineId, texts: texts(c.texts, where) }
  })
  const chapter = oneOf(chapters)
  const scenes = list('scenes', (s, id, where) => {
    const chapterId = chapter(s.chapterId)
    if (chapterId === undefined) throw damaged(where)
    const [povId, placeId] = [entry(s.povId), entry(s.placeId)]
    const when = date(s.date)
    return {
      id,
      chapterId,
      texts: texts(s.texts, where),
      status: STATUSES.includes(s.status as SceneStatus) ? (s.status as SceneStatus) : ('Idea' as const),
      eventIds: manyOf(entry, s.eventIds),
      ...(povId && { povId }),
      ...(placeId && { placeId }),
      ...(when && { date: when }),
    }
  })

  const maps = list('maps', (m, id, where): WorldMap => {
    /** The items of one list on the map. They have ids of their own, which only this map uses. */
    const items = <T>(value: unknown, read: (item: Loose, id: string) => T | undefined): T[] => {
      const seen = new Set<string>()
      return (Array.isArray(value) ? value : []).flatMap((x: unknown) => {
        if (!isObject(x) || typeof x.id !== 'string' || !x.id || seen.has(x.id)) throw damaged(where)
        seen.add(x.id)
        return read(x, x.id) ?? []
      })
    }
    const point = (p: unknown): Point => {
      if (!isObject(p) || !isNumber(p.x) || !isNumber(p.y)) throw damaged(where)
      return { x: p.x, y: p.y }
    }
    const shape = (value: unknown): Shape => {
      if (!Array.isArray(value) || !value.every((ring) => Array.isArray(ring) && ring.length >= 6 && ring.length % 2 === 0 && ring.every(isNumber))) throw damaged(where)
      return value as Shape
    }
    const places = items(m.places, (p, id): MapPlace => {
      const entryId = entry(p.entryId)
      return { id, ...(entryId && { entryId }), icon: PLACE_ICONS.includes(p.icon as PlaceIcon) ? (p.icon as PlaceIcon) : 'area', ...point(p) }
    })
    const place = oneOf(places)
    const regions = items(m.regions, (r, id): MapRegion => {
      const [entryId, capitalId] = [entry(r.entryId), place(r.capitalId)]
      return {
        id,
        ...(entryId && { entryId }),
        ...(typeof r.parentId === 'string' && { parentId: r.parentId }),
        ...(Number.isInteger(r.colour) && (r.colour as number) >= 1 && (r.colour as number) <= 8 && { colour: r.colour as number }),
        ...(capitalId && { capitalId }),
        shape: shape(r.shape),
      }
    })
    const region = oneOf(regions)
    for (const r of regions) if (r.parentId && !region(r.parentId)) delete r.parentId
    const found = { regions } as WorldMap
    for (const r of regions) {
      // Regions inside each other in a circle would have no first class.
      const above = regionsAbove(found, r.id)
      if (!r.parentId || !(above.length ? above : [r]).at(-1)!.parentId) continue
      delete r.parentId
      dropped++
    }
    const tied = (p: unknown): RoadPoint => {
      const at = point(p)
      const placeId = place((p as Loose).placeId)
      return placeId ? { ...at, placeId } : at
    }
    const network = (value: unknown): RoadNet => {
      // The first maps had a list of separate roads.
      if (Array.isArray(value)) return value.reduce((net: RoadNet, r) => addRoad(net, isObject(r) && Array.isArray(r.points) ? r.points.map(tied) : [], 8), NO_ROADS)
      if (!isObject(value)) return NO_ROADS
      const nodes = items(value.nodes, (n, id): RoadNode => ({ id, ...tied(n) }))
      const node = oneOf(nodes)
      const seen = new Set<string>()
      const links = (Array.isArray(value.links) ? value.links : []).flatMap((l: unknown): RoadLink[] => {
        if (!Array.isArray(l)) return []
        const [from, to] = [node(l[0]), node(l[1])]
        if (!from || !to || from === to || seen.has(`${from} ${to}`)) return []
        seen.add(`${from} ${to}`).add(`${to} ${from}`)
        return [[from, to]]
      })
      return { nodes, links }
    }
    const roads = network(m.roads)
    const { frame, scale } = m
    const long = (n: unknown): n is number => isNumber(n) && n > 0
    return {
      id,
      name: text(m.name, where),
      frame: isObject(frame) && isNumber(frame.left) && isNumber(frame.top) && long(frame.width) && long(frame.height) ? { left: frame.left, top: frame.top, width: frame.width, height: frame.height } : FRAME,
      ...(isObject(scale) && long(scale.length) && long(scale.distance) && { scale: { ...point(scale), length: scale.length, distance: scale.distance, unit: text(scale.unit, where) } }),
      regions,
      places,
      roads,
      ground: Object.fromEntries(GROUNDS.flatMap((g) => (isObject(m.ground) && m.ground[g] !== undefined ? [[g, shape(m.ground[g])]] : []))),
    }
  })

  const ids = new Set(entries.map((e) => e.id))
  const positions = Object.fromEntries(
    Object.entries(isObject(data.positions) ? data.positions : {}).flatMap(([id, p]) => (ids.has(id) && isObject(p) && isNumber(p.x) && isNumber(p.y) ? [[id, { x: p.x, y: p.y }]] : [])),
  )
  return {
    world: { version: 4, id: text(data.id, 'id'), name: text(data.name, 'name'), calendars, types, relationFamilies, relationTypes, entries, folders, relations, storylines, chapters, scenes, positions, maps },
    dropped,
  }
}

type Loose = Record<string, unknown>
const PRECISIONS: Precision[] = ['day', 'month', 'year', 'decade', 'century']
const STATUSES: SceneStatus[] = ['Idea', 'Draft', 'Done']

const damaged = (where: string) => new Error(t('Part of that file can’t be read: {where}.', { where }))
const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x)
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const isYear = (x: unknown): x is number => Number.isInteger(x) && x !== 0

/** The kinds of blocks and formatting the editor has. It would show a text with any other as empty. */
const NODES = new Set(['doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'codeBlock', 'horizontalRule', 'hardBreak', 'entryLink'])
const MARKS = new Set(['bold', 'italic', 'strike', 'underline', 'code'])
function isText(node: unknown): boolean {
  if (!isObject(node) || !NODES.has(node.type as string)) return false
  if (node.type === 'text' && (typeof node.text !== 'string' || !node.text)) return false
  if (node.marks !== undefined && !(Array.isArray(node.marks) && node.marks.every((m) => isObject(m) && MARKS.has(m.type as string)))) return false
  return node.content === undefined || (Array.isArray(node.content) && node.content.every(isText))
}
