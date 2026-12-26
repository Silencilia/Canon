import { t } from '../i18n'
import { artOf, withArt } from './art'
import { checked } from './check'
import { migrate } from './migrate'
import { sampleWorld } from './sample'
import type { CodexStore } from './store'
import type { Entry, World } from './types'

/** The ids of every picture in a world, whatever it is used for. */
const picturesOf = (entries: Entry[]) => new Set(entries.flatMap((e) => [...artOf(e).map((v) => v.imageId), e.avatarId]).filter((id) => id !== undefined))

/**
 * A world as one JSON file: the world just as types.ts describes it, plus its pictures.
 * Any later version of Canon can read it, because it goes through the same steps as a saved world.
 */
export async function exportWorld(store: CodexStore): Promise<{ file: Blob; name: string; missingImages: number }> {
  const { world, repository } = store
  const images: Record<string, string> = {}
  let missingImages = 0
  for (const id of picturesOf(world.entries)) {
    const blob = await repository.getImage(id).catch(() => undefined)
    if (blob) images[id] = await toDataUrl(blob)
    else missingImages++
  }
  // Characters that some system does not allow in the name of a file.
  const title = world.name.replace(/[\\/:*?"<>|\p{Cc}\s]+/gu, ' ').trim() || t('Untitled world')
  const now = new Date()
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  return { file: new Blob([JSON.stringify({ ...world, images }, null, 1)], { type: 'application/json' }), name: `${title} ${date}.json`, missingImages }
}

export interface Imported {
  /** References in the file that led nowhere, and were left out. */
  dropped: number
  missingImages: number
}

/** Adds the world in a file beside the others and opens it. Nothing that is already here changes. */
export async function importWorld(store: CodexStore, file: Blob): Promise<Imported> {
  let data: { images?: unknown }
  let saved: World
  try {
    data = JSON.parse(await file.text())
    saved = migrate(data)
  } catch (e) {
    // Only Canon's own errors are fit to read. The others mean that the file is something else.
    throw e instanceof SyntaxError || e instanceof TypeError ? new Error(t('That file is not a Canon world.')) : e
  }
  const { world, dropped } = checked(saved)
  const pictures = (data.images ?? {}) as Record<string, unknown>
  // Pictures get new ids as well, so that a file can't replace one that another world uses.
  const ids = new Map<string, string | undefined>()
  let missingImages = 0
  for (const id of picturesOf(world.entries)) {
    const url = Object.hasOwn(pictures, id) ? pictures[id] : undefined
    try {
      if (typeof url !== 'string' || !url.startsWith('data:image/')) throw new Error('no picture')
      ids.set(id, await store.addImage(await (await fetch(url)).blob()))
    } catch {
      ids.set(id, undefined)
      missingImages++
    }
  }
  const entries = world.entries.map(({ imageId, art, avatarId, ...entry }) => {
    const versions = artOf({ imageId, art }).flatMap((v) => {
      const id = ids.get(v.imageId)
      return id ? [{ ...v, imageId: id }] : []
    })
    const avatar = avatarId && ids.get(avatarId)
    return { ...entry, ...withArt(versions, imageId && ids.get(imageId)), ...(avatar && { avatarId: avatar }) }
  })
  await addBeside(store, { ...world, id: crypto.randomUUID(), entries })
  return { dropped, missingImages }
}

export const addSample = (store: CodexStore) => addBeside(store, sampleWorld())

/** Saves and opens a new world. If its name is taken it gets a number, so the two can be told apart. */
async function addBeside(store: CodexStore, world: World) {
  await store.flush()
  const taken = new Set((await store.repository.worlds()).map((w) => w.name))
  let name = world.name
  for (let n = 2; name && taken.has(name); n++) name = `${world.name} (${n})`
  await store.addWorld({ ...world, name })
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
