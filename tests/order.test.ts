import { describe, expect, it } from 'vitest'
import { sampleWorld } from '../src/data/sample'
import { CodexStore } from '../src/data/store'
import type { Repository } from '../src/data/repository'
import { inListOrder } from '../src/data/types'

const open = () => new CodexStore({ save: async () => {} } as unknown as Repository, { ...sampleWorld(), entries: ['d', 'b', 'a', 'c'].map((id) => ({ id, typeId: 'human', names: [{ text: id, kind: 'main' as const }], summary: '', body: null })) })
const list = (s: CodexStore, folderId?: string) => s.world.entries.filter((e) => e.folderId === folderId).sort(inListOrder).map((e) => e.id).join('')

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
