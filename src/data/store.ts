import { known, t } from '../i18n'
import { buildIndex, type IndexedName } from '../linking/match'
import { withoutEntry } from './atlas'
import { convertDate, withoutCalendar, type WorldDate } from './dates'
import { withoutRelationType } from './relationKinds'
import type { Repository } from './repository'
import type { ClassId, EntryTypeDef } from './taxonomy'
import { chapterName, withOutline } from './sample'
import { langOf, newTexts, textIn, withText, type Lang, type Text } from './text'
import { inListOrder, titleOf } from './types'
import type { Chapter, Entry, Folder, Moment, Relation, Scene, Storyline, World } from './types'

/** What new things are called until the user names them, in the language they are made in. */
export const NEW: Record<'entry' | 'place' | 'event' | 'scene' | 'storyline', Record<Lang, string>> = {
  entry: { en: 'New entry', zh: '新条目' },
  place: { en: 'New place', zh: '新地点' },
  event: { en: 'New event', zh: '新事件' },
  scene: { en: 'New scene', zh: '新场景' },
  storyline: { en: 'New storyline', zh: '新故事线' },
}
/** Still has the name it was given when it was made, so typing should replace it. */
export const isNew = (title: string) => Object.values(NEW).some((names) => Object.values(names).includes(title))

type Patch<T> = Partial<Omit<T, 'id'>>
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

/** The parts of the world that are lists of things with an id. */
type ListKey = 'entries' | 'types' | 'folders' | 'calendars' | 'relationFamilies' | 'relationTypes' | 'relations' | 'storylines' | 'chapters' | 'scenes' | 'maps'
type Item<K extends ListKey> = World[K][number]
/** The lists of things that are written in several languages. */
export type WrittenKey = 'entries' | 'storylines' | 'chapters' | 'scenes'

/** Holds the world in memory, so that suggestions never wait on storage. */
export class CodexStore {
  private listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private byId = new Map<string, Entry>()
  private imageUrls = new Map<string, Promise<string | null>>()
  index: IndexedName[] = []
  saveError: string | null = null
  /** Set by a deletion, or by making an entry while writing, until anything else changes. */
  undo: { label: string; before: World } | null = null
  /** Goes up when the whole world is swapped, so that open editors reload their text. */
  generation = 0

  constructor(
    readonly repository: Repository,
    public world: World,
    /** The language being written in, which is also the one names are shown in. */
    public lang: Lang = 'en',
  ) {
    this.world = withOutline(world)
    this.reindex()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  snapshot = () => this.world

  setLang(lang: Lang) {
    this.lang = lang
    this.redraw()
  }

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

  /** Lets the user take back everything since `before`, for a change made in several steps. */
  offerUndo(label: string, before: World) {
    this.undo = { label, before }
    this.redraw()
  }

  replace(world: World, undoLabel?: string) {
    this.generation++
    this.change(() => world, undoLabel)
  }

  add<K extends ListKey>(key: K, item: Item<K>) {
    this.change((w) => ({ ...w, [key]: [...w[key], item] }))
  }

  patch<K extends ListKey>(key: K, id: string, patch: Patch<Item<K>>, undoLabel?: string) {
    this.change((w) => ({ ...w, [key]: w[key].map((x) => (x.id === id ? { ...x, ...patch } : x)) }), undoLabel)
  }

  updateEntry(id: string, patch: Patch<Entry>, undoLabel?: string) {
    this.patch('entries', id, patch, undoLabel)
  }

  /** Changes what is written about something in one language, and leaves every other language alone. */
  write(key: WrittenKey, id: string, patch: Partial<Text>, lang = this.lang) {
    this.change((w) => ({ ...w, [key]: w[key].map((x) => (x.id === id ? { ...x, texts: withText(x.texts, lang, patch) } : x)) }))
  }

  /** Replaces a body from outside its editor, which then loads the new one. */
  replaceBody(id: string, body: Text['body'], lang: Lang) {
    this.generation++
    this.write('entries', id, { body }, lang)
  }

  /** Several texts at once, as one step to undo. Editors that are open load the new text. */
  writeAll(texts: { target: { key: WrittenKey; id: string }; patch: Partial<Text> }[], lang: Lang, undoLabel: string) {
    this.generation++
    this.change((w) => {
      const next = { ...w }
      for (const { target, patch } of texts) {
        const { key, id } = target
        const list = next[key] as Entry[]
        ;(next[key] as Entry[]) = list.map((x) => {
          if (x.id !== id) return x
          const texts = withText(x.texts, lang, patch)
          // A name that became the main one is no longer one of the others.
          return key === 'entries' && patch.title ? { ...x, texts, aliases: x.aliases.filter((a) => a.text !== patch.title) } : { ...x, texts }
        })
      }
      return next
    }, undoLabel)
  }

  /** The type a new entry of a class gets when the user has not chosen one. */
  firstType = (classId: ClassId): string => this.world.types.find((t) => t.classId === classId)!.id

  createEntry(name: string, typeId = this.firstType('idea'), more: Patch<Entry> = {}): Entry {
    // A Chinese name is Chinese, even when it is first typed in an English text.
    const lang = langOf(name) === 'zh' ? 'zh' : this.lang
    const entry: Entry = { id: crypto.randomUUID(), typeId, texts: newTexts(lang, name), aliases: [], ...more }
    this.add('entries', entry)
    return entry
  }

  /** An entry the user has not named yet. */
  createBlank(typeId: string, more: Patch<Entry> = {}): Entry {
    const classId = this.world.types.find((x) => x.id === typeId)?.classId
    const kind = classId === 'event' || classId === 'place' ? classId : 'entry'
    const entry: Entry = { id: crypto.randomUUID(), typeId, texts: newTexts(this.lang, NEW[kind][this.lang]), aliases: [], ...more }
    this.add('entries', entry)
    return entry
  }

  /** Makes one of an entry's other names its main name in a language. */
  promoteAlias(id: string, alias: string, lang = this.lang) {
    const entry = this.get(id)
    if (!entry) return
    const old = textIn(entry, lang).title.trim()
    const rest = entry.aliases.filter((a) => a.text !== alias)
    this.updateEntry(id, {
      texts: withText(entry.texts, lang, { title: alias }),
      aliases: old && old !== alias ? [{ text: old, kind: 'alias' }, ...rest] : rest,
    })
  }

  deleteEntry(id: string, label: string) {
    this.change((w) => {
      const without = (ids: string[] | undefined) => ids?.filter((x) => x !== id)
      const unstaged = (e: Entry): Entry => {
        if (!e.staged?.[id]) return e
        const { [id]: _, ...staged } = e.staged
        return { ...e, staged: Object.keys(staged).length ? staged : undefined }
      }
      const keepMoment = (m: Relation['start']) => (m && 'eventId' in m && m.eventId === id ? undefined : m)
      return {
        ...w,
        entries: w.entries.filter((e) => e.id !== id).map(unstaged).map((e) => (e.involved?.includes(id) ? { ...e, involved: without(e.involved) } : e)),
        relations: w.relations
          .filter((r) => r.from !== id && r.to !== id)
          .map((r) => ({ ...r, start: keepMoment(r.start), end: keepMoment(r.end) })),
        scenes: w.scenes.map((s) => ({
          ...s,
          eventIds: without(s.eventIds)!,
          povId: s.povId === id ? undefined : s.povId,
          placeId: s.placeId === id ? undefined : s.placeId,
        })),
        maps: w.maps.map((m) => withoutEntry(m, id)),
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
      const list = w.entries.filter((e) => e.id !== id && e.typeId === typeId && e.folderId === folderId).sort(inListOrder(this.lang))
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
      t('Sorted by name.'),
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
    }, t('Removed the type {name}.', { name: known(type.name) }))
  }

  createFolder(typeId: string, parentId?: string): Folder {
    const folder: Folder = { id: crypto.randomUUID(), typeId, name: t('New folder'), ...(parentId && { parentId }) }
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
      t('Removed the folder {name}. Its entries are kept.', { name: folder.name }),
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
    }, t('Removed {name}. Its dates are now in the other calendar.', { name: name || t('the calendar') }))
  }

  /** Removes a relation type. Its relations change to another type, or go with it. */
  deleteRelationType(id: string, moveTo?: string) {
    const type = this.world.relationTypes.find((t) => t.id === id)!
    this.change((w) => withoutRelationType(w, id, moveTo), t('Removed “{name}”.', { name: known(type.forward) }))
  }

  /** Saves the open world before another takes its place. Edits that can't be saved must not be lost with it. */
  private async leave() {
    await this.flush()
    if (this.saveError) throw new Error(`${t('Your last changes are not saved:')} ${this.saveError}`)
  }

  async openWorld(id: string) {
    await this.leave()
    this.replace(withOutline(await this.repository.load(id)))
  }

  async addWorld(world: World) {
    await this.leave()
    this.replace(withOutline(world))
    await this.flush()
  }

  createStoryline(): Storyline {
    const storyline: Storyline = { id: crypto.randomUUID(), texts: newTexts(this.lang, NEW.storyline[this.lang]) }
    const chapter: Chapter = { id: crypto.randomUUID(), storylineId: storyline.id, texts: newTexts(this.lang, chapterName(1, this.lang)) }
    this.change((w) => ({ ...w, storylines: [...w.storylines, storyline], chapters: [...w.chapters, chapter] }))
    return storyline
  }

  createChapter(storylineId: string): Chapter {
    const number = this.world.chapters.filter((c) => c.storylineId === storylineId).length + 1
    const chapter: Chapter = { id: crypto.randomUUID(), storylineId, texts: newTexts(this.lang, chapterName(number, this.lang)) }
    this.add('chapters', chapter)
    return chapter
  }

  createScene(chapterId: string, more: Patch<Scene> = {}): Scene {
    const scene: Scene = { id: crypto.randomUUID(), chapterId, texts: newTexts(this.lang, NEW.scene[this.lang]), status: 'Idea', eventIds: [], ...more }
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
    this.change((w) => ({ ...w, scenes: w.scenes.filter((s) => s.id !== scene.id) }), t('Deleted the scene {name}.', { name: titleOf(scene, this.lang) }))
  }

  deleteChapter(chapter: Chapter) {
    this.change(
      (w) => ({ ...w, chapters: w.chapters.filter((c) => c.id !== chapter.id), scenes: w.scenes.filter((s) => s.chapterId !== chapter.id) }),
      t('Deleted {name} and its scenes.', { name: titleOf(chapter, this.lang) }),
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
      this.redraw()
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

  /** Shows the same world again, after something beside it changed. */
  private redraw() {
    this.world = { ...this.world }
    this.emit()
  }

  private emit() {
    this.listeners.forEach((l) => l())
  }
}
