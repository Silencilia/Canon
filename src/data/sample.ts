import type { JSONContent } from '@tiptap/core'
import { linkAttrs } from '../editor/entryLink'
import { buildIndex, findNames } from '../linking/match'
import type { Calendar, WorldDate } from './dates'
import { defaultFamilies, defaultRelationTypes } from './relationKinds'
import { sampleMap } from './sampleMap'
import { FORMS, WORDS } from './sampleText'
import { defaultTypes, NOTE } from './taxonomy'
import { LANGS, langOf, newTexts, textIn, withText, type Lang, type Texts } from './text'
import { isNote, type AliasKind, type Chapter, type Entry, type Moment, type Relation, type Scene, type Storyline, type World } from './types'

/**
 * The world a new user starts with. It is small enough to read in one sitting, and uses
 * every class, type and field but the pictures at least once, which a test checks. Its words are in sampleText.ts.
 */

const CALENDARS: Calendar[] = [
  { id: 'crown', name: 'Crown Reckoning', abbr: 'CR', aliases: ['王冠历'], yearLength: 1, months: 12, note: 'Counted from the first crowning at the ford.' },
  { id: 'breath', name: 'Breaths of the Hush', abbr: 'BH', aliases: ['静息历'], anchor: { calendarId: 'crown', year: 312, own: 1 }, yearLength: 7, months: 7, note: 'One breath is seven years. Only the faithful count this way.' },
  { id: 'ice', name: 'Years of Ice', abbr: 'YI', aliases: ['冰历'], anchor: { calendarId: 'crown', year: 312, own: 1 }, yearLength: 1, months: 12, note: 'Kept by the refugees, from the year the winter came.' },
  {
    id: 'thaw',
    name: 'Thaw Count',
    abbr: 'TC',
    aliases: ['融历'],
    anchor: { calendarId: 'ice', year: 301, own: 1 },
    yearLength: 1,
    months: 8,
    monthDays: [45, 45, 45, 46, 46, 46, 46, 46],
    monthNames: ['Dripping', 'Runoff', 'Flood', 'Greening', 'Haze', 'Gathering', 'Rime', 'Dark'],
    note: 'The Wardens’ calendar, from the first running water. Its months are named for what the river does.',
  },
]

const year = (calendarId: string) => (y: number, more: Partial<WorldDate> = {}): WorldDate => ({ calendarId, year: y, precision: 'year', ...more })
const [crown, breath, ice, thaw] = ['crown', 'breath', 'ice', 'thaw'].map(year)
const month = (m: number): Partial<WorldDate> => ({ month: m, precision: 'month' })
const day = (m: number, d: number): Partial<WorldDate> => ({ month: m, day: d, precision: 'day' })
const about = { approximate: true }

const during = (eventId: string): Moment => ({ eventId })
const on = (date: WorldDate): Moment => ({ date })

type Extra = string | [string, AliasKind]

function relations(rows: [from: string, typeId: string, to: string, more?: Partial<Relation>][]): Relation[] {
  return rows.map(([from, typeId, to, more]) => ({ id: `${from}-${typeId}-${to}`, from, typeId, to, ...more }))
}

/** Where everything sits on the relations map. */
const PLACES: Record<string, [x: number, y: number]> = {
  almanac: [-69, 70], bracken: [169, 145], casimir: [-32, -132], claimants: [-109, -66],
  crew: [-365, 11], dorrit: [-9, -29], emil: [-312, 241], greta: [-292, 115],
  hallin: [215, -34], hush: [-47, 318], ilka: [-225, -268], keepers: [-24, 212],
  ona: [-326, -92], patience: [135, -100], pell: [-259, -23], sabine: [-116, -238],
  saw: [56, 59], towns: [-480, -128], tuppence: [169, -223], wardens: [-385, 181],
}

/** Reads the marks described in sampleText.ts. `named` turns the names in plain words into links. */
function toBody(source: string, link: (id: string, label: string) => JSONContent, named: (words: string) => JSONContent[]): JSONContent {
  const inline = (line: string, marks?: { type: string }[]): JSONContent[] =>
    line.split(/(\[[^\]]*\]\(\w[\w-]*(?:#\w+)?\)|\*\*.+?\*\*|\*.+?\*)/).flatMap((part) => {
      if (!part) return []
      const linked = /^\[(.*)\]\((.+)\)$/.exec(part)
      if (linked) {
        const [id, group] = linked[2].split('#')
        const node = link(id, linked[1])
        return [group ? { ...node, attrs: { ...node.attrs, group } } : node]
      }
      const strong = /^\*\*(.+)\*\*$/.exec(part)
      if (strong) return inline(strong[1], [{ type: 'bold' }])
      const italic = /^\*(.+)\*$/.exec(part)
      if (italic) return inline(italic[1], [{ type: 'italic' }])
      return named(part).map((node) => (marks && node.type === 'text' ? { ...node, marks } : node))
    })
  const paragraph = (line: string): JSONContent => ({ type: 'paragraph', content: inline(line) })
  return {
    type: 'doc',
    content: source.split('\n\n').map((block) => {
      if (block.startsWith('# ')) return { type: 'heading', attrs: { level: 2 }, content: inline(block.slice(2)) }
      if (block.startsWith('> ')) return { type: 'blockquote', content: [paragraph(block.slice(2))] }
      if (block.startsWith('- ')) return { type: 'bulletList', content: block.split('\n').map((line) => ({ type: 'listItem', content: [paragraph(line.slice(2))] })) }
      return paragraph(block)
    }),
  }
}

export function sampleWorld(): World {
  const titles = (id: string): Texts => Object.fromEntries(LANGS.flatMap((l) => {
    const words = WORDS[id][l]
    return words ? [[l, { title: words.title, summary: words.summary ?? '', body: null }]] : []
  }))
  const entry = (id: string, typeId: string, names: Extra[] = [], more: Partial<Entry> = {}): Entry => ({
    id,
    typeId,
    texts: titles(id),
    aliases: names.map((n) => (typeof n === 'string' ? { text: n, kind: 'alias' as const } : { text: n[0], kind: n[1] })),
    ...more,
  })
  const event = (id: string, typeId: string, involved: string[], start?: WorldDate, end?: WorldDate): Entry =>
    entry(id, typeId, [], { involved, ...(start && { start }), ...(end && { end }) })

  const entries: Entry[] = [
    entry('start', NOTE),

    entry('ona', 'human', ['Ona', '欧娜'], { start: crown(312, month(7)), folderId: 'crew-people', order: 0 }),
    entry('pell', 'human', ['Pell', '佩尔', ['Pelham Moth', 'former']], { start: ice(297), folderId: 'crew-people', order: 1 }),
    entry('greta', 'human', ['Greta', 'Holm', '格蕾塔'], { start: ice(268), folderId: 'warden-people' }),
    entry('emil', 'human', ['Emil', 'Doctor Rask', '埃米尔'], { start: ice(262), end: thaw(19, day(8, 12)), folderId: 'warden-people' }),
    entry('ilka', 'human', ['Ilka', '伊尔卡', ['The Notary', 'assumed'], ['公证人', 'assumed']], { start: ice(290) }),
    entry('sabine', 'human', ['Sabine', '萨宾'], { start: crown(271, about) }),
    entry('casimir', 'returned', ['Casimir', '卡西米尔'], { start: crown(288), forms: FORMS.casimir }),
    entry('dorrit', 'returned', ['Dorrit', '多丽特'], { start: crown(274) }),
    entry('cutter', 'human', ['Cutters'], { generic: true, forms: FORMS.cutter, folderId: 'warden-people' }),
    entry('hush', 'deity', ['Hush']),
    entry('bracken', 'monster', ['The king’s hound', '国王的猎犬'], { start: crown(306, about) }),
    entry('tuppence', 'other-character', [], { start: crown(309) }),

    entry('askeford', 'city', [], { start: crown(-300, { precision: 'century' }) }),
    entry('drying', 'building', ['Drying House'], { start: thaw(3) }),
    entry('orrery', 'building', [], { start: crown(201, { precision: 'decade' }) }),
    entry('shelf', 'location', [], { staged: { cutter: [{ id: '1', count: 4 }, { id: '2', formId: 'cutter-lamp', count: 'plural' }] } }),

    entry('wardens', 'organization', ['Thaw Wardens', 'Wardens'], { start: thaw(3) }),
    entry('crew', 'organization', ['Fourth Crew'], { start: thaw(14) }),
    entry('towns', 'nation', ['Free Towns'], { start: crown(311, { precision: 'decade' }) }),
    entry('hallin', 'nation', ['Kingdom of Hallin', 'Hallin', '哈林'], { start: crown(1), end: crown(312, day(8, 31)) }),
    entry('claimants', 'faction', ['Claimants'], { start: thaw(10) }),
    entry('keepers', 'faction', ['Lamp-Quenchers'], { start: thaw(6, about) }),

    entry('almanac', 'item', ['Last Almanac'], { unique: true, start: crown(296), end: crown(312, day(8, 31)) }),
    entry('salts', 'item', ['暖盐']),
    entry('saw', 'equipment', [], { unique: true, start: thaw(18) }),
    entry('patience', 'mech', [['Timber Walker Nine', 'former']], { unique: true, start: ice(288, about) }),

    entry('right', 'concept', ['Right of Return'], { start: thaw(8) }),
    entry('fever', 'concept', ['Red fever']),
    entry('waking-method', 'technology', ['Slow waking'], { start: thaw(4) }),
    entry('stillness', 'religion', ['Stillness'], { start: breath(4) }),

    event('ford', 'founding', ['askeford'], crown(-300, { precision: 'century' })),
    event('crowning', 'founding', ['hallin', 'askeford'], crown(1)),
    event('plague', 'disaster', ['hallin', 'fever'], crown(310, month(6)), crown(312, day(8, 31))),
    event('bargain', 'other-event', ['sabine', 'hush', 'ona', 'casimir', 'tuppence', 'orrery'], crown(312, day(8, 31))),
    event('winter', 'disaster', ['hush', 'hallin', 'askeford'], crown(312, day(8, 31)), ice(300)),
    event('stillness-founded', 'founding', ['stillness', 'towns'], breath(4)),
    event('drip', 'discovery', ['shelf'], thaw(1, month(1))),
    event('infant', 'discovery', ['ona', 'greta', 'askeford'], thaw(2, month(3))),
    event('wardens-founded', 'founding', ['wardens', 'greta', 'emil', 'drying'], thaw(3)),
    event('right-signed', 'founding', ['right', 'towns', 'wardens'], thaw(8)),
    event('fire', 'conflict', ['emil', 'greta', 'drying', 'fever'], thaw(19, day(8, 12))),
    event('waking', 'discovery', ['casimir', 'ona', 'tuppence', 'drying'], thaw(26, day(2, 3))),
    event('jackdaw', 'discovery', ['tuppence', 'ona', 'casimir'], thaw(26, day(2, 19))),
    event('claim', 'conflict', ['claimants', 'dorrit', 'casimir', 'towns', 'askeford', 'right'], thaw(26, month(4)), thaw(26, month(6))),
    event('second', 'other-event', ['hush']),
  ]

  const storylines: Storyline[] = ['line-thaw', 'line-summer'].map((id) => ({ id, texts: titles(id) }))
  const chapters: Chapter[] = [['ch-name', 'line-thaw'], ['ch-stove', 'line-thaw'], ['ch-roof', 'line-summer']].map(([id, storylineId]) => ({ id, storylineId, texts: titles(id) }))
  const scene = (id: string, chapterId: string, more: Omit<Scene, 'id' | 'chapterId' | 'texts'>): Scene => ({ id, chapterId, texts: titles(id), ...more })
  const scenes = [
    scene('sc-ninth', 'ch-name', { status: 'Done', povId: 'ona', placeId: 'drying', eventIds: ['waking'] }),
    scene('sc-jackdaw', 'ch-name', { status: 'Draft', povId: 'casimir', placeId: 'drying', eventIds: ['jackdaw'] }),
    scene('sc-papers', 'ch-name', { status: 'Idea', povId: 'ilka', placeId: 'askeford', eventIds: [], date: thaw(26, day(3, 20)) }),
    scene('sc-key', 'ch-stove', { status: 'Idea', povId: 'greta', placeId: 'drying', eventIds: ['fire'] }),
    scene('sc-fever', 'ch-stove', { status: 'Idea', povId: 'ona', placeId: 'drying', eventIds: [], date: thaw(26, month(5)) }),
    scene('sc-roof', 'ch-roof', { status: 'Draft', povId: 'sabine', placeId: 'orrery', eventIds: ['bargain'] }),
  ]

  // The texts link to entries, so they are written once every entry has its names.
  const byId = new Map(entries.map((e) => [e.id, e]))
  const index = buildIndex(entries)
  for (const item of [...entries, ...scenes]) {
    for (const lang of LANGS) {
      const source = WORDS[item.id][lang]?.body
      if (!source) continue
      const link = (id: string, label: string): JSONContent => {
        const { title } = textIn(byId.get(id)!, lang)
        return { type: 'entryLink', attrs: linkAttrs(title, id, label || title) }
      }
      const others = index.filter((n) => n.entry.id !== item.id && langOf(n.text) === lang)
      const named = (words: string): JSONContent[] => {
        const nodes: JSONContent[] = []
        let at = 0
        // The first page leaves a name unlinked, to show how Canon finds it.
        for (const { entry, from, to } of item.id === 'start' ? [] : findNames(others, words)) {
          if (from > at) nodes.push({ type: 'text', text: words.slice(at, from) })
          nodes.push(link(entry.id, words.slice(from, to)))
          at = to
        }
        return at < words.length ? [...nodes, { type: 'text', text: words.slice(at) }] : nodes
      }
      item.texts[lang]!.body = toBody(source, link, named)
    }
  }

  return {
    version: 4,
    id: crypto.randomUUID(),
    name: 'The Long Thaw',
    calendars: CALENDARS,
    types: defaultTypes().flatMap((type) => (type.id === 'human' ? [type, { id: 'returned', classId: 'character' as const, name: 'Returned' }] : [type])),
    relationFamilies: defaultFamilies().flatMap((f) => (f.id === 'other' ? [{ id: 'ice', name: 'The ice', colour: 7 }, f] : [f])),
    relationTypes: [
      ...defaultRelationTypes(),
      { id: 'freed', familyId: 'ice', forward: 'cut out of the ice by', inverse: 'cut out of the ice', from: ['character', 'artifact'], to: ['character', 'group'] },
    ],
    entries,
    folders: [
      { id: 'warden-people', typeId: 'human', name: 'Wardens' },
      { id: 'crew-people', typeId: 'human', name: 'Fourth Crew', parentId: 'warden-people' },
    ],
    relations: relations([
      ['ona', 'friend', 'pell'],
      ['ona', 'child', 'sabine', { secret: true }],
      ['ona', 'apprentice', 'greta', { start: on(thaw(17)) }],
      ['ona', 'freed', 'greta', { start: during('infant'), secret: true }],
      ['ona', 'member', 'crew', { start: on(thaw(20)) }],
      ['ona', 'owns', 'saw', { start: during('fire') }],
      ['pell', 'member', 'crew', { start: on(thaw(16)) }],
      ['pell', 'controls', 'patience'],
      ['pell', 'sibling', 'ilka', { secret: true }],
      ['greta', 'leads', 'wardens', { start: during('wardens-founded') }],
      ['greta', 'spouse', 'emil', { start: on(thaw(6)), end: during('fire') }],
      ['greta', 'betrayed', 'wardens', { start: during('fire'), secret: true }],
      ['emil', 'member', 'wardens', { start: during('wardens-founded'), end: during('fire') }],
      ['emil', 'made', 'waking-method'],
      ['ilka', 'ally', 'dorrit', { start: on(thaw(24, about)) }],
      ['sabine', 'made', 'almanac'],
      ['sabine', 'friend', 'tuppence'],
      ['sabine', 'betrayed', 'hallin', { start: during('bargain'), secret: true }],
      ['casimir', 'heir', 'hallin'],
      ['casimir', 'admires', 'sabine'],
      ['casimir', 'freed', 'ona', { start: during('waking') }],
      ['casimir', 'member', 'claimants', { start: during('claim') }],
      ['dorrit', 'leads', 'claimants', { start: on(thaw(10)) }],
      ['dorrit', 'rival', 'casimir', { start: during('claim') }],
      ['bracken', 'serves', 'casimir', { end: during('bargain') }],
      ['bracken', 'serves', 'hush', { start: during('bargain') }],
      ['keepers', 'serves', 'hush'],
      ['keepers', 'follows', 'stillness'],
      ['keepers', 'enemy', 'wardens'],
      ['crew', 'part', 'wardens'],
      ['wardens', 'ally', 'towns'],
      ['wardens', 'practises', 'waking-method'],
      ['wardens', 'owns', 'drying'],
      ['claimants', 'follows', 'right'],
      ['claimants', 'enemy', 'towns', { start: during('claim') }],
      ['hallin', 'controls', 'askeford', { end: during('bargain') }],
      ['towns', 'controls', 'askeford', { start: on(thaw(5)) }],
      ['drying', 'located', 'askeford'],
      ['almanac', 'located', 'orrery'],
    ]),
    storylines,
    chapters,
    scenes,
    positions: Object.fromEntries(Object.entries(PLACES).map(([id, [x, y]]) => [id, { x, y }])),
    maps: [sampleMap()],
  }
}

export const chapterName = (n: number, lang: Lang) => (lang === 'zh' ? `第${n}章` : `Chapter ${n}`)

/** What the free writing page is called until the user renames it. It starts out named in both languages. */
export const outlineTexts = (texts: Texts = {}): Texts => withText(withText(texts, 'en', { title: 'Outline' }), 'zh', { title: '大纲' })

const OLD_NAMES = ['Scratch page', '草稿页']

/** Calls the free writing page by its present name, unless the user has given it one of their own in any language. */
export function withOutline(world: World): World {
  const old = (e: Entry) => {
    const titles = LANGS.map((lang) => textIn(e, lang).title.trim()).filter(Boolean)
    return isNote(e) && titles.length > 0 && titles.every((title) => OLD_NAMES.includes(title))
  }
  return world.entries.some(old) ? { ...world, entries: world.entries.map((e) => (old(e) ? { ...e, texts: outlineTexts(e.texts) } : e)) } : world
}

/** A new world with nothing in it but the usual types. */
export function blankWorld(name: string, lang: Lang = 'en'): World {
  return {
    version: 4,
    id: crypto.randomUUID(),
    name,
    calendars: [{ id: 'main', name: 'Common Calendar', abbr: 'CC', aliases: [], yearLength: 1, months: 12 }],
    types: defaultTypes(),
    relationFamilies: defaultFamilies(),
    relationTypes: defaultRelationTypes(),
    entries: [{ id: 'outline', typeId: NOTE, texts: outlineTexts(), aliases: [] }],
    folders: [],
    relations: [],
    storylines: [{ id: 'main', texts: newTexts(lang, lang === 'zh' ? '主线' : 'Main story') }],
    chapters: [{ id: 'ch-1', storylineId: 'main', texts: newTexts(lang, chapterName(1, lang)) }],
    scenes: [],
    positions: {},
    maps: [],
  }
}
