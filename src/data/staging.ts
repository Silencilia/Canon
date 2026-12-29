import type { JSONContent } from '@tiptap/core'
import type { ClassId } from './taxonomy'
import { langFor, textIn, type Lang } from './text'
import { classOf, isParticular, type Entry, type Form, type StagedGroup, type World } from './types'

/**
 * Who and what is in a place. The description decides that, by linking to them. The
 * place itself only keeps how many there are and in which form, in groups: three
 * soldiers with spears are one group, and two with swords another.
 */

/** One link in a description, with a few of the words around it. */
export interface Mention {
  /** Which of the links to the same entry this is, counted from 0. */
  nth: number
  group?: string
  label: string
  before: string
  after: string
}

export interface Staged {
  entry: Entry
  /** Never empty. Something unique has just one. */
  groups: StagedGroup[]
  mentions: Mention[]
}

/** What something that was just linked starts with: one, in its first form. */
const FIRST: StagedGroup[] = [{ id: '1' }]

/** The description as it is on the screen, which may be the other language's while this one is blank. */
export const descriptionOf = (item: Entry, lang: Lang) => {
  const from = langFor(item, lang, 'body')
  return { from, body: textIn(item, from).body }
}

const words = (nodes: JSONContent[]) => nodes.map((n) => (n.type === 'entryLink' ? String(n.attrs?.label ?? '') : (n.text ?? ' '))).join('')

/** Everything of a class that the description links to, in the order it is first mentioned. */
export function stagedIn(world: World, place: Entry, classId: ClassId, lang: Lang): Staged[] {
  const byId = new Map(world.entries.map((e) => [e.id, e]))
  const found = new Map<string, Staged>()
  const walk = (node: JSONContent) =>
    node.content?.forEach((child, i, all) => {
      walk(child)
      const entry = child.type === 'entryLink' && byId.get(child.attrs?.id)
      if (!entry || entry.id === place.id || classOf(world, entry) !== classId) return
      const staged = found.get(entry.id) ?? { entry, groups: groupsOf(world, place, entry), mentions: [] }
      found.set(entry.id, staged)
      staged.mentions.push({
        nth: staged.mentions.length,
        ...(child.attrs?.group && { group: child.attrs.group }),
        label: words([child]),
        before: words(all.slice(0, i)).replace(/^.+(?=.{28}$)/s, '…'),
        after: words(all.slice(i + 1)).replace(/(?<=^.{28}).+$/s, '…'),
      })
    })
  const { body } = descriptionOf(place, lang)
  if (body) walk(body)
  return [...found.values()]
}

function groupsOf(world: World, place: Entry, entry: Entry): StagedGroup[] {
  const groups = place.staged?.[entry.id]
  if (!groups?.length) return FIRST
  // The rest is kept, for when it is generic again.
  return isParticular(world, entry) ? groups.slice(0, 1).map(({ count: _, ...g }) => g) : groups
}

/** Which group a link stands for. Until the user says so, it is the first. */
export const groupAt = (groups: StagedGroup[], id: string | undefined): StagedGroup => groups.find((g) => g.id === id) ?? groups[0]

/** The form a group is in. One that was deleted gives way to the first. */
export const formOf = (entry: Entry, group: StagedGroup): Form | undefined => entry.forms?.find((f) => f.id === group.formId) ?? entry.forms?.[0]

export const withGroups = (place: Entry, id: string, groups: StagedGroup[]): Pick<Entry, 'staged'> => ({ staged: { ...place.staged, [id]: groups } })

export const addGroup = (groups: StagedGroup[], more: Omit<StagedGroup, 'id'> = {}): StagedGroup[] => [...groups, { id: String(Math.max(0, ...groups.map((g) => Number(g.id) || 0)) + 1), ...more }]

/** The same description, with one of its links to an entry standing for another group. */
export function assignMention(body: JSONContent, entryId: string, nth: number, group: string): JSONContent {
  let seen = 0
  const walk = (node: JSONContent): JSONContent => {
    if (node.type === 'entryLink' && node.attrs?.id === entryId) return seen++ === nth ? { ...node, attrs: { ...node.attrs, group } } : node
    return node.content ? { ...node, content: node.content.map(walk) } : node
  }
  return walk(body)
}
