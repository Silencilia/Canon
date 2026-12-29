import { describe, expect, it } from 'vitest'
import { boardOf, swapArt } from '../src/data/art'
import { checked } from '../src/data/check'
import { entryText, placeText } from '../src/data/copy'
import type { Repository } from '../src/data/repository'
import { sampleWorld } from '../src/data/sample'
import { addGroup, assignMention, stagedIn, withGroups } from '../src/data/staging'
import { CodexStore } from '../src/data/store'
import { isParticular, withUnique, type World } from '../src/data/types'

const world = sampleWorld()
const find = (id: string, w: World = world) => w.entries.find((e) => e.id === id)!
const shelf = find('shelf')

describe('who is in a place', () => {
  it('comes from the links in its description, in that order', () => {
    const cast = stagedIn(world, shelf, 'character', 'en')
    expect(cast.map((s) => [s.entry.id, s.groups.length, s.mentions.map((m) => m.group)])).toEqual([['cutter', 2, [undefined, '2']], ['greta', 1, [undefined]]])
    expect(cast[0].mentions[0]).toMatchObject({ label: 'cutters', before: 'In front, four ' })
    expect(stagedIn(world, shelf, 'artifact', 'en').map((s) => s.entry.id)).toEqual(['salts'])
  })
  it('has one of anything unique, and keeps the groups for when it is generic again', () => {
    const unique = { ...world, entries: world.entries.map((e) => (e.id === 'cutter' ? { ...e, ...withUnique(world, e, true) } : e)) }
    expect(isParticular(world, find('cutter'))).toBe(false)
    expect(isParticular(unique, find('cutter', unique))).toBe(true)
    expect(stagedIn(unique, shelf, 'character', 'en')[0].groups).toEqual([{ id: '1' }])
    expect(placeText(unique, shelf, 'en', { characters: true, items: false })).not.toContain('Number in this place: 4')
  })
  it('can say which group each link stands for', () => {
    const body = assignMention(shelf.texts.en!.body!, 'cutter', 0, '2')
    const place = { ...shelf, texts: { en: { ...shelf.texts.en!, body } } }
    expect(stagedIn(world, place, 'character', 'en')[0].mentions.map((m) => m.group)).toEqual(['2', '2'])
    expect(withGroups(shelf, 'greta', addGroup([{ id: '1' }], { count: 3 })).staged).toMatchObject({ cutter: [{}, {}], greta: [{ id: '1' }, { id: '2', count: 3 }] })
  })
  it('forgets a character that is deleted', () => {
    const store = new CodexStore({ save: async () => {} } as unknown as Repository, world)
    store.deleteEntry('cutter', 'Deleted.')
    expect(store.get('shelf')!.staged).toBeUndefined()
    store.undoLast()
    expect(store.get('shelf')).toEqual(shelf)
  })
  it('is checked when a file is imported', () => {
    const staged = { cutter: [{ id: '1', count: -2 }, { id: '1' }, { id: '2', count: 'plural', formId: 'cutter-lamp' }], gone: [{ id: '1' }], greta: 'x' }
    const { world: read, dropped } = checked({ ...world, entries: world.entries.map((e) => (e.id === 'shelf' ? { ...e, staged: staged as never } : e)) })
    expect(find('shelf', read).staged).toEqual({ cutter: [{ id: '1' }, { id: '2', count: 'plural', formId: 'cutter-lamp' }] })
    expect(dropped).toBe(1)
  })
})

describe('copied text', () => {
  it('has the whole of a character in one form', () => {
    const casimir = find('casimir')
    const text = entryText(world, casimir, casimir.forms![1], 'en')
    expect(text.startsWith(`# ${casimir.texts.en!.title}\n\n${casimir.texts.en!.summary}\n\nForm: The thawed king\n\n## Description\n\n`)).toBe(true)
    expect(text).toMatch(/\n\n## Features\n\nSex: Male\nAge: 24\n/)
    expect(text).not.toContain('The spare prince')
    // One without forms still has its name, summary and text.
    expect(entryText(world, find('greta'), undefined, 'en')).not.toContain('Features')
  })
  it('has a place with everyone in it, and says who does what', () => {
    expect(placeText(world, shelf, 'en', { characters: true, items: true })).toMatchInlineSnapshot(`
      "# The Ice Shelf

      Kind of place: Location

      The edge of what is left of the winter. It moves north by a quarter of a mile each year.

      ## Description

      A blue wall eighty feet high, loud in the daytime and silent at night. The Fourth Crew works its foot with saws and lamps. On clear mornings you can see a village in it, about two hundred yards back, with a woman at a well.

      ### On a working morning

      - In front, four cutters [1] saw a block free along a chalked line. Meltwater runs over their boots.
      - To the left, more cutters [2] stand on ladders and hold their lamps against the ice, looking for shapes.
      - By the sledge on the right, Greta Holm [3] checks a crate of Warming salts [4] and does not look up.

      They will reach her in the autumn.

      See the descriptions of the involved characters and items below. A number in brackets, such as [1], shows which of them the text means. The numbers are only references and must not appear in the picture.

      ## Characters in this place

      ### [1] Ice cutter

      Number in this place: 4

      Anyone who works the foot of the ice for the Wardens. The pay is good, and most last three winters.

      Form: With a saw

      #### Description

      Cutters wear what keeps out water, not what looks alike, so no two are dressed the same. All of them have a red rag tied to the left arm, to be found by if the wall comes down.

      #### Features

      Main weapon: A two-handed ice saw as long as its owner.

      Apparel: Waxed coat, thick gloves, and boots wrapped in sacking.

      Accessory: A red rag on the left arm.

      ### [2] Ice cutter

      Number in this place: several, no exact number

      Form: With a lamp

      The summary and description are the same as for [1].

      #### Features

      Main weapon: A hooded lamp on a pole.

      Apparel: A short jacket for climbing, and a rope around the waist.

      Accessory: A red rag on the left arm.

      ### [3] Greta Holm

      Number in this place: 1

      Founded the Wardens and has led them ever since. She burned down her own hospital, and nobody has asked the right question about it.

      #### Description

      Greta was a bargeman’s daughter who walked up to the ice with a saw because everybody else was arguing about it. Twenty-six years later she commands four hundred people and still sharpens the saw herself.

      She was married to Emil Rask, the Wardens’ doctor. He died in the fire with ten patients. She says it was a faulty stove.

      It was not a stove. The red fever had woken along with the people who carried it, Emil had caught it, and he asked her to shut the door. She has let the thaw go on for seven years without telling anyone what may be in it.

      > If I tell them, they will stop digging. There are eleven thousand people still in there.

      ## Items in this place

      ### [4] Warming salts

      Number in this place: 1

      Packed around a sleeper’s hands and feet from the third day. Every sawyer smells of them."
    `)
  })
  it('has only the place when that is all that is asked for', () => {
    const text = placeText(world, shelf, 'en', { characters: false, items: false })
    expect(text).toContain('- In front, four cutters saw a block free')
    expect(text).not.toMatch(/\[\d\]|below/)
  })
  it('is in Chinese when that is being written', () => {
    const text = placeText(world, shelf, 'zh', { characters: true, items: false })
    expect(text).toContain('四名凿冰工[1]沿着')
    expect(text).toContain('### [2] 凿冰工\n\n此处数量：多个，数量不限\n\n形态：提灯')
  })
})

it('shows the primary picture of a place first, and trades places', () => {
  const art = { imageId: 'b', art: ['a', 'b', 'c'].map((imageId) => ({ imageId, name: '' })) }
  expect(boardOf(art).map((v) => v.imageId)).toEqual(['b', 'a', 'c'])
  const next = swapArt(art, 'c', 'b')
  expect(next.imageId).toBe('c')
  expect(boardOf(next).map((v) => v.imageId)).toEqual(['c', 'a', 'b'])
})
