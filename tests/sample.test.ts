import { describe, expect, it } from 'vitest'
import { formatDate, parseDate } from '../src/data/dates'
import { castOf, continuityIssues, scenesInOrder, timeJump } from '../src/data/derive'
import { sampleWorld } from '../src/data/sample'
import { WORDS } from '../src/data/sampleText'
import { CLASS_IDS } from '../src/data/taxonomy'
import { LANGS, langOf, plainText } from '../src/data/text'
import { classOf } from '../src/data/types'
import { checked } from '../src/data/check'
import { buildIndex, findNames } from '../src/linking/match'

const world = sampleWorld()
const { entries, relations, scenes, calendars } = world
const dates = [
  ...entries.flatMap((e) => [e.start, e.end]),
  ...relations.flatMap((r) => [r.start, r.end].map((m) => (m && 'date' in m ? m.date : undefined))),
  ...scenes.map((s) => s.date),
].filter((d) => d !== undefined)

describe('the sample world', () => {
  it('is whole, with nothing that leads nowhere', () => {
    expect(checked(world)).toEqual({ world, dropped: 0 })
    const links = JSON.stringify(world).matchAll(/"type":"entryLink","attrs":\{"id":"([^"]+)"/g)
    const ids = new Set(entries.map((e) => e.id))
    expect([...links].map((m) => m[1]).filter((id) => !ids.has(id))).toEqual([])
  })
  it('only uses relations between classes that allow them', () => {
    const cls = (id: string) => classOf(world, entries.find((e) => e.id === id)!)!
    const wrong = relations.filter((r) => {
      const type = world.relationTypes.find((x) => x.id === r.typeId)!
      return !type.from.includes(cls(r.from)) || !type.to.includes(cls(r.to))
    })
    expect(wrong).toEqual([])
  })
  it('uses every type of entry, and has more than one language', () => {
    expect(world.types.filter((type) => !entries.some((e) => e.typeId === type.id))).toEqual([])
    expect(CLASS_IDS.filter((c) => !entries.some((e) => classOf(world, e) === c))).toEqual([])
    for (const lang of LANGS) expect(entries.some((e) => e.texts[lang]?.body)).toBe(true)
  })
  it('uses every field', () => {
    const used = <T extends object>(items: T[]) => new Set(items.flatMap((x) => Object.keys(x)))
    expect(used(entries)).toEqual(new Set(['id', 'typeId', 'texts', 'aliases', 'forms', 'folderId', 'order', 'unique', 'generic', 'staged', 'start', 'end', 'involved']))
    expect(used(entries.flatMap((e) => e.forms ?? []))).toEqual(new Set(['id', 'sex', 'age', 'height', 'weight', 'texts']))
    expect(used(relations)).toEqual(new Set(['id', 'from', 'to', 'typeId', 'start', 'end', 'secret']))
    expect(used(scenes)).toEqual(new Set(['id', 'chapterId', 'texts', 'status', 'povId', 'placeId', 'eventIds', 'date']))
    expect(used(calendars)).toEqual(new Set(['id', 'name', 'abbr', 'aliases', 'anchor', 'yearLength', 'months', 'monthDays', 'monthNames', 'note']))
    expect(used(world.folders)).toContain('parentId')
    const [map] = world.maps
    expect(used([map])).toEqual(new Set(['id', 'name', 'frame', 'scale', 'regions', 'places', 'roads', 'ground']))
    expect(used(map.regions)).toEqual(new Set(['id', 'entryId', 'parentId', 'colour', 'capitalId', 'shape']))
    expect(used(map.places)).toEqual(new Set(['id', 'entryId', 'icon', 'x', 'y']))
    expect(used(map.roads.flatMap((r) => r.points))).toContain('placeId')
    expect(new Set(entries.flatMap((e) => e.aliases.map((a) => a.kind)))).toEqual(new Set(['alias', 'former', 'assumed']))
    expect(new Set(scenes.map((s) => s.status))).toEqual(new Set(['Idea', 'Draft', 'Done']))
    expect(new Set(dates.map((d) => d.precision))).toEqual(new Set(['day', 'month', 'year', 'decade', 'century']))
    expect(dates.some((d) => d.approximate) && dates.some((d) => d.year < 0)).toBe(true)
    expect(entries.some((e) => classOf(world, e) === 'event' && !e.start)).toBe(true)
    expect(entries.some((e) => classOf(world, e) === 'artifact' && !e.unique)).toBe(true)
  })
  it('has dates that can be typed the way they are shown', () => {
    for (const d of dates) expect(parseDate(formatDate(d, calendars), calendars)).toEqual(d)
  })
  it('shows a flashback, and one contradiction on purpose', () => {
    const told = scenesInOrder(world, 'line-thaw')
    expect(told.map((_, i) => timeJump(told, i, world)?.back ?? null)).toContain(true)
    expect(scenes.filter((s) => continuityIssues(s, world, 'en').length).map((s) => s.id)).toEqual(['sc-fever'])
    expect(castOf(scenes.find((s) => s.id === 'sc-roof')!, world).map((e) => e.id).sort()).toEqual(['hush', 'ona', 'sabine'])
  })
  it('links every name it mentions, apart from one', () => {
    const index = buildIndex(entries)
    const loose = [...entries, ...scenes].flatMap((item) =>
      LANGS.flatMap((lang) => {
        const own = index.filter((n) => n.entry.id !== item.id)
        const plain: string[] = []
        const walk = (n: any) => (n.type === 'text' ? plain.push(n.text) : n.content?.forEach(walk))
        walk(item.texts[lang]?.body ?? {})
        return plain.flatMap((words) => findNames(own, words)).map((f) => `${item.id} ${lang} ${f.name}`)
      }),
    )
    expect(loose).toEqual(['start en Ilka Moth', 'start zh 伊尔卡·莫斯'])
  })
  it('has each text in its own language, and no words that nothing uses', () => {
    const items = [...entries, ...scenes, ...world.chapters, ...world.storylines]
    for (const item of items) for (const lang of LANGS) {
      const text = item.texts[lang]
      if (text) for (const words of [text.title, text.summary, plainText(text.body)]) if (words) expect(langOf(words)).toBe(lang)
    }
    for (const form of entries.flatMap((e) => e.forms ?? [])) for (const lang of LANGS) for (const words of Object.values(form.texts[lang] ?? {})) expect(langOf(words)).toBe(lang)
    expect(Object.keys(WORDS).sort()).toEqual(items.map((x) => x.id).sort())
  })
})
