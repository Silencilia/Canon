import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { formatDate, parseDate, type Calendar } from '../src/data/dates'
import { defaultFamilies, defaultRelationTypes } from '../src/data/relationKinds'
import { CLASSES, defaultTypes } from '../src/data/taxonomy'
import { GROUND_NAMES, PLACE_NAMES } from '../src/ui/AtlasMarks'
import { TOOLS } from '../src/ui/AtlasView'
import { setAppLang, t } from '../src/i18n'
import { BUILT_IN, ZH } from '../src/i18n.zh'

beforeAll(() => void vi.stubGlobal('localStorage', { setItem() {}, getItem: () => null }))
afterEach(() => setAppLang('en'))

const sources = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(`src/${f}`, 'utf8'))

test('everything the app says has a Chinese version', () => {
  const said = sources.flatMap((s) => [...s.matchAll(/(?<![\w.])t\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]))
  const classes = Object.values(CLASSES).flatMap((c) => [c.name, c.singular, c.about, ...c.dates])
  expect(said.length).toBeGreaterThan(300)
  const onMaps = [...TOOLS.map(([, , name]) => name), ...Object.values(GROUND_NAMES), ...Object.values(PLACE_NAMES), 'Brush', 'Bucket', 'Eraser', 'Ocean']
  expect([...new Set([...said, ...classes, ...onMaps])].filter((words) => !(words in ZH))).toEqual([])
})

test('a Chinese version fills in the same things as the English one', () => {
  const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort()
  expect(Object.entries(ZH).filter(([en, zh]) => holes(en).join() !== holes(zh).join())).toEqual([])
})

test('the types and relations a world starts with are known in Chinese', () => {
  const names = [...defaultTypes().map((x) => x.name), ...defaultFamilies().map((f) => f.name), ...defaultRelationTypes().flatMap((r) => [r.forward, r.inverse])]
  expect(names.filter((n) => !(n in BUILT_IN))).toEqual([])
})

test('dates shown in Chinese can be typed back in', () => {
  const calendars: Calendar[] = [
    { id: 'k', name: 'Reckoning of Kings', abbr: 'RK', aliases: ['王历'], yearLength: 1, months: 12 },
    { id: 'm', name: 'Moons', abbr: 'MN', aliases: [], yearLength: 1, months: 2, monthNames: ['霜月', '炎月'] },
    { id: 'l', name: 'Latin', abbr: 'LT', aliases: [], yearLength: 1, months: 2, monthNames: ['Frostmonth', 'Sun'] },
  ]
  setAppLang('zh')
  expect(t('Settings')).toBe('设置')
  const shown: Record<string, string> = {
    '1577-03-14': 'RK 1577年3月14日',
    'c. 1577-03': '约 RK 1577年3月',
    '1577': 'RK 1577年',
    '1570s': 'RK 1570年代',
    '5th century before RK': 'RK 前5世纪',
    'c. 12 before RK': '约 RK 前12年',
    '14 霜月 1577 MN': 'MN 1577年霜月14日',
    '炎月 3 MN': 'MN 3年炎月',
    '14 Frostmonth 1577 LT': 'LT 14 Frostmonth 1577',
  }
  for (const [typed, text] of Object.entries(shown)) {
    const date = parseDate(typed, calendars)!
    expect(formatDate(date, calendars)).toBe(text)
    expect(parseDate(text, calendars)).toEqual(date)
  }
})
