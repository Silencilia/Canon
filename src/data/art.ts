import type { ArtVersion, Entry } from './types'

type Art = Pick<Entry, 'imageId' | 'art'>

/**
 * Every version of an entry's concept art, in the user's order. The primary one is always
 * among them, even if an older copy of the app set it without knowing about versions.
 */
export function artOf({ imageId, art = [] }: Art): ArtVersion[] {
  return imageId && !art.some((v) => v.imageId === imageId) ? [{ imageId, name: '' }, ...art] : art
}

/** The version shown wherever there is room for only one. */
export const primaryArt = (entry: Art): string | undefined => entry.imageId ?? entry.art?.[0]?.imageId

/** What to store for these versions. When the primary one is gone, the first takes over. */
export function withArt(versions: ArtVersion[], primary: string | undefined): Art {
  return {
    imageId: versions.some((v) => v.imageId === primary) ? primary : versions[0]?.imageId,
    // A single version without a name has nothing to add to the picture itself.
    art: versions.length > 1 || versions[0]?.name ? versions : undefined,
  }
}

export const addArt = (entry: Art, imageIds: string[]) => withArt([...artOf(entry), ...imageIds.map((imageId) => ({ imageId, name: '' }))], primaryArt(entry))

export const nameArt = (entry: Art, imageId: string, name: string) => withArt(artOf(entry).map((v) => (v.imageId === imageId ? { ...v, name } : v)), primaryArt(entry))

/** Another picture for the same version, which keeps its name and place. */
export function replaceArt(entry: Art, imageId: string, by: string) {
  const primary = primaryArt(entry)
  return withArt(artOf(entry).map((v) => (v.imageId === imageId ? { ...v, imageId: by } : v)), primary === imageId ? by : primary)
}

export const removeArt = (entry: Art, imageId: string) => withArt(artOf(entry).filter((v) => v.imageId !== imageId), primaryArt(entry))

/** Puts a version where another one is now. The ones in between move up to fill the gap. */
export function moveArt(entry: Art, imageId: string, to: string) {
  const versions = artOf(entry)
  const [from, at] = [imageId, to].map((id) => versions.findIndex((v) => v.imageId === id))
  return withArt(from < 0 || at < 0 ? versions : versions.toSpliced(from, 1).toSpliced(at, 0, versions[from]), primaryArt(entry))
}

/** The most pictures that a place shows large. */
export const LARGE = 2

/** The pictures of a place. The first ones are shown large, and the primary one leads. */
export function boardOf(entry: Art): ArtVersion[] {
  const primary = primaryArt(entry)
  return artOf(entry).toSorted((a, b) => Number(b.imageId === primary) - Number(a.imageId === primary))
}

/** Lets two pictures of a place trade places, so that no other one moves. */
export function swapArt(entry: Art, imageId: string, by: string) {
  const versions = boardOf(entry)
  const [a, b] = [imageId, by].map((id) => versions.findIndex((v) => v.imageId === id))
  const next = a < 0 || b < 0 ? versions : versions.with(a, versions[b]).with(b, versions[a])
  return withArt(next, next[0]?.imageId)
}
