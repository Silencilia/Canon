import { NOTE } from './taxonomy'
import type { World } from './types'

/**
 * Turns a world into database rows and back. Only what changed since the last
 * save is turned into rows. The app never edits a thing in place, so something
 * that is still the same object has not changed.
 */

type Row = Record<string, unknown>
type Lists = Omit<World, 'version' | 'id' | 'name' | 'positions'>
type Item<K extends keyof Lists> = Lists[K][number]

interface Table<K extends keyof Lists> {
  name: string
  /** Whether the user can put these in an order of their own. */
  sorted: boolean
  toRow(item: Item<K>): Row
  toItem(row: any): Item<K>
}

/** Leaves out what the database has as null or false, because the app leaves those out too. */
const some = <T extends object>(values: T) => Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined && v !== false)) as { [P in keyof T]?: NonNullable<T[P]> }

const TABLES: { [K in keyof Lists]: Table<K> } = {
  calendars: {
    name: 'calendars',
    sorted: true,
    toRow: ({ yearLength, monthDays = null, monthNames = null, anchor = null, note = null, ...c }) => ({ ...c, anchor, note, year_length: yearLength, month_days: monthDays, month_names: monthNames }),
    toItem: (r) => ({ id: r.id, name: r.name, abbr: r.abbr, aliases: r.aliases, yearLength: r.year_length, months: r.months, ...some({ monthDays: r.month_days, monthNames: r.month_names, anchor: r.anchor, note: r.note }) }),
  },
  types: {
    name: 'entry_types',
    sorted: true,
    toRow: ({ id, classId, name }) => ({ id, class_id: classId, name }),
    toItem: (r) => ({ id: r.id, classId: r.class_id, name: r.name }),
  },
  folders: {
    name: 'folders',
    sorted: true,
    toRow: (f) => ({ id: f.id, type_id: f.typeId, parent_id: f.parentId ?? null, name: f.name }),
    toItem: (r) => ({ id: r.id, typeId: r.type_id, name: r.name, ...some({ parentId: r.parent_id }) }),
  },
  entries: {
    name: 'entries',
    sorted: false,
    toRow: (e) => ({
      id: e.id,
      type_id: e.typeId === NOTE ? null : e.typeId,
      folder_id: e.folderId ?? null,
      sort_order: e.order ?? null,
      names: e.names,
      summary: e.summary,
      body: e.body,
      image_id: e.imageId ?? null,
      is_unique: !!e.unique,
      starts: e.start ?? null,
      ends: e.end ?? null,
      involved: e.involved ?? null,
    }),
    toItem: (r) => ({
      id: r.id,
      typeId: r.type_id ?? NOTE,
      names: r.names,
      summary: r.summary,
      body: r.body,
      ...some({ folderId: r.folder_id, order: r.sort_order, imageId: r.image_id, unique: r.is_unique, start: r.starts, end: r.ends, involved: r.involved }),
    }),
  },
  relationFamilies: {
    name: 'relation_families',
    sorted: true,
    toRow: ({ id, name, colour }) => ({ id, name, colour }),
    toItem: (r) => ({ id: r.id, name: r.name, colour: r.colour }),
  },
  relationTypes: {
    name: 'relation_types',
    sorted: true,
    toRow: (t) => ({ id: t.id, family_id: t.familyId, forward: t.forward, inverse: t.inverse, from_classes: t.from, to_classes: t.to, inside: !!t.inside }),
    toItem: (r) => ({ id: r.id, familyId: r.family_id, forward: r.forward, inverse: r.inverse, from: r.from_classes, to: r.to_classes, ...some({ inside: r.inside }) }),
  },
  relations: {
    name: 'relations',
    sorted: false,
    toRow: (r) => ({ id: r.id, type_id: r.typeId, from_id: r.from, to_id: r.to, starts: r.start ?? null, ends: r.end ?? null, secret: !!r.secret }),
    toItem: (r) => ({ id: r.id, from: r.from_id, typeId: r.type_id, to: r.to_id, ...some({ start: r.starts, end: r.ends, secret: r.secret }) }),
  },
  storylines: {
    name: 'storylines',
    sorted: true,
    toRow: ({ id, title }) => ({ id, title }),
    toItem: (r) => ({ id: r.id, title: r.title }),
  },
  chapters: {
    name: 'chapters',
    sorted: true,
    toRow: (c) => ({ id: c.id, storyline_id: c.storylineId, title: c.title }),
    toItem: (r) => ({ id: r.id, storylineId: r.storyline_id, title: r.title }),
  },
  scenes: {
    name: 'scenes',
    sorted: true,
    toRow: (s) => ({ id: s.id, chapter_id: s.chapterId, title: s.title, status: s.status, body: s.body, pov_id: s.povId ?? null, place_id: s.placeId ?? null, event_ids: s.eventIds, date: s.date ?? null }),
    toItem: (r) => ({ id: r.id, chapterId: r.chapter_id, title: r.title, body: r.body, status: r.status, eventIds: r.event_ids, ...some({ povId: r.pov_id, placeId: r.place_id, date: r.date }) }),
  },
}
const KEYS = Object.keys(TABLES) as (keyof Lists)[]

export type Changes = Record<string, { upsert: Row[]; delete: string[] }>

function changesIn<K extends keyof Lists>(key: K, before: Item<K>[], after: Item<K>[]) {
  const { sorted, toRow } = TABLES[key]
  const old = new Map(before.map((item, i) => [item.id, { item, i }]))
  const upsert: Row[] = []
  after.forEach((item, i) => {
    const was = old.get(item.id)
    old.delete(item.id)
    if (was?.item !== item || (sorted && was.i !== i)) upsert.push({ ...toRow(item), ...(sorted && { sort: i }) })
  })
  return { upsert, delete: [...old.keys()] }
}

/** What to send so that the database matches `after`. `before` is null when it holds nothing yet. */
export function changesBetween(before: World | null, after: World): Changes {
  const changes: Changes = {}
  for (const key of KEYS) {
    if (before && before[key] === after[key]) continue
    const found = changesIn(key, before?.[key] ?? [], after[key])
    if (found.upsert.length || found.delete.length) changes[TABLES[key].name] = found
  }
  return changes
}

export function worldFromRows(data: any): World {
  const lists = Object.fromEntries(KEYS.map((key) => [key, data[TABLES[key].name].map(TABLES[key].toItem)])) as unknown as Lists
  return { version: 3, id: data.id, name: data.name, positions: data.positions, ...lists }
}
