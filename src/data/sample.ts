import { linkAttrs } from '../editor/entryLink'
import type { Calendar, WorldDate } from './dates'
import { defaultFamilies, defaultRelationTypes } from './relationKinds'
import { defaultTypes, NOTE } from './taxonomy'
import { newTexts, type Lang } from './text'
import { mainName, type AliasKind, type Entry, type Moment, type Relation, type World } from './types'

type Extra = string | [string, AliasKind]

function entry(id: string, typeId: string, main: string, extra: Extra[], summary: string): Entry {
  return {
    id,
    typeId,
    texts: { en: { title: main, summary, body: null } },
    aliases: extra.map((n) => (typeof n === 'string' ? { text: n, kind: 'alias' as const } : { text: n[0], kind: n[1] })),
  }
}

const CALENDARS: Calendar[] = [
  { id: 'kings', name: 'Reckoning of Kings', abbr: 'RK', aliases: ['王历'], yearLength: 1, months: 12 },
  { id: 'lamps', name: 'Lamp Years', abbr: 'LY', aliases: ['灯历'], anchor: { calendarId: 'kings', year: 413, own: 1 }, yearLength: 1, months: 12, note: 'Counted from the night the First Lantern was lit.' },
]
const kings = (year: number, more: Partial<WorldDate> = {}): WorldDate => ({ calendarId: 'kings', year, precision: 'year', ...more })
const lamps = (year: number, more: Partial<WorldDate> = {}): WorldDate => ({ ...kings(year, more), calendarId: 'lamps' })

function event(id: string, typeId: string, main: string, chinese: string[], start: WorldDate | undefined, involved: string[], summary: string, end?: WorldDate): Entry {
  return { ...entry(id, typeId, main, chinese, summary), involved, ...(start && { start }), ...(end && { end }) }
}

const during = (eventId: string): Moment => ({ eventId })

function relations(rows: [from: string, typeId: string, to: string, more?: Partial<Relation>][]): Relation[] {
  return rows.map(([from, typeId, to, more]) => ({ id: `${from}-${typeId}-${to}`, from, typeId, to, ...more }))
}

/** A small made-up coast that shows what each part of the app does. */
export function sampleWorld(): World {
  const entries: Entry[] = [
    entry('scratch', NOTE, 'Scratch page', [], ''),
    { ...entry('mara', 'human', 'Mara Venn', ['Mara', '玛拉·文恩', '玛拉'], 'A salvage diver who hears the bell under the reef.'), start: lamps(61), folderId: 'crew' },
    { ...entry('tobin', 'human', 'Tobin Reed', ['Tobin', '托宾·里德', '托宾', ['Pip', 'former']], 'Mara’s oldest friend, now a keeper in the Order.'), start: lamps(60), folderId: 'crew' },
    { ...entry('ilse', 'human', 'Ilse Corrow', ['Ilse', '伊尔莎·科罗', '伊尔莎', ['The Grey Pilot', 'assumed']], 'Smuggler, pilot, and Mara’s unwilling teacher.'), start: lamps(38), folderId: 'crew' },
    { ...entry('holt', 'human', 'Captain Dray Holt', ['Dray Holt', 'Holt', '霍尔特船长'], 'Commands the Harbour Watch and owes the League a favour.'), start: lamps(35) },
    { ...entry('sefa', 'human', 'Sefa the First Keeper', ['Sefa', '首任守灯人瑟法', '瑟法'], 'Lit the First Lantern and founded the Order.'), start: kings(380, { approximate: true }), end: lamps(41) },
    entry('queen', 'deity', 'The Drowned Queen', ['Drowned Queen', '溺亡女王'], 'Sleeps under the reef. The sea rises when she turns over.'),
    entry('saltmaw', 'monster', 'Saltmaw', ['盐颚'], 'An eel the length of a street that follows ships without lamps.'),
    entry('ellory', 'city', 'Port Ellory', ['Ellory', '埃洛里港'], 'A harbour city built on the roofs of an older one.'),
    entry('lamphouse', 'building', 'The Lamp House', ['Lamp House', '灯塔'], 'Seat of the Order, and the tallest building on the coast.'),
    entry('reef', 'location', 'The Glass Reef', ['Glass Reef', '琉璃礁'], 'Clear as a window at low tide.'),
    { ...entry('order', 'organization', 'The Order of Lamps', ['Order of Lamps', '守灯会'], 'Keeps the coast lit, and keeps its reasons quiet.'), start: lamps(1) },
    entry('watch', 'organization', 'The Harbour Watch', ['Harbour Watch', '港口卫队'], 'Polices the docks of Port Ellory.'),
    { ...entry('league', 'faction', 'The Ellory League', ['Ellory League', '埃洛里同盟'], 'Merchant houses that govern the city between them.'), start: lamps(20) },
    entry('varn', 'nation', 'The Kingdom of Varn', ['Varn', '瓦恩王国', '瓦恩'], 'Claims the whole coast on every map it prints.'),
    { ...entry('lantern', 'item', 'The First Lantern', ['First Lantern', '初代灯'], 'Its flame has never been seen to flicker.'), unique: true, start: kings(413) },
    { ...entry('compass', 'equipment', 'The Storm Compass', ['Storm Compass', '风暴罗盘'], 'Points to the nearest thing that wants you dead.'), unique: true },
    entry('reef-salt', 'item', 'Reef salt', ['礁盐'], 'Burned in every lamp on the coast.'),
    entry('tidebinding', 'technology', 'Tidebinding', ['缚潮术'], 'Holding water still with light, for as long as the lamp lasts.'),
    entry('undertow', 'concept', 'The Undertow', ['Undertow', '暗流'], 'What the drowned call the pull they feel toward the reef.'),
    entry('drowned-faith', 'religion', 'The Drowned Faith', ['Drowned Faith', '溺者信仰'], 'Holds that the Queen should be woken.'),
    event('old-coast', 'other-event', 'Reign of the coast kings', ['海岸诸王时代'], kings(1, { precision: 'century' }), ['varn'], 'A line of kings rules from the city now under the water.', kings(301, { precision: 'century' })),
    event('flood', 'disaster', 'The Great Flood', ['Great Flood', '大洪水'], kings(412), ['queen', 'varn', 'ellory'], 'The sea takes the old city in one night.'),
    event('first-light', 'founding', 'The lighting of the First Lantern', ['初灯之夜'], kings(413), ['sefa', 'lantern', 'order'], 'The water stops at the edge of the light.'),
    event('charter', 'founding', 'The Ellory Charter', ['Ellory Charter', '埃洛里宪章'], lamps(20), ['league', 'varn', 'ellory'], 'The merchant houses buy the city from its king.'),
    event('schism', 'conflict', 'The Keepers’ Quarrel', ['Keepers’ Quarrel', '守灯人之争'], lamps(52), ['order', 'ilse'], 'The Order argues over what the lamps are for. Those who lose leave.', lamps(58)),
    event('bell', 'discovery', 'Mara finds the bell', ['钟声'], lamps(81), ['mara', 'compass', 'reef'], 'She brings up a compass, and something answers.'),
    event('theft', 'conflict', 'Theft of the First Lantern', ['初代灯失窃案'], lamps(83, { month: 9, precision: 'month' }), ['lantern', 'mara', 'ilse', 'tobin', 'order'], 'It is gone for one night. The harbour rises by a hand.'),
    event('blackout', 'conflict', 'The Night Without Lamps', ['无灯之夜'], lamps(84, { month: 11, day: 2, precision: 'day' }), ['mara', 'holt', 'watch', 'order', 'saltmaw'], 'Every lamp in the harbour goes out at once.'),
    event('waking', 'disaster', 'The waking', ['女王苏醒'], undefined, ['queen', 'mara'], 'Not dated yet, because it has not been decided.'),
  ]

  // One entry in both languages. The rest are English only, so their Chinese side shows hints.
  const mara = entries.find((e) => e.id === 'mara')!
  mara.texts.zh = { title: '玛拉·文恩', summary: '听得见礁石下钟声的打捞潜水员。', body: null }
  mara.aliases = mara.aliases.filter((a) => a.text !== '玛拉·文恩')

  const link = (id: string, label?: string) => {
    const name = mainName(entries.find((e) => e.id === id)!, 'en')
    return { type: 'entryLink', attrs: linkAttrs(name, id, label ?? name) }
  }
  const text = (...parts: (string | ReturnType<typeof link>)[]) => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: parts.map((p) => (typeof p === 'string' ? { type: 'text', text: p } : p)) }],
  })

  return {
    version: 4,
    id: crypto.randomUUID(),
    name: 'The Lantern Coast',
    calendars: CALENDARS,
    types: defaultTypes(),
    relationFamilies: defaultFamilies(),
    relationTypes: defaultRelationTypes(),
    entries,
    folders: [{ id: 'crew', typeId: 'human', name: 'Mara’s crew' }],
    relations: relations([
      ['mara', 'friend', 'tobin'],
      ['mara', 'apprentice', 'ilse', { start: during('bell') }],
      ['mara', 'vessel', 'queen', { start: during('bell'), secret: true }],
      ['mara', 'enemy', 'holt', { start: during('blackout') }],
      ['mara', 'owns', 'compass', { start: during('bell') }],
      ['tobin', 'member', 'order'],
      ['tobin', 'admires', 'ilse'],
      ['ilse', 'member', 'order', { end: during('schism') }],
      ['ilse', 'child', 'sefa', { secret: true }],
      ['sefa', 'leads', 'order', { end: { date: lamps(41) } }],
      ['sefa', 'made', 'lantern'],
      ['order', 'owns', 'lantern'],
      ['order', 'protects', 'ellory'],
      ['order', 'practises', 'tidebinding'],
      ['order', 'rival', 'league'],
      ['holt', 'leads', 'watch'],
      ['watch', 'part', 'league'],
      ['league', 'controls', 'ellory', { start: during('charter') }],
      ['varn', 'enemy', 'league', { start: during('charter') }],
      ['lamphouse', 'located', 'ellory'],
      ['saltmaw', 'serves', 'queen'],
    ]),
    storylines: [{ id: 'main', texts: newTexts('en', 'Main story') }],
    chapters: [{ id: 'ch-1', storylineId: 'main', texts: newTexts('en', 'Sample chapter') }],
    scenes: [
      {
        id: 'sc-dark',
        chapterId: 'ch-1',
        status: 'Draft',
        povId: 'mara',
        placeId: 'ellory',
        eventIds: ['blackout'],
        texts: { en: { title: 'The harbour goes dark', summary: '', body: text(link('holt', 'Holt'), ' counts the lamps going out along the quay. ', link('mara', 'Mara'), ' is counting too, but from the other end, and she already knows the last number.') } },
      },
      {
        id: 'sc-bell',
        chapterId: 'ch-1',
        status: 'Idea',
        povId: 'mara',
        placeId: 'reef',
        eventIds: ['bell'],
        texts: { en: { title: 'What rang under the reef', summary: '', body: text('A flashback. ', link('ilse', 'Ilse'), ' holds the rope. It goes slack, and then it is pulled.') } },
      },
    ],
    positions: {},
  }
}

export const chapterName = (n: number, lang: Lang) => (lang === 'zh' ? `第${n}章` : `Chapter ${n}`)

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
    entries: [{ id: 'scratch', typeId: NOTE, texts: newTexts(lang, lang === 'zh' ? '草稿页' : 'Scratch page'), aliases: [] }],
    folders: [],
    relations: [],
    storylines: [{ id: 'main', texts: newTexts(lang, lang === 'zh' ? '主线' : 'Main story') }],
    chapters: [{ id: 'ch-1', storylineId: 'main', texts: newTexts(lang, chapterName(1, lang)) }],
    scenes: [],
    positions: {},
  }
}
