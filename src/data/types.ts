import { known, t } from '../i18n'
import type { WorldMap } from './atlas'
import type { Calendar, WorldDate } from './dates'
import type { RelationFamily, RelationType } from './relationKinds'
import { NOTE, type ClassId, type EntryTypeDef } from './taxonomy'
import { isBlank, LANGS, langOf, shown, textIn, type Lang, type Written } from './text'

export type AliasKind = 'alias' | 'former' | 'assumed'

/** Another name for an entry. Aliases belong to no language: all of them are always shown, and all of them link. */
export interface Alias {
  text: string
  kind: AliasKind
}

/** One version of an entry's concept art, such as how a character looks at one age. */
export interface ArtVersion {
  imageId: string
  /** Empty until the user names it. */
  name: string
}

/** What a form says in one language. What is blank is left out. */
export interface FormWords {
  title?: string
  eyes?: string
  hair?: string
  skin?: string
  personality?: string
  mainWeapon?: string
  secondWeapon?: string
  apparel?: string
  accessory?: string
  other?: string
}

/** One way a character can look, such as in childhood or in exile, with what an artist needs to draw it. */
export interface Form {
  id: string
  /** 'none' for a character that has no sex, and undefined when it is not said. */
  sex?: 'male' | 'female' | 'none'
  /** In words, because it may be "about 300" or "looks 20". */
  age?: string
  /** In centimetres. */
  height?: number
  /** In kilograms. */
  weight?: number
  texts: Partial<Record<Lang, FormWords>>
}

/** Some of the same kind in a place, all in the same form, such as three soldiers with spears. */
export interface StagedGroup {
  id: string
  /** The first form, unless this says otherwise. */
  formId?: string
  /** One when it is not said, and 'plural' for more than one without saying how many. */
  count?: number | 'plural'
}

/** The title is the entry's main name, which each language has its own of. */
export interface Entry extends Written {
  id: string
  /** The id of an EntryTypeDef, or NOTE. The type gives the class. */
  typeId: string
  aliases: Alias[]
  /** Concept art, shown wide on the entry's page. With several versions, this is the primary one. */
  imageId?: string
  /** Every version of the concept art, in the user's order. Read it with artOf. */
  art?: ArtVersion[]
  /** A square picture, shown in a circle before the name and on the relations map. */
  avatarId?: string
  /** Characters only: the forms they take, in the user's order. */
  forms?: Form[]
  /** The folder this entry sits in, inside its type. */
  folderId?: string
  /** Where it was dragged to in its list. Entries that were never placed follow by name. */
  order?: number
  /** Artifacts only: there is just one of it in the world, like a named sword. */
  unique?: boolean
  /** Characters only: it stands for many of its kind, like a foot soldier. Unlike an artifact, a character is unique unless this is set. */
  generic?: boolean
  /** Places only: how many of each thing that the description links to there are, and in which form. Read it with stagedIn. */
  staged?: Record<string, StagedGroup[]>
  /** For an event, when it happens. For anything else, when it begins and ceases to exist. */
  start?: WorldDate
  end?: WorldDate
  /** Events only: the characters, factions, places and things that take part. */
  involved?: string[]
}

/** The user's own way of sorting entries. It has no meaning in the world, unlike an entry of the group class. */
export interface Folder {
  id: string
  typeId: string
  name: string
  parentId?: string
}

/** A point where a relation begins or ends. Tied to an event, it moves when the event moves. */
export type Moment = { eventId: string } | { date: WorldDate }

export interface Relation {
  id: string
  from: string
  to: string
  typeId: string
  start?: Moment
  end?: Moment
  /** True, but not known to the world. */
  secret?: boolean
}

export interface Storyline extends Written {
  id: string
}

export interface Chapter extends Written {
  id: string
  storylineId: string
}

export type SceneStatus = 'Idea' | 'Draft' | 'Done'

export interface Scene extends Written {
  id: string
  chapterId: string
  status: SceneStatus
  povId?: string
  placeId?: string
  /** The events this scene shows. They also give the scene its date. */
  eventIds: string[]
  /** Used when the scene shows no dated event. */
  date?: WorldDate
}

/** Array order is display order for types, folders, calendars, storylines, chapters, scenes and maps. */
export interface World {
  version: 4
  id: string
  name: string
  calendars: Calendar[]
  types: EntryTypeDef[]
  relationFamilies: RelationFamily[]
  relationTypes: RelationType[]
  entries: Entry[]
  folders: Folder[]
  relations: Relation[]
  storylines: Storyline[]
  chapters: Chapter[]
  scenes: Scene[]
  /** Where the user has dragged entries on the relations map. */
  positions: Record<string, { x: number; y: number }>
  maps: WorldMap[]
}

/** What to call something in a language, falling back on its title in another one. */
export const titleOf = (item: Written, lang: Lang): string => shown(item, lang, 'title') || t('Untitled')

export const mainName = (entry: Entry, lang: Lang): string => titleOf(entry, lang)

/** Every name an entry goes by, in every language. */
export function allNames(entry: Entry): { text: string; kind: AliasKind | 'main'; lang: Lang }[] {
  const mains = LANGS.flatMap((lang) => {
    const text = textIn(entry, lang).title.trim()
    return text ? [{ text, kind: 'main' as const, lang }] : []
  })
  return [...mains, ...entry.aliases.map((a) => ({ ...a, lang: langOf(a.text) }))]
}

export const typeOf = (world: World, entry: Entry): EntryTypeDef | undefined => world.types.find((t) => t.id === entry.typeId)

/** What to call an entry's type on the screen. */
export const typeName = (world: World, entry: Entry): string => known(typeOf(world, entry)?.name ?? '')

/** Undefined for the free writing page. */
export const classOf = (world: World, entry: Entry): ClassId | undefined => typeOf(world, entry)?.classId

export const isNote = (entry: Entry) => entry.typeId === NOTE

/** Has a name but no summary or text in any language, like something made in passing while writing about something else. */
export const isUnwritten = (entry: Entry) => LANGS.every((lang) => isBlank(textIn(entry, lang).summary) && isBlank(textIn(entry, lang).body))

/** Whether an entry stands for one particular thing. Artifacts and characters can also be generic, like "iron sword" or "foot soldier". */
export function isParticular(world: World, entry: Entry): boolean {
  const classId = classOf(world, entry)
  return classId === 'artifact' ? !!entry.unique : classId === 'character' ? !entry.generic : true
}

/** What to store to make an entry unique, or generic. */
export const withUnique = (world: World, entry: Entry, unique: boolean): Pick<Entry, 'unique' | 'generic'> =>
  classOf(world, entry) === 'character' ? { generic: !unique || undefined } : { unique: unique || undefined }

/** The order of entries in one list: first those the user placed, then the rest by name. */
export const inListOrder = (lang: Lang) => (a: Entry, b: Entry) =>
  a.order !== undefined && b.order !== undefined
    ? a.order - b.order
    : Number(a.order === undefined) - Number(b.order === undefined) || mainName(a, lang).localeCompare(mainName(b, lang), lang)
