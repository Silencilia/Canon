import { describe, expect, it } from 'vitest'
import { sampleWorld } from '../src/data/sample'
import { CodexStore } from '../src/data/store'
import type { Repository } from '../src/data/repository'
import { newTexts } from '../src/data/text'
import { inListOrder } from '../src/data/types'

const open = () => new CodexStore({ save: async () => {} } as unknown as Repository, { ...sampleWorld(), entries: ['d', 'b', 'a', 'c'].map((id) => ({ id, typeId: 'human', texts: newTexts('en', id), aliases: [] })) })
const list = (s: CodexStore, folderId?: string) => s.world.entries.filter((e) => e.folderId === folderId).sort(inListOrder('en')).map((e) => e.id).join('')

describe('the order of entries', () => {
  it('is by name until one is moved', () => {
    const store = open()
    expect(list(store)).toBe('abcd')
    store.placeEntry('d', 'human', undefined, 'b')
    expect(list(store)).toBe('adbc')
    store.placeEntry('a', 'human', undefined)
    expect(list(store)).toBe('dbca')
    store.placeEntry('c', 'human', undefined, 'd')
    expect(list(store)).toBe('cdba')
    store.sortByName('human')
    expect(list(store)).toBe('abcd')
  })
  it('changes only the moved entry once the list has an order', () => {
    const store = open()
    store.placeEntry('d', 'human', undefined, 'a')
    const before = store.world.entries
    store.placeEntry('c', 'human', undefined, 'a')
    expect(store.world.entries.filter((e) => !before.includes(e)).map((e) => e.id)).toEqual(['c'])
  })
  it('survives any number of moves into the same gap', () => {
    const store = open()
    store.placeEntry('d', 'human', undefined, 'a')
    for (let i = 0; i < 200; i++) store.placeEntry(i % 2 ? 'b' : 'c', 'human', undefined, 'a')
    expect(list(store)).toBe('dcba')
    expect(new Set(store.world.entries.map((e) => e.order)).size).toBe(4)
  })
  it('puts new and moved-in entries after the placed ones', () => {
    const store = open()
    store.placeEntry('d', 'human', undefined, 'a')
    store.placeEntry('b', 'human', 'crew')
    expect(list(store)).toBe('dac')
    expect(list(store, 'crew')).toBe('b')
    store.updateEntry('b', { folderId: undefined, order: undefined })
    expect(list(store)).toBe('dacb')
  })
})

describe('the order of types and folders', () => {
  const types = (s: CodexStore) => s.world.types.filter((t) => t.classId === 'character').map((t) => t.id).join()
  it('moves a type among the others', () => {
    const store = open()
    store.placeType('monster', 'human')
    expect(types(store)).toBe('monster,human,deity,other-character')
    store.placeType('monster')
    expect(types(store)).toBe('human,deity,other-character,monster')
  })
  it('moves a folder with everything in it, but never into itself', () => {
    const store = open()
    const outer = store.createFolder('human').id
    const inner = store.createFolder('human', outer).id
    store.updateEntry('a', { folderId: inner })
    const before = store.world
    store.placeFolder(outer, 'human', inner)
    expect(store.world).toBe(before)
    store.placeFolder(outer, 'monster', undefined)
    expect(store.world.folders.filter((f) => f.typeId === 'monster').map((f) => f.id).sort()).toEqual([outer, inner].sort())
    expect(store.get('a')).toMatchObject({ typeId: 'monster', folderId: inner })
    store.placeFolder(inner, 'monster', undefined, outer)
    expect(store.world.folders.filter((f) => f.typeId === 'monster' && !f.parentId).map((f) => f.id)).toEqual([inner, outer])
  })
})
