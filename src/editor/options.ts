import { getTextBetween, getTextSerializersFromSchema } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'
import { CLASS_IDS, type ClassId } from '../data/taxonomy'
import type { Lang } from '../data/text'
import { searchNames, suggest, type IndexedName, type Suggestion } from '../linking/match'
import type { TypingContext } from './suggestPlugin'

/** Something the dropdown offers. `length` is how much text before the popup's position it replaces. */
export type Option =
  | { kind: 'entry'; suggestion: Suggestion }
  /** Makes something new of a class. */
  | { kind: 'create'; name: string; classId: ClassId; length: number }
  /** Stands for all the classes, while there are also stored names to choose from. */
  | { kind: 'create-any'; name: string; length: number }
  | { kind: 'edit'; command: 'cut' | 'copy' }

/** Words the user has selected to link or to make something of. */
export interface AskedFor {
  name: string
  length: number
  /** Where the words end. */
  cursor: number
}

const LONGEST_NAME = 80
const MOST_WORDS = 5

export const createOptions = (name: string, length: number): Option[] => CLASS_IDS.map((classId) => ({ kind: 'create', name, classId, length }))

/** What to offer while the user types. */
export function optionsWhileTyping({ textBefore, at }: TypingContext, index: IndexedName[], lang: Lang): Option[] {
  if (!at) return suggest(index, textBefore).map((suggestion) => ({ kind: 'entry', suggestion }))
  const found = searchNames(index, at, lang)
  const name = at.query.trim()
  if (!found.length) {
    // Several words with no match means the writer has moved on from the @.
    return name && name.split(/\s+/).length <= MOST_WORDS ? createOptions(name, at.length) : []
  }
  const options: Option[] = found.map((suggestion) => ({ kind: 'entry', suggestion }))
  if (name && !found.some((s) => s.exact)) options.push({ kind: 'create-any', name, length: at.length })
  return options
}

/** What to offer for selected words. The menu stands in for the browser's own, so it can also cut and copy. */
export function optionsForSelection({ name, length }: AskedFor, index: IndexedName[], lang: Lang): Option[] {
  const found = searchNames(index, { query: name, length }, lang, 3)
  return [
    ...found.map((suggestion): Option => ({ kind: 'entry', suggestion })),
    ...createOptions(name, length),
    { kind: 'edit', command: 'cut' },
    { kind: 'edit', command: 'copy' },
  ]
}

/** The selected words, if they could be a name. Spaces around them, which a double-click may select too, are left out. */
export function readSelection({ doc, schema, selection }: EditorState): AskedFor | null {
  const { $from, $to, from, to, empty } = selection
  if (empty || !$from.sameParent($to) || !$from.parent.isTextblock || $from.parent.type.spec.code) return null
  const { content } = selection.content()
  // A link on its own has nothing left to link.
  if (content.firstChild?.childCount === 1 && content.firstChild.firstChild?.type.name === 'entryLink') return null
  const text = getTextBetween(doc, { from, to }, { textSerializers: getTextSerializersFromSchema(schema) })
  const name = text.trim()
  if (!name || name.length > LONGEST_NAME || name.includes('\n')) return null
  const before = text.length - text.trimStart().length
  const after = text.length - text.trimEnd().length
  return { name, length: to - after - (from + before), cursor: to - after }
}
