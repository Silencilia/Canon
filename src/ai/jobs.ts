import type { CodexStore } from '../data/store'
import type { Lang } from '../data/text'
import type { Care } from './service'
import { translate, type Progress, type Target } from './translate'

type State = { progress: Progress } | { error: string }

/** Translations under way. They go on while the user looks at something else, so they are kept outside the page. */
const jobs = new Map<string, State>()
const listeners = new Set<() => void>()
const set = (key: string, state: State | null) => {
  if (state) jobs.set(key, state)
  else jobs.delete(key)
  listeners.forEach((l) => l())
}

export const jobKey = ({ key, id }: Target, to: Lang) => `${key}/${id}/${to}`
export const jobState = (key: string) => jobs.get(key)
export const watchJobs = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const dismissJob = (key: string) => set(key, null)

export async function startJob(store: CodexStore, target: Target, from: Lang, to: Lang, care: Care) {
  const key = jobKey(target, to)
  if ('progress' in (jobs.get(key) ?? {})) return
  set(key, { progress: { done: 0, of: 1 } })
  try {
    await translate(store, target, from, to, care, (progress) => set(key, { progress }))
    set(key, null)
  } catch (e) {
    set(key, { error: e instanceof Error ? e.message : String(e) })
  }
}
