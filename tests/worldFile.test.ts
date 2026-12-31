import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Repository } from '../src/data/repository'
import { sampleWorld } from '../src/data/sample'
import { CodexStore } from '../src/data/store'
import type { World } from '../src/data/types'
import { addSample, exportWorld, importWorld } from '../src/data/worldFile'

beforeAll(() => {
  // Node has no FileReader. This is the one thing the app asks of it.
  vi.stubGlobal('FileReader', class {
    result = ''
    onload = () => {}
    async readAsDataURL(blob: Blob) {
      this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`
      this.onload()
    }
  })
})

/** Entries given concept art, and one of them an avatar as well. */
const PICTURED = ['ona', 'shelf', 'patience']
const AVATAR = 'ona'

/** A place to keep worlds, in memory. It opens with the sample, given a few pictures, unless told otherwise. */
async function open(first?: World) {
  const worlds = new Map<string, World>()
  const images = new Map<string, Blob>()
  const repository = {
    worlds: async () => [...worlds.values()].map(({ id, name }) => ({ id, name })),
    save: async (w: World) => void worlds.set(w.id, w),
    getImage: async (id: string) => images.get(id),
    putImage: async (id: string, image: Blob) => void images.set(id, image),
  } as unknown as Repository
  const store = new CodexStore(repository, first ?? sampleWorld())
  if (!first) {
    const picture = (words: string) => store.addImage(new Blob([words], { type: 'image/png' }))
    for (const id of PICTURED) store.updateEntry(id, { imageId: await picture(id) })
    store.updateEntry(AVATAR, { avatarId: await picture('avatar') })
  }
  await store.flush()
  return { store, worlds, images }
}
const fileOf = (value: unknown) => new Blob([typeof value === 'string' ? value : JSON.stringify(value)])
const withoutIds = (w: World) => ({ ...w, id: '', name: '', entries: w.entries.map((e) => ({ ...e, ...(e.imageId && { imageId: 'some' }), ...(e.avatarId && { avatarId: 'some' }) })) })

describe('a world as a file', () => {
  it('comes back whole for someone else, pictures included', async () => {
    const mine = await open()
    const { file, name, missingImages } = await exportWorld(mine.store)
    expect(missingImages).toBe(0)
    expect(name).toMatch(/^The Long Thaw \d{4}-\d\d-\d\d\.json$/)
    const theirs = await open({ ...sampleWorld(), id: 'theirs', name: 'Theirs' })
    expect(await importWorld(theirs.store, file)).toEqual({ dropped: 0, missingImages: 0 })
    const { world } = theirs.store
    expect(world.name).toBe('The Long Thaw')
    expect(withoutIds(world)).toEqual(withoutIds(mine.store.world))
    for (const id of PICTURED) expect(await theirs.images.get(theirs.store.get(id)!.imageId!)!.text()).toBe(id)
    expect(await theirs.images.get(theirs.store.get(AVATAR)!.avatarId!)!.text()).toBe('avatar')
    expect([...theirs.worlds.keys()]).toContain('theirs')
  })
  it('never replaces a world or a picture that is already here', async () => {
    const { store, worlds, images } = await open()
    const original = store.world
    const { file } = await exportWorld(store)
    store.updateEntry('ona', { aliases: [] })
    await importWorld(store, file)
    expect(store.world.name).toBe('The Long Thaw (2)')
    expect(worlds.get(original.id)!.entries.find((e) => e.id === 'ona')!.aliases).toEqual([])
    expect(images.size).toBe(8)
    await addSample(store)
    expect([...worlds.values()].map((w) => w.name)).toEqual(['The Long Thaw', 'The Long Thaw (2)', 'The Long Thaw (3)'])
  })
  it('carries every version of concept art, and leaves out one whose picture is missing', async () => {
    const mine = await open()
    const [young, old] = await Promise.all(['young', 'old'].map((words) => mine.store.addImage(new Blob([words], { type: 'image/png' }))))
    const art = [{ imageId: young, name: 'Aged 12' }, { imageId: old, name: 'After the war' }]
    mine.store.updateEntry('ona', { imageId: old, art })
    const brought = async () => {
      const theirs = await open({ ...sampleWorld(), id: 'theirs', name: 'Theirs' })
      const { missingImages } = await importWorld(theirs.store, (await exportWorld(mine.store)).file)
      const ona = theirs.store.get('ona')!
      const words = await Promise.all((ona.art ?? []).map(async (v) => [v.name, await theirs.images.get(v.imageId)!.text()]))
      return { missingImages, words, primary: await theirs.images.get(ona.imageId!)!.text() }
    }
    expect(await brought()).toEqual({ missingImages: 0, words: [['Aged 12', 'young'], ['After the war', 'old']], primary: 'old' })
    mine.images.delete(old)
    expect(await brought()).toEqual({ missingImages: 1, words: [['Aged 12', 'young']], primary: 'young' })
  })
  it('says so when a picture is missing', async () => {
    const { store, images } = await open()
    images.clear()
    const { file, missingImages } = await exportWorld(store)
    expect(missingImages).toBe(4)
    expect(await importWorld(store, file)).toEqual({ dropped: 0, missingImages: 4 })
    expect(store.world.entries.some((e) => e.imageId || e.avatarId)).toBe(false)
  })
  it('makes a name that every system allows', async () => {
    const { store } = await open({ ...sampleWorld(), name: 'A/B: "寒冬"?' })
    expect((await exportWorld(store)).name).toMatch(/^A B 寒冬 \d/)
  })
  it('reads a world from an earlier version', async () => {
    const { store } = await open()
    const { world } = JSON.parse(readFileSync(new URL('./world-v3.json', import.meta.url), 'utf8'))
    expect((await importWorld(store, fileOf(world))).dropped).toBe(0)
    expect(store.world.entries).toHaveLength(world.entries.length)
  })
})

describe('a file that is not quite right', () => {
  const entry = (id: string, more = {}) => ({ id, typeId: 'human', texts: { en: { title: id } }, ...more })
  it('fills in what a hand-written file leaves out', async () => {
    const { store } = await open()
    await importWorld(store, fileOf({ version: 4, name: 'Small', entries: [entry('a'), entry('b')], relations: [{ id: 'r', from: 'a', to: 'b', typeId: 'friend' }] }))
    expect(store.world).toMatchObject({ version: 4, name: 'Small', scenes: [], positions: {} })
    expect(store.world.types.length).toBeGreaterThan(5)
    expect(store.get('a')).toEqual({ id: 'a', typeId: 'human', texts: { en: { title: 'a', summary: '', body: null } }, aliases: [] })
  })
  it('keeps the parts of a form that make sense', async () => {
    const { store } = await open()
    const forms = [{ age: 12, sex: 'maybe', height: '140', weight: 35, texts: { en: { title: 'Childhood', apparel: '', hat: 'red' }, fr: { title: 'Enfance' } } }, 'x']
    await importWorld(store, fileOf({ version: 4, entries: [entry('a', { forms }), entry('b', { forms: [] })] }))
    expect(store.get('a')!.forms).toEqual([{ id: expect.any(String), age: '12', weight: 35, texts: { en: { title: 'Childhood' } } }])
    expect(store.get('b')).not.toHaveProperty('forms')
  })
  it('keeps the parts of a map that make sense', async () => {
    const { store } = await open()
    const shape = [[0, 0, 100, 0, 100, 100]]
    const map = {
      id: 'm',
      regions: [{ id: 'r', parentId: 's', entryId: 'gone', shape }, { id: 's', parentId: 'r', colour: 12, capitalId: 'p', shape }],
      places: [{ id: 'p', entryId: 'a', icon: 'castle', x: 1, y: 2 }],
      roads: [{ id: 'one', points: [{ x: 1, y: 1 }] }, { id: 'two', points: [{ x: 1, y: 2, placeId: 'p' }, { x: 9, y: 9, placeId: 'q' }] }],
      ground: { forest: shape, lava: shape },
      scale: { x: 0, y: 0, length: 0, distance: 5 },
    }
    expect((await importWorld(store, fileOf({ version: 4, entries: [entry('a')], maps: [map] }))).dropped).toBe(3)
    expect(store.world.maps).toEqual([{
      id: 'm', name: '', frame: { left: 0, top: 0, width: 1600, height: 1000 },
      regions: [{ id: 'r', shape }, { id: 's', parentId: 'r', capitalId: 'p', shape }],
      places: [{ id: 'p', entryId: 'a', icon: 'area', x: 1, y: 2 }],
      // The first maps had separate roads, which become one network.
      roads: { nodes: [{ id: '1', x: 1, y: 2, placeId: 'p' }, { id: '2', x: 9, y: 9 }], links: [['1', '2']] },
      ground: { forest: shape },
    }])
  })
  it('drops what leads nowhere, and counts it', async () => {
    const { store } = await open()
    const date = { calendarId: 'gone', year: 3, precision: 'year' }
    const file = {
      version: 4,
      types: [{ id: 'human', classId: 'character', name: 'Human' }],
      folders: [{ id: 'x', typeId: 'human', name: 'X', parentId: 'y' }, { id: 'y', typeId: 'human', name: 'Y', parentId: 'x' }],
      entries: [entry('a', { folderId: 'none', start: date }), entry('b')],
      relations: [{ id: 'r', from: 'a', to: 'nobody', typeId: 'friend' }],
      scenes: [{ id: 's', chapterId: 'ch-1', status: '?', povId: 'nobody', eventIds: ['nothing'] }],
    }
    expect((await importWorld(store, fileOf(file))).dropped).toBe(6)
    const { world } = store
    expect(world.relations).toEqual([])
    expect(world.scenes[0]).toEqual({ id: 's', chapterId: 'ch-1', texts: {}, status: 'Idea', eventIds: [] })
    expect(world.folders.filter((f) => f.parentId)).toHaveLength(1)
    expect(new Set(world.types.map((x) => x.classId)).size).toBe(6)
  })
  it.each([
    ['nothing at all', '', 'not a Canon world'],
    ['another kind of file', '{"hello":1}', 'not a Canon world'],
    ['a bare value', 'null', 'not a Canon world'],
    ['an old world with parts missing', { version: 3, entries: [{ id: 'a' }] }, 'not a Canon world'],
    ['a newer world', { version: 5, entries: [] }, 'newer version'],
    ['two entries with one id', { version: 4, entries: [entry('a'), entry('a')] }, 'entries[1]'],
    ['a list that is not one', { version: 4, entries: [], relations: {} }, 'relations'],
    ['a text the editor could not show', { version: 4, entries: [entry('a', { texts: { en: { body: { type: 'doc', content: [{ type: 'script' }] } } } })] }, 'entries[0]'],
    ['a map with half a point', { version: 4, entries: [], maps: [{ id: 'm', ground: { land: [[1, 2, 3, 4, 5, 6, 7]] } }] }, 'maps[0]'],
    ['a scene without a chapter', { version: 4, entries: [], scenes: [{ id: 's', chapterId: 'none' }] }, 'scenes[0]'],
  ])('refuses %s, and changes nothing', async (_, value, message) => {
    const { store, worlds } = await open()
    const before = store.world
    await expect(importWorld(store, fileOf(value))).rejects.toThrow(message)
    expect(store.world).toBe(before)
    expect(worlds.size).toBe(1)
  })
})
