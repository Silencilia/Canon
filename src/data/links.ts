import type { JSONContent } from '@tiptap/core'
import type { Texts } from './text'
import type { Entry, World } from './types'

/** Everything a text links to, in any of its languages. */
export function linkedIds(texts: Texts): Set<string> {
  const ids = new Set<string>()
  const walk = (node: JSONContent) => {
    if (node.type === 'entryLink' && node.attrs?.id) ids.add(node.attrs.id)
    node.content?.forEach(walk)
  }
  for (const text of Object.values(texts)) if (text.body) walk(text.body)
  return ids
}

export function mentionedIn(world: World, id: string): Entry[] {
  return world.entries.filter((e) => e.id !== id && linkedIds(e.texts).has(id))
}
