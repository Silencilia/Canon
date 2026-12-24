import { buildIndex, type IndexedName } from '../linking/match'
import { convertDate, withoutCalendar, type WorldDate } from './dates'
import { withoutRelationType } from './relationKinds'
import type { Repository } from './repository'
import type { ClassId, EntryTypeDef } from './taxonomy'
import { inListOrder } from './types'
import type { Chapter, Entry, Folder, Moment, Relation, Scene, World } from './types'

type Patch<T> = Partial<Omit<T, 'id'>>
/** The parts of the world that are lists of things with an id. */
/** The list with one item put before another, or at the end. */
function moved<T extends { id: string }>(list: T[], id: string, beforeId?: string): T[] {
  const rest = list.filter((x) => x.id !== id)
  const at = rest.findIndex((x) => x.id === beforeId)
  return rest.toSpliced(at < 0 ? rest.length : at, 0, list.find((x) => x.id === id)!)
}

/** A folder and every folder inside it, however deep. */
export function foldersWithin(world: World, id: string): Set<string> {
  const found = new Set([id])
  // Also covers the folders that join the set while it is being walked.
  for (const parent of found) for (const f of world.folders) if (f.parentId === parent) found.add(f.id)
  return found
}

type ListKey = 'entries' | 'types' | 'folders' | 'calendars' | 'relationFamilies' | 'relationTypes' | 'relations' | 'storylines' | 'chapters' | 'scenes'
type Item<K extends ListKey> = World[K][number]

/** Holds the world in memory, so that suggestions never wait on storage. */
export class CodexStore {
  private listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private byId = new Map<string, Entry>()
  private imageUrls = new Map<string, Promise<string | null>>()
  index: IndexedName[] = []
  saveError: string | null = null
  /** Set by a deletion, until anything else changes. */
  undo: { label: string; before: World } | null = null
  /** Goes up when the whole world is swapped, so that open editors reload their text. */
  generation = 0

  constructor(
    readonly repository: Repository,
    public world: World,
  ) {
    this.reindex()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  snapshot = () => this.world

  get(id: string | undefined): Entry | undefined {
    return id === undefined ? undefined : this.byId.get(id)
  }

  change(make: (world: World) => World, undoLabel?: string) {
    const before = this.world
    const next = make(before)
    if (next === before) return
    this.world = next
    this.undo = undoLabel ? { label: undoLabel, before } : null
    if (next.entries !== before.entries) this.reindex()
    this.emit()
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), 400)
  }

  undoLast() {
    const undo = this.undo
    if (undo) this.replace(undo.before)
  }

  replace(world: World, undoLabel?: string) {
    this.generation++
    this.change(() => world, undoLabel)
  }

  add<K extends ListKey>(key: K, item: Item<K>) {
    this.change((w) => ({ ...w, [key]: [...w[key], item] }))
  }

  patch<K extends ListKey>(key: K, id: string, patch: Patch<Item<K>>) {
    this.change((w) => ({ ...w, [key]: w[key].map((x) => (x.id === id ? { ...x, ...patch } : x)) }))
  }

  updateEntry(id: string, patch: Patch<Entry>) {
    this.patch('entries', id, patch)
  }

  /** The type a new entry of a class gets when the user has not chosen one. */
  firstType(classId: ClassId): string {
    return this.world.types.find((t) => t.classId === classId)!.id
  }

  createEntry(name: string, typeId = this.firstType('idea'), more: Patch<Entry> = {}): Entry {
    const entry: Entry = { id: crypto.randomUUID(), typeId, names: [{ text: name, kind: 'main' }], summary: '', body: null, ...more }
    this.add('entries', entry)
    return entry
  }

  deleteEntry(id: string, label: string) {
    this.change((w) => {
      const without = (ids: string[] | undefined) => ids?.filter((x) => x !== id)
      const keepMoment = (m: Relation['start']) => (m && 'eventId' in m && m.eventId === id ? undefined : m)
      return {
        ...w,
        entries: w.entries.filter((e) => e.id !== id).map((e) => (e.involved?.includes(id) ? { ...e, involved: without(e.involved) } : e)),
        relations: w.relations
          .filter((r) => r.from !== id && r.to !== id)
          .map((r) => ({ ...r, start: keepMoment(r.start), end: keepMoment(r.end) })),
        scenes: w.scenes.map((s) => ({
          ...s,
          eventIds: without(s.eventIds)!,
          povId: s.povId === id ? undefined : s.povId,
          placeId: s.placeId === id ? undefined : s.placeId,
        })),
      }
    }, label)
  }

  /** Changing type leaves the old type's folders behind. */
  setType(id: string, typeId: string) {
    this.updateEntry(id, { typeId, folderId: undefined, order: undefined })
  }

  /** Puts an entry in a list, before another entry or at the end. */
  placeEntry(id: string, typeId: string, folderId: string | undefined, beforeId?: string) {
    if (id === beforeId) return
    this.change((w) => {
      const entry = w.entries.find((e) => e.id === id)
      if (!entry) return w
      const list = w.entries.filter((e) => e.id !== id && e.typeId === typeId && e.folderId === folderId).sort(inListOrder)
      const found = list.findIndex((e) => e.id === beforeId)
      const at = found < 0 ? list.length : found
      const [before, after] = [list[at - 1]?.order, list[at]?.order]
      const moved = { ...entry, typeId, folderId }
      // Between two placed entries there is usually room, so only this one has to change.
      const order = at === 0 ? (after === undefined ? undefined : after - 1) : before === undefined ? undefined : at === list.length ? before + 1 : after === undefined ? undefined : (before + after) / 2
      if (order !== undefined && order !== before && order !== after) return { ...w, entries: w.entries.map((e) => (e.id === id ? { ...moved, order } : e)) }
      const places = new Map(list.toSpliced(at, 0, moved).map((e, i) => [e.id, i]))
      return { ...w, entries: w.entries.map((e) => (places.has(e.id) ? { ...(e.id === id ? moved : e), order: places.get(e.id) } : e)) }
    })
  }

  /** Forgets where the entries of one list were placed, so that they are sorted by name again. */
  sortByName(typeId: string, folderId?: string) {
    this.change(
      (w) => ({ ...w, entries: w.entries.map((e) => (e.typeId === typeId && e.folderId === folderId && e.order !== undefined ? { ...e, order: undefined } : e)) }),
      'Sorted by name.',
    )
  }

  createType(classId: ClassId, name: string): EntryTypeDef {
    const type: EntryTypeDef = { id: crypto.randomUUID(), classId, name }
    this.add('types', type)
    return type
  }

  /** Puts a type before another one, or at the end. */
  placeType(id: string, beforeId?: string) {
    if (id !== beforeId) this.change((w) => ({ ...w, types: moved(w.types, id, beforeId) }))
  }

  /** Removes a type. Its entries and folders become the other type. */
  deleteType(type: EntryTypeDef, moveTo: string) {
    this.change((w) => {
      const move = <T extends { typeId: string }>(x: T) => (x.typeId === type.id ? { ...x, typeId: moveTo } : x)
      // A place in the old list says nothing about the new one.
      const loose = (e: Entry) => (e.typeId === type.id && !e.folderId ? { ...e, order: undefined } : e)
      return { ...w, types: w.types.filter((t) => t.id !== type.id), entries: w.entries.map(loose).map(move), folders: w.folders.map(move) }
    }, `Removed the type ${type.name}.`)
  }

  createFolder(typeId: string, parentId?: string): Folder {
    const folder: Folder = { id: crypto.randomUUID(), typeId, name: 'New folder', ...(parentId && { parentId }) }
    this.add('folders', folder)
    return folder
  }

  /** Puts a folder, with all that is in it, in a type or another folder, before one of the folders there or at the end. */
  placeFolder(id: string, typeId: string, parentId: string | undefined, beforeId?: string) {
    if (id === beforeId) return
    this.change((w) => {
      const inside = foldersWithin(w, id)
      // A folder can't be put inside itself.
      if (parentId && inside.has(parentId)) return w
      const from = w.folders.find((f) => f.id === id)!.typeId
      const folders = w.folders.map((f) => (f.id === id ? { ...f, typeId, parentId } : inside.has(f.id) && f.typeId !== typeId ? { ...f, typeId } : f))
      const entries = from === typeId ? w.entries : w.entries.map((e) => (e.folderId && inside.has(e.folderId) ? { ...e, typeId } : e))
      return { ...w, folders: moved(folders, id, beforeId), entries }
    })
  }

  /** Removes the folder only. What was inside moves up a level. */
  deleteFolder(folder: Folder) {
    const up = folder.parentId
    this.change(
      (w) => ({
        ...w,
        folders: w.folders.filter((f) => f.id !== folder.id).map((f) => (f.parentId === folder.id ? { ...f, parentId: up } : f)),
        entries: w.entries.map((e) => (e.folderId === folder.id ? { ...e, folderId: up, order: undefined } : e)),
      }),
      `Removed the folder ${folder.name}. Its entries are kept.`,
    )
  }

  /** Removes a calendar and rewrites its dates in another one. */
  deleteCalendar(id: string, moveTo: string) {
    const name = this.world.calendars.find((c) => c.id === id)!.name
    this.change((w) => {
      const date = (d: WorldDate | undefined) => (d?.calendarId === id ? convertDate(d, moveTo, w.calendars) : d)
      const moment = (m: Moment | undefined) => (m && 'date' in m ? { date: date(m.date)! } : m)
      return {
        ...w,
        calendars: withoutCalendar(id, moveTo, w.calendars),
        entries: w.entries.map((e) => (e.start || e.end ? { ...e, start: date(e.start), end: date(e.end) } : e)),
        relations: w.relations.map((r) => (r.start || r.end ? { ...r, start: moment(r.start), end: moment(r.end) } : r)),
        scenes: w.scenes.map((s) => (s.date ? { ...s, date: date(s.date) } : s)),
      }
    }, `Removed ${name || 'the calendar'}. Its dates are now in the other calendar.`)
  }

  /** Removes a relation type. Its relations change to another type, or go with it. */
  deleteRelationType(id: string, moveTo?: string) {
    const type = this.world.relationTypes.find((t) => t.id === id)!
    this.change((w) => withoutRelationType(w, id, moveTo), `Removed “${type.forward}”.`)
  }

  async openWorld(id: string) {
    await this.flush()
    this.replace(await this.repository.load(id))
  }

  async addWorld(world: World) {
    await this.flush()
    this.replace(world)
    await this.flush()
  }

  createChapter(storylineId: string, title: string): Chapter {
    const chapter: Chapter = { id: crypto.randomUUID(), storylineId, title }
    this.add('chapters', chapter)
    return chapter
  }

  createScene(chapterId: string, more: Patch<Scene> = {}): Scene {
    const scene: Scene = { id: crypto.randomUUID(), chapterId, title: 'New scene', body: null, status: 'Idea', eventIds: [], ...more }
    this.add('scenes', scene)
    return scene
  }

  /** Puts a scene before another one, or at the end of a chapter. */
  moveScene(id: string, chapterId: string, beforeId?: string) {
    if (id === beforeId) return
    this.change((w) => {
      const scene = w.scenes.find((s) => s.id === id)
      if (!scene) return w
      const rest = w.scenes.filter((s) => s.id !== id)
      const at = beforeId ? rest.findIndex((s) => s.id === beforeId) : rest.length
      return { ...w, scenes: rest.toSpliced(at, 0, { ...scene, chapterId }) }
    })
  }

  deleteScene(scene: Scene) {
    this.change((w) => ({ ...w, scenes: w.scenes.filter((s) => s.id !== scene.id) }), `Deleted the scene ${scene.title}.`)
  }

  deleteChapter(chapter: Chapter) {
    this.change(
      (w) => ({ ...w, chapters: w.chapters.filter((c) => c.id !== chapter.id), scenes: w.scenes.filter((s) => s.chapterId !== chapter.id) }),
      `Deleted ${chapter.title} and its scenes.`,
    )
  }

  async addImage(image: Blob): Promise<string> {
    const id = crypto.randomUUID()
    await this.repository.putImage(id, image)
    return id
  }

  imageUrl(id: string): Promise<string | null> {
    let url = this.imageUrls.get(id)
    if (!url) {
      url = this.repository.getImage(id).then(
        (blob) => (blob ? URL.createObjectURL(blob) : null),
        () => null,
      )
      this.imageUrls.set(id, url)
    }
    return url
  }

  async flush() {
    clearTimeout(this.timer)
    this.timer = undefined
    let error: string | null = null
    try {
      await this.repository.save(this.world)
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
      // Keep trying, for a connection that comes back. A waiting save is also kept if the page closes.
      this.timer ??= setTimeout(() => void this.flush(), 8000)
    }
    if (error !== this.saveError) {
      this.saveError = error
      this.world = { ...this.world }
      this.emit()
    }
  }

  /** Called as the page closes, when an edit may still be waiting to be saved. */
  flushOnExit() {
    if (this.timer !== undefined) this.repository.saveOnExit(this.world)
  }

  private reindex() {
    this.byId = new Map(this.world.entries.map((e) => [e.id, e]))
    this.index = buildIndex(this.world.entries)
  }

  private emit() {
    this.listeners.forEach((l) => l())
  }
}
