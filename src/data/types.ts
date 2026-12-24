import type { JSONContent } from '@tiptap/core'
import type { Calendar, WorldDate } from './dates'
import type { RelationFamily, RelationType } from './relationKinds'
import { NOTE, type ClassId, type EntryTypeDef } from './taxonomy'

export type NameKind = 'main' | 'alias' | 'former' | 'assumed'

export interface EntryName {
  text: string
  kind: NameKind
}

export interface Entry {
  id: string
  /** The id of an EntryTypeDef, or NOTE. The type gives the class. */
  typeId: string
  /** Exactly one name has kind "main". */
  names: EntryName[]
  summary: string
  body: JSONContent | null
  imageId?: string
  /** The folder this entry sits in, inside its type. */
  folderId?: string
  /** Where it was dragged to in its list. Entries that were never placed follow by name. */
  order?: number
  /** Artifacts only: there is just one of it in the world, like a named sword. */
  unique?: boolean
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

export interface Storyline {
  id: string
  title: string
}

export interface Chapter {
  id: string
  storylineId: string
  title: string
}

export type SceneStatus = 'Idea' | 'Draft' | 'Done'

export interface Scene {
  id: string
  chapterId: string
  title: string
  body: JSONContent | null
  status: SceneStatus
  povId?: string
  placeId?: string
  /** The events this scene shows. They also give the scene its date. */
  eventIds: string[]
  /** Used when the scene shows no dated event. */
  date?: WorldDate
}

/** Array order is display order for types, folders, calendars, storylines, chapters and scenes. */
export interface World {
  version: 3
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
}

export function mainName(entry: Entry): string {
  return entry.names.find((n) => n.kind === 'main')?.text || 'Untitled'
}

export const typeOf = (world: World, entry: Entry): EntryTypeDef | undefined => world.types.find((t) => t.id === entry.typeId)

/** Undefined for the free writing page. */
export const classOf = (world: World, entry: Entry): ClassId | undefined => typeOf(world, entry)?.classId

export const isNote = (entry: Entry) => entry.typeId === NOTE

/** Whether an entry stands for one particular thing. Only an artifact can be generic, like "iron sword". */
export const isParticular = (world: World, entry: Entry) => classOf(world, entry) !== 'artifact' || !!entry.unique

/** The order of entries in one list: first those the user placed, then the rest by name. */
export const inListOrder = (a: Entry, b: Entry) =>
  a.order !== undefined && b.order !== undefined ? a.order - b.order : Number(a.order === undefined) - Number(b.order === undefined) || mainName(a).localeCompare(mainName(b))
