import type { Calendar } from './dates'
import { blankWorld } from './sample'
import { CLASS_IDS, NOTE } from './taxonomy'
import { classOf, type Entry, type Folder, type Relation, type World } from './types'

/** Shapes from before entries had classes. The first version stored entries only. */
interface OldWorld {
  version?: 2
  entries: (Omit<Entry, 'typeId' | 'folderId'> & { type: string; groupId?: string })[]
  calendars?: (Pick<Calendar, 'id' | 'name' | 'abbr' | 'aliases'> & { epoch: number })[]
  groups?: { id: string; type: string; name: string; parentId?: string }[]
  relations?: (Omit<Relation, 'typeId'> & { kind: string })[]
}

const TYPE_IDS: Record<string, string> = {
  Note: NOTE,
  Character: 'human',
  Faction: 'faction',
  Nation: 'nation',
  Place: 'location',
  Religion: 'religion',
  'Item and material': 'item',
  'Technology and system': 'technology',
  Concept: 'concept',
  Event: 'other-event',
}
const newType = (old: string) => TYPE_IDS[old] ?? 'concept'

/** Reads any saved version. */
export function migrate(saved: unknown): World {
  const data = saved as Partial<World> | null
  if (!data || !Array.isArray(data.entries)) throw new Error('This is not a Canon world.')
  if (data.version === 3) return data as World

  const old = data as unknown as OldWorld
  const { storylines, chapters, scenes } = data
  const next: World = {
    ...blankWorld('My world'),
    ...(storylines && { storylines }),
    ...(chapters && { chapters }),
    ...(scenes && { scenes }),
    entries: old.entries.map(({ type, groupId, ...e }) => ({ ...e, typeId: newType(type), ...(groupId && { folderId: groupId }) })),
    folders: (old.groups ?? []).map(({ type, ...g }): Folder => ({ ...g, typeId: newType(type) })),
  }

  const main = old.calendars?.[0]
  if (main) {
    next.calendars = old.calendars!.map(({ epoch, ...c }) => {
      const years = epoch - main.epoch
      return { ...c, yearLength: 1, months: 12, ...(c.id !== main.id && { anchor: { calendarId: main.id, year: years >= 0 ? years + 1 : years, own: 1 } }) }
    })
  }

  const byId = new Map(next.entries.map((e) => [e.id, e]))
  for (const { kind, ...relation } of old.relations ?? []) {
    const from = byId.get(relation.from)
    const to = byId.get(relation.to)
    if (!from || !to) continue
    const typeId = next.relationTypes.find((t) => t.id === kind || t.forward === kind)?.id ?? `own-${kind}`
    if (!next.relationTypes.some((t) => t.id === typeId)) {
      next.relationTypes.push({ id: typeId, familyId: 'other', forward: kind, inverse: kind, from: [], to: [] })
    }
    // Make room for whatever the relation already joins, so that nothing the user made becomes invalid.
    next.relationTypes = next.relationTypes.map((t) =>
      t.id !== typeId
        ? t
        : { ...t, from: CLASS_IDS.filter((c) => c === classOf(next, from) || t.from.includes(c)), to: CLASS_IDS.filter((c) => c === classOf(next, to) || t.to.includes(c)) },
    )
    next.relations.push({ ...relation, typeId })
  }
  return next
}
