import type { SupabaseClient } from '@supabase/supabase-js'
import { t } from '../i18n'
import { cloudAi } from '../ai/service'
import { migrate } from './migrate'
import { sameWorld, type Repository, type WorldInfo } from './repository'
import { changesBetween, worldFromRows } from './rows'
import { storedSample } from './sample'
import type { World } from './types'

/** The shape of the data this version reads and writes. The database refuses any other, so an old copy cannot damage a world. */
const FORMAT = 4

const EXIT_KEY = 'canon.cloud.unsaved'
const OPEN_KEY = 'canon.cloud.open'

interface Unsaved {
  userId: string
  revision: number
  world: World
}

/** Saves in Supabase, sending only what changed. The tables are in supabase/migrations. */
export function cloudRepository(client: SupabaseClient, userId: string): Repository {
  /** What the database holds, as far as this window knows. */
  let saved: { world: World; revision: number } | null = null
  let queue: Promise<unknown> = Promise.resolve()

  const fail = (error: { message: string; code?: string } | null) => {
    if (!error) return
    if (error.code === 'PT409') throw new Error(t('this world was changed in another window or on another device. Reload to see it. Your changes will open as a separate copy.'))
    if (error.code === 'PT426' || error.code === 'PGRST202') throw new Error(t('this copy of Canon and the database are different versions. Open the newest copy.'))
    throw new Error(error.message)
  }
  const send = async (world: World) => {
    const before = saved?.world.id === world.id ? saved : null
    if (before && sameWorld(before.world, world)) return
    const { data, error } = await client.rpc('save_world', {
      p_id: world.id,
      p_name: world.name,
      p_positions: world.positions,
      p_revision: before?.revision ?? 0,
      p_changes: changesBetween(before?.world ?? null, world),
      p_format: FORMAT,
    })
    fail(error)
    saved = { world, revision: data as number }
    localStorage.setItem(OPEN_KEY, world.id)
    localStorage.removeItem(EXIT_KEY)
  }
  /** One save at a time, because each builds on the revision the last one made. */
  const save = (world: World) => {
    const turn = queue.then(() => send(world))
    queue = turn.catch(() => {})
    return turn
  }
  const fetchWorld = async (id: string): Promise<World | null> => {
    const { data, error } = await client.rpc('load_world', { p_id: id, p_format: FORMAT })
    fail(error)
    if (!data) return null
    saved = { world: worldFromRows(data), revision: data.revision }
    localStorage.setItem(OPEN_KEY, id)
    return saved.world
  }
  const worlds = async (): Promise<WorldInfo[]> => {
    const { data, error } = await client.from('worlds').select('id, name, updated_at').order('updated_at', { ascending: false })
    fail(error)
    return (data ?? []).map((w) => ({ id: w.id, name: w.name, changedAt: w.updated_at }))
  }

  /** Changes left over from a window that closed before they were sent. */
  const recover = async (): Promise<World | null> => {
    const kept = localStorage.getItem(EXIT_KEY)
    if (!kept) return null
    const unsaved = JSON.parse(kept) as Unsaved
    if (unsaved.userId !== userId) return null
    const world = migrate(unsaved.world)
    await fetchWorld(world.id)
    if (saved && saved.revision !== unsaved.revision) {
      // Someone else saved in between, so neither version may replace the other.
      const copy = { ...world, id: crypto.randomUUID(), name: t('{name} (unsaved copy)', { name: world.name }) }
      await save(copy)
      return copy
    }
    await save(world)
    return world
  }

  const imagePath = (id: string) => `${userId}/${id}`
  const putImage = async (id: string, image: Blob) => {
    const { error } = await client.storage.from('images').upload(imagePath(id), image, { contentType: image.type, upsert: true })
    fail(error)
  }
  return {
    ai: cloudAi(client),
    worlds,
    save,
    async load(id) {
      if (id) {
        const world = await fetchWorld(id)
        if (!world) throw new Error(t('That world is no longer there.'))
        return world
      }
      const recovered = await recover()
      if (recovered) return recovered
      const all = await worlds()
      const open = all.find((w) => w.id === localStorage.getItem(OPEN_KEY)) ?? all[0]
      const world = open && (await fetchWorld(open.id))
      if (world) return world
      const first = await storedSample(putImage)
      await save(first)
      return first
    },
    saveOnExit(world) {
      const revision = saved?.world.id === world.id ? saved.revision : 0
      localStorage.setItem(EXIT_KEY, JSON.stringify({ userId, revision, world } satisfies Unsaved))
    },
    async deleteWorld(id) {
      fail((await client.from('worlds').delete().eq('id', id)).error)
    },
    async signOut() {
      await client.auth.signOut()
    },
    async getImage(id) {
      const { data } = await client.storage.from('images').download(imagePath(id))
      return data ?? undefined
    },
    putImage,
  }
}
