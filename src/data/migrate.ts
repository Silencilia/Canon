import { t } from '../i18n'
import type { WorldMap } from './atlas'
import type { Calendar } from './dates'
import { networkFrom } from './roads'
import { blankWorld } from './sample'
import { CLASS_IDS, NOTE } from './taxonomy'
import { langOf, LANGS, plainText, withText, type Text, type Texts } from './text'
import { classOf, type AliasKind, type Chapter, type Entry, type Folder, type Relation, type Scene, type Storyline, type World } from './types'

/** Shapes from before a world could be written in two languages. */
type OneLanguage<T> = Omit<T, 'texts' | 'aliases'>
type OldEntry = OneLanguage<Entry> & { names: { text: string; kind: AliasKind | 'main' }[]; summary: string; body: Text['body'] }
interface StoryLists {
  storylines: (OneLanguage<Storyline> & { title: string })[]
  chapters: (OneLanguage<Chapter> & { title: string })[]
  scenes: (OneLanguage<Scene> & Pick<Text, 'title' | 'body'>)[]
}
type World3 = Omit<World, 'version' | 'entries' | keyof StoryLists> & StoryLists & { version: 3; entries: OldEntry[] }

/** Shapes from before entries had classes. The first version stored entries only. */
interface OldWorld extends Partial<StoryLists> {
  version?: 2
  entries: (Omit<OldEntry, 'typeId' | 'folderId'> & { type: string; groupId?: string })[]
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

/**
 * Puts each field in the language it was written in. The migration to texts in
 * supabase/migrations does the same, and a test holds the two together.
 */
function sorted({ title, summary = '', body = null }: { title: string; summary?: string; body?: Text['body'] }): Texts {
  let texts: Texts = {}
  for (const lang of LANGS) {
    texts = withText(texts, lang, {
      ...(langOf(title) === lang && { title }),
      ...(langOf(summary) === lang && { summary }),
      ...(langOf(plainText(body)) === lang && { body }),
    })
  }
  return texts
}

function entryFrom({ names, summary, body, ...entry }: OldEntry): Entry {
  const title = names.find((n) => n.kind === 'main')?.text ?? ''
  return { ...entry, texts: sorted({ title, summary, body }), aliases: names.flatMap(({ text, kind }) => (kind === 'main' ? [] : [{ text, kind }])) }
}

const storyFrom = (old: Partial<StoryLists>) => ({
  ...(old.storylines && { storylines: old.storylines.map(({ title, ...s }): Storyline => ({ ...s, texts: sorted({ title }) })) }),
  ...(old.chapters && { chapters: old.chapters.map(({ title, ...c }): Chapter => ({ ...c, texts: sorted({ title }) })) }),
  ...(old.scenes && { scenes: old.scenes.map(({ title, body, ...s }): Scene => ({ ...s, texts: sorted({ title, body }) })) }),
})

/** Reads any saved version. */
export function migrate(saved: unknown): World {
  const data = saved as { version?: number; entries?: unknown } | null
  if (!data || !Array.isArray(data.entries)) throw new Error(t('That file is not a Canon world.'))
  // Maps came later than the version, so a world from before them has none.
  if (data.version === 4) {
    const world = 'maps' in data ? (data as World) : ({ ...data, maps: [] } as unknown as World)
    // Roads came to be one network later still.
    const old = (m: WorldMap) => Array.isArray(m.roads)
    if (!Array.isArray(world.maps) || !world.maps.some(old)) return world
    return { ...world, maps: world.maps.map((m) => (old(m) ? { ...m, roads: networkFrom(m.roads as unknown as Parameters<typeof networkFrom>[0]) } : m)) }
  }
  if ((data.version ?? 1) > 4) throw new Error(t('This world was saved by a newer version of Canon.'))
  if (data.version === 3) {
    const { storylines, chapters, scenes, entries, ...rest } = data as World3
    return { ...rest, version: 4, maps: [], entries: entries.map(entryFrom), ...storyFrom({ storylines, chapters, scenes }) } as World
  }

  const old = data as unknown as OldWorld
  const next: World = {
    ...blankWorld('My world'),
    ...storyFrom(old),
    entries: old.entries.map(({ type, groupId, ...e }) => entryFrom({ ...e, typeId: newType(type), ...(groupId && { folderId: groupId }) })),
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
