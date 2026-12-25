import { describe, expect, it } from 'vitest'
import { lanternCoast } from './lanternCoast'
import { buildIndex, findNames, readAtQuery, searchEntries, searchNames, suggest } from '../src/linking/match'

const index = buildIndex(lanternCoast().entries)
const ids = (text: string) => [...new Set(suggest(index, text).map((s) => s.entry.id))]
const names = (text: string) => suggest(index, text).map((s) => s.name)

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

describe('several names of one entry', () => {
  it('offers each one that fits, closest first', () => {
    expect(names('She saw Mar')).toEqual(['Mara', 'Mara Venn', 'Mara finds the bell'])
    expect(names('She saw Mara')).toEqual(['Mara', 'Mara Venn', 'Mara finds the bell'])
    expect(names('She saw Mara V')).toEqual(['Mara Venn'])
    expect(names('他遇见了玛拉')).toEqual(['玛拉', '玛拉·文恩'])
  })
  it('offers a shorter name that begins later in the text', () => {
    expect(suggest(index, 'and The Drowned Q').map((s) => [s.name, s.length])).toEqual([['The Drowned Queen', 13], ['Drowned Queen', 9]])
  })
  it('offers a name once when it is stored twice', () => {
    const [mara] = lanternCoast().entries.filter((e) => e.id === 'mara')
    const twice = buildIndex([{ ...mara, aliases: [...mara.aliases, { text: 'Mara', kind: 'alias' }] }])
    expect(suggest(twice, 'Mara').map((s) => s.name)).toEqual(['Mara', 'Mara Venn'])
  })
  it('never lets many aliases hide another entry', () => {
    const [mara, tobin] = ['mara', 'tobin'].map((id) => lanternCoast().entries.find((e) => e.id === id)!)
    const aliases = Array.from({ length: 20 }, (_, i) => ({ text: `Mar${i}`, kind: 'alias' as const }))
    const crowded = buildIndex([{ ...mara, aliases }, { ...tobin, aliases: [{ text: 'Marlow the Patient', kind: 'alias' }] }])
    const found = suggest(crowded, 'Mar')
    expect(found).toHaveLength(10)
    expect(found.at(-1)!.entry.id).toBe('tobin')
  })
})

describe('@ search', () => {
  const search = (t: string) => [...new Set(searchNames(index, readAtQuery(t)!, 'en').map((s) => s.entry.id))]
  const wordings = (t: string) => searchNames(index, readAtQuery(t)!, 'en').map((s) => s.name)
  it('offers every name that fits, closest first', () => {
    expect(wordings('ask @mara').slice(0, 2)).toEqual(['Mara', 'Mara Venn'])
    expect(wordings('问@玛拉')).toEqual(['玛拉', '玛拉·文恩'])
  })
  it('offers only main names before anything is typed', () => {
    const all = searchNames(index, readAtQuery('ask @')!, 'en')
    expect(new Set(all.map((s) => s.entry.id)).size).toBe(all.length)
  })
  it('lists each entry once where an entry is being chosen', () => {
    const found = searchEntries(index, 'mara', 'en', 7).map((s) => s.entry.id)
    expect(found[0]).toBe('mara')
    expect(new Set(found).size).toBe(found.length)
  })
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
