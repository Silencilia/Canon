import type { AiService } from '../ai/service'
import { migrate } from './migrate'
import { storedSample } from './sample'
import type { World } from './types'

export interface WorldInfo {
  id: string
  name: string
}

/**
 * The only place the app reads or writes stored data. There are two: this browser,
 * below, and Supabase, in cloud.ts.
 */
export interface Repository {
  /** Every world kept here, by name. */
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
/** Where the single world was kept before there could be several. It is read once and then left alone. */
const OLD_RECORD = 'current'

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

  const keep = async (world: World) => {
    await put('world', world.id, world)
    localStorage.setItem(OPEN_KEY, world.id)
    // This is newer than anything kept when a page was closing.
    localStorage.removeItem(EXIT_KEY)
    return world
  }
  const putImage = (id: string, image: Blob) => put('images', id, image)
  const read = async (id: string) => done((await table('world', 'readonly')).get(id))

  return {
    async worlds() {
      const all: World[] = await done((await table('world', 'readonly')).getAll())
      return all.filter((w) => w.id).map(({ id, name }) => ({ id, name }))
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
      await keep(world)
    },
    saveOnExit(world) {
      localStorage.setItem(EXIT_KEY, JSON.stringify(world))
    },
    async deleteWorld(id) {
      const store = await table('world', 'readwrite')
      await done(store.delete(id))
    },
    async getImage(id) {
      return done((await table('images', 'readonly')).get(id))
    },
    putImage,
  }
}
