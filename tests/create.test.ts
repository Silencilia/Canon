import { getSchema, type JSONContent } from '@tiptap/core'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import { describe, expect, it } from 'vitest'
import { lanternCoast } from './lanternCoast'
import type { Repository } from '../src/data/repository'
import { CodexStore } from '../src/data/store'
import { CLASS_IDS } from '../src/data/taxonomy'
import { classOf, isUnwritten } from '../src/data/types'
import { EntryLink } from '../src/editor/entryLink'
import { optionsForSelection, optionsWhileTyping, readSelection, type Option } from '../src/editor/options'
import { readAtQuery } from '../src/linking/match'

const open = () => new CodexStore({ save: async () => {} } as unknown as Repository, lanternCoast())
const store = open()
const typing = (textBefore: string) => optionsWhileTyping({ textBefore, at: readAtQuery(textBefore), cursor: textBefore.length + 1 }, store.index, 'en')
const made = (options: Option[]) => options.flatMap((o) => (o.kind === 'create' ? [[o.name, o.classId, o.length]] : []))

const schema = getSchema([StarterKit.configure({ link: false }), EntryLink.configure({ store, lang: 'en' })])
const text = (words: string): JSONContent => ({ type: 'text', text: words })
const mara: JSONContent = { type: 'entryLink', attrs: { id: 'mara', label: 'Mara', follow: false } }
function select(from: number, to: number, ...paragraphs: JSONContent[][]) {
  const doc = schema.nodeFromJSON({ type: 'doc', content: paragraphs.map((content) => ({ type: 'paragraph', content })) })
  return readSelection(EditorState.create({ doc, selection: TextSelection.create(doc, from, to) }))
}

describe('a new name after @', () => {
  it('can become anything, events included, and replaces the @ too', () => {
    expect(made(typing('met @Captain Rourke'))).toEqual(CLASS_IDS.map((c) => ['Captain Rourke', c, 15]))
    expect(made(typing('遇见了@罗克船长'))[0]).toEqual(['罗克船长', 'character', 5])
  })
  it('offers stored names first, and one way to make something new', () => {
    const kinds = typing('met @Mar').map((o) => o.kind)
    expect(kinds[0]).toBe('entry')
    expect(kinds.filter((k) => k !== 'entry')).toEqual(['create-any'])
  })
  it('does not offer to make what already exists', () => {
    expect(typing('met @Mara Venn').every((o) => o.kind === 'entry')).toBe(true)
  })
  it('makes nothing from ordinary typing, a bare @ or a sentence that went on', () => {
    for (const t of ['met Captain Rourke', 'met @', 'met @Rourke and then they all went home']) expect(made(typing(t))).toEqual([])
  })
})

describe('selected words', () => {
  it('leave out the space that a double-click selects', () => {
    expect(select(5, 12, [text('met Rourke there')])).toEqual({ name: 'Rourke', length: 6, cursor: 11 })
  })
  it('can hold a link among other words, but not be one', () => {
    expect(select(1, 10, [mara, text('’s Revolt')])).toEqual({ name: 'Mara’s Revol', length: 9, cursor: 10 })
    expect(select(1, 2, [mara, text(' left')])).toBeNull()
  })
  it('have to fit in one paragraph and be short enough for a name', () => {
    expect(select(2, 8, [text('one')], [text('two')])).toBeNull()
    expect(select(1, 100, [text('word '.repeat(30))])).toBeNull()
    expect(select(4, 5, [text('one two')])).toBeNull()
    expect(select(3, 3, [text('one two')])).toBeNull()
  })
  it('offer a stored name before anything new', () => {
    const options = optionsForSelection({ name: 'Mara', length: 4, cursor: 5 }, store.index, 'en')
    expect(options[0]).toMatchObject({ kind: 'entry', suggestion: { name: 'Mara', length: 4 } })
    expect(made(options)).toHaveLength(CLASS_IDS.length)
  })
})

describe('something made while writing', () => {
  it('is only a name until something is written about it', () => {
    const store = open()
    const event = store.createEntry('Night of Bells', store.firstType('event'))
    expect(classOf(store.world, event)).toBe('event')
    expect(isUnwritten(event)).toBe(true)
    store.write('entries', event.id, { summary: '钟声之夜。' }, 'zh')
    expect(isUnwritten(store.get(event.id)!)).toBe(false)
  })
  it('goes away in one step, with its link', () => {
    const store = open()
    const before = store.snapshot()
    const entry = store.createEntry('Rourke', store.firstType('character'))
    store.write('entries', 'mara', { body: { type: 'doc', content: [] } })
    store.offerUndo('Created', before)
    store.undoLast()
    expect(store.get(entry.id)).toBeUndefined()
    expect(store.world.entries).toEqual(before.entries)
  })
})
