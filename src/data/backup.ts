import { t } from '../i18n'
import { migrate } from './migrate'
import type { CodexStore } from './store'

/** One file with the whole world, images included. */
export async function makeBackup(store: CodexStore): Promise<Blob> {
  const images: Record<string, string> = {}
  for (const { imageId } of store.world.entries) {
    const blob = imageId && (await store.repository.getImage(imageId))
    if (imageId && blob) images[imageId] = await toDataUrl(blob)
  }
  return new Blob([JSON.stringify({ ...store.world, images }, null, 1)], { type: 'application/json' })
}

export async function restoreBackup(store: CodexStore, file: Blob) {
  const { images = {}, ...saved } = JSON.parse(await file.text()) as { images?: Record<string, string> }
  const world = migrate(saved)
  for (const [id, url] of Object.entries(images)) {
    if (url.startsWith('data:image/')) await store.repository.putImage(id, await (await fetch(url)).blob())
  }
  // A backup of another world opens beside this one, so this one is saved first.
  if (world.id !== store.world.id) await store.flush()
  store.replace(world, world.id === store.world.id ? t('Replaced this world with the backup.') : t('Opened {name} from the backup.', { name: world.name }))
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
