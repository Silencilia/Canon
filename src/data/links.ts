import type { JSONContent } from '@tiptap/core'
import type { Entry, World } from './types'

export function linkedIds(body: JSONContent | null): Set<string> {
  const ids = new Set<string>()
  const walk = (node: JSONContent) => {
    if (node.type === 'entryLink' && node.attrs?.id) ids.add(node.attrs.id)
    node.content?.forEach(walk)
  }
  if (body) walk(body)
  return ids
}

export function mentionedIn(world: World, id: string): Entry[] {
  return world.entries.filter((e) => e.id !== id && linkedIds(e.body).has(id))
}
