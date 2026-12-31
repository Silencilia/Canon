import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import type { CodexStore } from '../data/store'
import type { ClassId } from '../data/taxonomy'
import { LANGS, type Lang } from '../data/text'

/** The pages of the open world, which share its side bar. */
export const WORLD_VIEWS = ['entries', 'places', 'map', 'events', 'timeline', 'relations', 'story', 'settings'] as const
/** The first page, and the settings opened from there. */
const OUTER_VIEWS = ['home', 'home-settings'] as const
export type WorldView = (typeof WORLD_VIEWS)[number]
export type View = WorldView | (typeof OUTER_VIEWS)[number]
/** The pages that show one entry whole. Which of them it is depends on the entry's class. */
export const PAGE_VIEWS = ['entries', 'places', 'events'] as const
export type PageView = (typeof PAGE_VIEWS)[number]
export const isPage = (view: View): view is PageView => PAGE_VIEWS.some((v) => v === view)
export const pageOf = (classId: ClassId | undefined): PageView => (classId === 'event' ? 'events' : classId === 'place' ? 'places' : 'entries')
export const inWorld = (view: View): view is WorldView => WORLD_VIEWS.some((v) => v === view)

/**
 * What the systems share as the user moves between them: the selected
 * entry, the open scene and the moment in time being looked at.
 */
export interface Place {
  view: View
  entryId?: string
  sceneId?: string
  mapId?: string
}

export interface Canon {
  store: CodexStore
  place: Place
  go(next: Partial<Place>): void
  /** A year on the shared axis, or null for all time. */
  asOf: number | null
  setAsOf(axis: number | null): void
  /** Changes the language of the app itself. */
  setAppLang(lang: Lang): void
}

export const CanonContext = createContext<Canon | null>(null)

export function useCanon() {
  const canon = useContext(CanonContext)
  if (!canon) throw new Error('useCanon needs a CanonContext')
  const world = useSyncExternalStore(canon.store.subscribe, canon.store.snapshot)
  return { ...canon, world, lang: canon.store.lang }
}

function readHash(): Place {
  const [view, entryId, sceneId, mapId] = location.hash.slice(1).split('/').map(decodeURIComponent)
  return { view: [...WORLD_VIEWS, ...OUTER_VIEWS].find((v) => v === view) ?? 'home', entryId: entryId || undefined, sceneId: sceneId || undefined, mapId: mapId || undefined }
}

/** Keeps the place in the address, so the Back button works across all of them. */
export function usePlace(): [Place, (next: Partial<Place>) => void] {
  const [place, setPlace] = useState(readHash)
  useEffect(() => {
    const read = () => setPlace(readHash())
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  const go = (next: Partial<Place>) => {
    const p = { ...readHash(), ...next }
    location.hash = [p.view, p.entryId ?? '', p.sceneId ?? '', p.mapId ?? ''].map(encodeURIComponent).join('/')
  }
  return [place, go]
}

const WRITING = 'canon.view.writing'

/** The language last written in on this device. */
export function savedWritingLang(): Lang | undefined {
  try {
    return LANGS.find((l) => l === localStorage.getItem(WRITING))
  } catch {
    return undefined
  }
}
export const saveWritingLang = (lang: Lang) => localStorage.setItem(WRITING, lang)

export function readPreference<T>(name: string, initial: T): T {
  try {
    const saved = localStorage.getItem(`canon.view.${name}`)
    return saved ? (JSON.parse(saved) as T) : initial
  } catch {
    return initial
  }
}

/** Small view preferences, such as which categories are folded. Not part of the world. */
export function usePreference<T>(name: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => readPreference(name, initial))
  return [
    value,
    (next) => {
      setValue(next)
      localStorage.setItem(`canon.view.${name}`, JSON.stringify(next))
    },
  ]
}

export function useImageUrl(imageId: string | undefined): string | null {
  const { store } = useCanon()
  const [loaded, setLoaded] = useState<{ id: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!imageId) return
    let current = true
    void store.imageUrl(imageId).then((url) => current && setLoaded({ id: imageId, url }))
    return () => {
      current = false
    }
  }, [store, imageId])
  return imageId && loaded?.id === imageId ? loaded.url : null
}
