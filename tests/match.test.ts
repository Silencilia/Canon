import { describe, expect, it } from 'vitest'
import { sampleWorld } from '../src/data/sample'
import { buildIndex, findNames, readAtQuery, searchNames, suggest } from '../src/linking/match'

const index = buildIndex(sampleWorld().entries)
const ids = (text: string) => suggest(index, text).map((s) => s.entry.id)

describe('suggest in English', () => {
  it('matches the start of a name at the start of a word', () => {
    const [s] = suggest(index, 'She saw Mar')
    expect(s).toMatchObject({ name: 'Mara', length: 3, exact: false })
    expect(s.entry.id).toBe('mara')
  })
  it('follows a name across several words', () => {
    expect(suggest(index, 'She saw Mara V')[0]).toMatchObject({ name: 'Mara Venn', length: 6 })
    expect(ids('and then the drowned q')).toEqual(['queen'])
  })
  it('does not match inside a word', () => {
    expect(ids('reMara')).toEqual([])
  })
  it('stays quiet for short or common words', () => {
    for (const t of ['Ma', 'mara', 'the', 'The', 'She was free', 'inside', 'He said ']) expect(ids(t)).toEqual([])
  })
  it('accepts lowercase once enough is typed, and ignores accents', () => {
    expect(ids('some tideb')).toContain('tidebinding')
    expect(ids('Ilse Córrow')).toEqual(['ilse'])
  })
  it('matches after more than 60 characters of text', () => {
    expect(ids('word '.repeat(30) + 'Tobin')).toEqual(['tobin'])
  })
})

describe('suggest in Chinese', () => {
  it('matches in the middle of a sentence without spaces', () => {
    expect(suggest(index, '他在港口遇见了玛拉')[0]).toMatchObject({ name: '玛拉', length: 2, exact: true })
  })
  it('puts the exact name first and still offers longer ones', () => {
    expect(ids('他效忠瓦恩')).toEqual(['varn'])
    expect(suggest(index, '他说起守灯').map((s) => s.name)).toEqual(expect.arrayContaining(['守灯会', '守灯人之争']))
  })
  it('needs two characters', () => {
    expect(ids('他说玛')).toEqual([])
  })
  it('matches Chinese directly after English and the reverse', () => {
    expect(ids('Then托宾')).toEqual(['tobin'])
    expect(ids('然后Tobin')).toEqual(['tobin'])
  })
})

describe('@ search', () => {
  const search = (t: string) => searchNames(index, readAtQuery(t)!, 'en').map((s) => s.entry.id)
  it('finds text anywhere in a name', () => {
    expect(search('ask @lamps')).toEqual(expect.arrayContaining(['order', 'blackout']))
    expect(search('问＠卫队')).toEqual(['watch'])
  })
  it('replaces the @ as well', () => {
    expect(readAtQuery('ask @Mar')).toEqual({ query: 'Mar', length: 4 })
  })
  it('ignores email addresses', () => {
    expect(readAtQuery('name@example')).toBeNull()
  })
})

describe('findNames', () => {
  const found = (t: string) => findNames(index, t).map((f) => [f.entry.id, t.slice(f.from, f.to)])
  it('prefers the longest name and does not overlap', () => {
    expect(found('Mara Venn met Mara.')).toEqual([['mara', 'Mara Venn'], ['mara', 'Mara']])
    expect(found('守灯会使用缚潮术')).toEqual([['order', '守灯会'], ['tidebinding', '缚潮术']])
  })
  it('respects English word boundaries', () => {
    expect(found('Maranatha. Mara left.')).toEqual([['mara', 'Mara']])
    expect(found('Mara’s rope')).toEqual([['mara', 'Mara']])
  })
})
