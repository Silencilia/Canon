import type { AiService } from '../ai/service'
import { migrate } from './migrate'
import { storedSample } from './sample'
import type { World } from './types'

export interface WorldInfo {
  id: string
  name: string
  /** When something in it last changed. Not known for a world saved in this browser before that was noted. */
  changedAt?: string
}

/**
 * The only place the app reads or writes stored data. There are two: this browser,
 * below, and Supabase, in cloud.ts.
 */
export interface Repository {
  /** Every world kept here, the last changed first. */
  worlds(): Promise<WorldInfo[]>
  /** One world, or else the one last open. */
  load(id?: string): Promise<World>
  save(world: World): Promise<void>
  /** Keeps the world safe when the page is closing and there is no time to wait. */
  saveOnExit(world: World): void
  deleteWorld(id: string): Promise<void>
  /** Only where there is an account to leave. */
  signOut?(): Promise<void>
  /** Only where there is a server, because a key kept in the browser could be read there. */
  ai?: AiService
  getImage(id: string): Promise<Blob | undefined>
  putImage(id: string, image: Blob): Promise<void>
}

const PROTOTYPE_KEY = 'canon.prototype.v1'
const EXIT_KEY = 'canon.unsaved'
const OPEN_KEY = 'canon.open'
const CHANGED_KEY = 'canon.changed'
/** Where the single world was kept before there could be several. It is read once and then left alone. */
const OLD_RECORD = 'current'

/** Every part of a world is replaced when it changes, so there is no need to look inside. */
export const sameWorld = (a: World, b: World) => (Object.keys({ ...a, ...b }) as (keyof World)[]).every((key) => a[key] === b[key])

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open('canon', 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore('world')
    request.result.createObjectStore('images')
  }
  return done(request)
}

/** Saves in this browser: IndexedDB, which has room for images. */
export function localRepository(): Repository {
  const db = openDatabase()
  const table = async (name: 'world' | 'images', mode: IDBTransactionMode) => (await db).transaction(name, mode).objectStore(name)
  const put = async (name: 'world' | 'images', key: string, value: unknown) => {
    const store = await table(name, 'readwrite')
    store.put(value, key)
    await new Promise<void>((resolve, reject) => {
      store.transaction.oncomplete = () => resolve()
      store.transaction.onabort = store.transaction.onerror = () => reject(store.transaction.error)
    })
  }

  /** The world as it was last read or saved here. */
  let kept: World | null = null
  const changed = (): Record<string, string | undefined> => JSON.parse(localStorage.getItem(CHANGED_KEY) ?? '{}')
  const setChanged = (id: string, at?: string) => localStorage.setItem(CHANGED_KEY, JSON.stringify({ ...changed(), [id]: at }))
  const keep = async (world: World) => {
    await put('world', world.id, world)
    localStorage.setItem(OPEN_KEY, world.id)
    // This is newer than anything kept when a page was closing.
    localStorage.removeItem(EXIT_KEY)
    kept = world
    return world
  }
  const putImage = (id: string, image: Blob) => put('images', id, image)
  const read = async (id: string) => done((await table('world', 'readonly')).get(id))

  return {
    async worlds() {
      const all: World[] = await done((await table('world', 'readonly')).getAll())
      const times = changed()
      return all
        .filter((w) => w.id)
        .map(({ id, name }) => ({ id, name, changedAt: times[id] }))
        .sort((a, b) => (b.changedAt ?? '').localeCompare(a.changedAt ?? ''))
    },
    async load(id) {
      const unsaved = localStorage.getItem(EXIT_KEY)
      if (unsaved && !id) return keep(migrate(JSON.parse(unsaved)))
      const open = id ?? localStorage.getItem(OPEN_KEY)
      const saved = (open && (await read(open))) || (await read(OLD_RECORD))
      if (saved) return keep(migrate(saved))
      const prototype = localStorage.getItem(PROTOTYPE_KEY)
      return keep(prototype ? migrate(JSON.parse(prototype)) : await storedSample(putImage))
    },
    async save(world) {
      const same = kept !== null && sameWorld(kept, world)
      await keep(world)
      if (!same) setChanged(world.id, new Date().toISOString())
    },
    saveOnExit(world) {
      localStorage.setItem(EXIT_KEY, JSON.stringify(world))
    },
    async deleteWorld(id) {
      const store = await table('world', 'readwrite')
      await done(store.delete(id))
      setChanged(id)
    },
    async getImage(id) {
      return done((await table('images', 'readonly')).get(id))
    },
    putImage,
  }
}
