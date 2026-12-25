import { appLang, t } from '../i18n'

/**
 * Dates in the world's own calendars, written as precisely as they are known.
 * Every date maps to a range on one shared axis, so calendars can be compared.
 */

export interface Calendar {
  id: string
  name: string
  abbr: string
  /** Other ways this calendar is written, accepted when typing a date. */
  aliases: string[]
  /** How this calendar lines up with another: its year `own` is their year `year`. The main calendar has none. */
  anchor?: { calendarId: string; year: number; own: number }
  /** How long its year is, measured in years of the main calendar. Normally 1. */
  yearLength: number
  /** Months in a year. */
  months: number
  /** Days in each month. Without it, twelve months have the usual lengths and any others 30 days. */
  monthDays?: number[]
  /** Without them, months are written as numbers. */
  monthNames?: string[]
  note?: string
}

export type Precision = 'day' | 'month' | 'year' | 'decade' | 'century'

export interface WorldDate {
  calendarId: string
  /** First year of the period. Negative years come before year 1. There is no year 0. */
  year: number
  month?: number
  day?: number
  precision: Precision
  approximate?: boolean
}

/** Half-open: from is included, to is not. */
export interface AxisRange {
  from: number
  to: number
}

const YEARS: Record<Exclude<Precision, 'day' | 'month'>, number> = { year: 1, decade: 10, century: 100 }

/** Years since the start of year 1. There is no year 0, so -1 is the year just before. */
const elapsed = (year: number) => (year > 0 ? year - 1 : year)
const yearAfter = (years: number) => (years >= 0 ? Math.floor(years) + 1 : Math.floor(years))

const resolved = new WeakMap<Calendar[], Map<string, number>>()

/** Where year 1 of each calendar begins on the shared axis, following each one's link to another. */
export function epochs(calendars: Calendar[]): Map<string, number> {
  const known = resolved.get(calendars)
  if (known) return known
  const found = new Map<string, number>()
  const visit = (cal: Calendar, seen: string[]): number => {
    const done = found.get(cal.id)
    if (done !== undefined) return done
    const base = cal.anchor && !seen.includes(cal.id) ? calendars.find((c) => c.id === cal.anchor!.calendarId) : undefined
    const epoch = base ? visit(base, [...seen, cal.id]) + elapsed(cal.anchor!.year) * base.yearLength - elapsed(cal.anchor!.own) * cal.yearLength : 1
    found.set(cal.id, epoch)
    return epoch
  }
  calendars.forEach((c) => visit(c, []))
  resolved.set(calendars, found)
  return found
}

const pick = (calendars: Calendar[], id: string) => calendars.find((c) => c.id === id) ?? calendars[0]

const USUAL = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** The length of each month, in days. Every year of a calendar is alike, so there are no leap days. */
export function daysOf(cal: Calendar): number[] {
  if (cal.monthDays?.length === cal.months) return cal.monthDays
  return cal.months === 12 ? USUAL : new Array<number>(cal.months).fill(30)
}

const total = (days: number[]) => days.reduce((a, b) => a + b, 0)
/** How far into its year a day begins, from 0 to 1. Months and days count from 1. */
const throughYear = (days: number[], month: number, day = 1) => (total(days.slice(0, month - 1)) + day - 1) / total(days)

export function toAxis(date: WorldDate, calendars: Calendar[]): AxisRange {
  const cal = pick(calendars, date.calendarId)
  const start = epochs(calendars).get(cal.id)! + elapsed(date.year) * cal.yearLength
  if (date.precision === 'month' || date.precision === 'day') {
    // A month or day can go missing when its calendar is changed later.
    const days = daysOf(cal)
    const month = Math.min(date.month ?? 1, days.length)
    const day = Math.min(date.day ?? 1, days[month - 1])
    const from = start + throughYear(days, month, day) * cal.yearLength
    return { from, to: from + ((date.precision === 'day' ? 1 : days[month - 1]) / total(days)) * cal.yearLength }
  }
  return { from: start, to: start + YEARS[date.precision] * cal.yearLength }
}

/** The year of a calendar that is running at a point on the axis. */
export function yearAt(axis: number, calendarId: string, calendars: Calendar[]): number {
  const cal = pick(calendars, calendarId)
  // A sliver is added so that a year boundary never rounds down into the year before.
  return yearAfter((axis - epochs(calendars).get(cal.id)!) / cal.yearLength + 1e-9)
}

/** Calendars that depend on this one for their place in time, directly or not. */
export function dependents(id: string, calendars: Calendar[]): Set<string> {
  const found = new Set([id])
  for (let grew = true; grew; ) {
    grew = false
    for (const c of calendars) {
      if (c.anchor && found.has(c.anchor.calendarId) && !found.has(c.id)) {
        found.add(c.id)
        grew = true
      }
    }
  }
  return found
}

/** The day, month or year of a calendar that is running at a point on the axis. */
export function dateAt(axis: number, calendarId: string, calendars: Calendar[], precision: 'day' | 'month' | 'year'): WorldDate {
  const cal = pick(calendars, calendarId)
  const date: WorldDate = { calendarId: cal.id, year: yearAt(axis, cal.id, calendars), precision }
  if (precision === 'year') return date
  const days = daysOf(cal)
  const years = (axis - epochs(calendars).get(cal.id)!) / cal.yearLength + 1e-9
  let day = Math.floor((years - Math.floor(years)) * total(days) + 1e-5)
  let month = 0
  while (month < days.length - 1 && day >= days[month]) day -= days[month++]
  return { ...date, month: month + 1, ...(precision === 'day' && { day: day + 1 }) }
}

/** The same date in another calendar. One that does not line up exactly becomes approximate. */
export function convertDate(date: WorldDate, to: string, calendars: Calendar[]): WorldDate {
  if (date.calendarId === to) return date
  const { from } = toAxis(date, calendars)
  const vague = date.precision === 'decade' || date.precision === 'century'
  const precision = date.precision === 'day' || date.precision === 'month' ? date.precision : 'year'
  const found = dateAt(from, to, calendars, precision)
  const moved = precision === 'month' && Math.abs(toAxis(found, calendars).from - from) > 1e-4
  return { ...found, ...((vague || moved || date.approximate) && { approximate: true }) }
}

/** Takes a calendar away and lines the others up with its replacement, so that nothing moves in time. */
export function withoutCalendar(id: string, replacementId: string, calendars: Calendar[]): Calendar[] {
  const rest = calendars.filter((c) => c.id !== id)
  const start = epochs(calendars)
  const orphan = (c: Calendar) => c.anchor?.calendarId === id
  const replacement = rest.find((c) => c.id === replacementId)!
  // The replacement takes over the lost calendar's own link, unless that link led back to it.
  const removed = calendars.find((c) => c.id === id)!
  const parent = removed.anchor && removed.anchor.calendarId !== replacementId ? removed.anchor.calendarId : undefined
  const link = (c: Calendar, to: string | undefined): Calendar => {
    if (!to || to === c.id) return { ...c, anchor: undefined }
    return { ...c, anchor: { calendarId: to, year: yearAt(start.get(c.id)!, to, calendars), own: 1 } }
  }
  return rest.map((c) => (!orphan(c) ? c : c.id === replacement.id ? link(c, parent) : link(c, replacementId)))
}

function ordinal(n: number): string {
  const tail = n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${tail}`
}

const two = (n: number) => String(n).padStart(2, '0')

/** "1577-03-14", or "14 Frostmonth 1577" in a calendar that names its months. In Chinese, "1577年3月14日" and "1577年霜月14日". */
function dayAndMonth(date: WorldDate, cal: Calendar): string | null {
  if (date.precision !== 'day' && date.precision !== 'month') return null
  const y = Math.abs(date.year)
  const month = date.month ?? 1
  const day = date.precision === 'day' ? (date.day ?? 1) : null
  const name = cal.monthNames?.[month - 1]
  // A month with a Latin name reads oddly inside a Chinese date, so that one stays as it is.
  if (appLang() === 'zh' && !/^\p{Script=Latin}/u.test(name ?? '')) return `${y}年${name || `${month}月`}${day === null ? '' : `${day}日`}`
  if (name) return `${day === null ? '' : `${day} `}${name} ${y}`
  return `${y}-${two(month)}${day === null ? '' : `-${two(day)}`}`
}

export function formatDate(date: WorldDate, calendars: Calendar[]): string {
  const cal = pick(calendars, date.calendarId)
  const before = date.year < 0
  const y = Math.abs(date.year)
  const century = before ? Math.ceil(y / 100) : Math.floor((y - 1) / 100) + 1
  if (appLang() === 'zh') {
    const text = date.precision === 'century' ? `${century}世纪` : date.precision === 'decade' ? `${y}年代` : (dayAndMonth(date, cal) ?? `${y}年`)
    return `${date.approximate ? '约 ' : ''}${cal.abbr} ${before ? '前' : ''}${text}`
  }
  let text: string
  if (date.precision === 'century') text = `${ordinal(century)} century`
  else if (date.precision === 'decade') text = `${y}s`
  else text = dayAndMonth(date, cal) ?? `${y}`
  return `${date.approximate ? 'c. ' : ''}${text} ${before ? 'before ' : ''}${cal.abbr}`
}

export function formatRange(start: WorldDate | undefined, end: WorldDate | undefined, calendars: Calendar[]): string {
  if (!start && !end) return ''
  if (!end) return formatDate(start!, calendars)
  if (!start) return t('until {name}', { name: formatDate(end, calendars) })
  return `${formatDate(start, calendars)} – ${formatDate(end, calendars)}`
}

/** The given calendar, or else whichever began most recently. */
export function calendarAt(axis: number, calendars: Calendar[], calendarId?: string): Calendar {
  const start = epochs(calendars)
  const byStart = [...calendars].sort((a, b) => start.get(a.id)! - start.get(b.id)!)
  return calendars.find((c) => c.id === calendarId) ?? byStart.filter((c) => start.get(c.id)! <= axis + 1e-9).at(-1) ?? byStart[0]
}

/** A point on the axis in words, as a day, month or year depending on which of them begins there. */
export function formatAxis(axis: number, calendars: Calendar[], calendarId?: string): string {
  const cal = calendarAt(axis, calendars, calendarId)
  const begins = (precision: 'month' | 'year') => {
    const date = dateAt(axis, cal.id, calendars, precision)
    return Math.abs(toAxis(date, calendars).from - axis) < 1e-5 ? date : null
  }
  return formatDate(begins('year') ?? begins('month') ?? dateAt(axis, cal.id, calendars, 'day'), calendars)
}

export interface Tick {
  at: number
  text: string
}

/** Marks for a time axis at round years, months or days, at least `gap` apart. */
export function ticksBetween(from: number, to: number, gap: number, calendars: Calendar[], calendarId?: string): Tick[] {
  const cal = calendarAt((from + to) / 2, calendars, calendarId)
  const ticks: Tick[] = []
  const add = (date: WorldDate) => {
    const { from: at } = toAxis(date, calendars)
    if (at >= from && at <= to) ticks.push({ at, text: date.precision === 'year' ? formatDate(date, calendars) : dayAndMonth(date, cal)! })
  }
  const first = elapsed(yearAt(from, cal.id, calendars))
  const last = elapsed(yearAt(to, cal.id, calendars))
  const days = daysOf(cal)
  const month = cal.yearLength / cal.months
  const day = cal.yearLength / total(days)
  if (gap > month * Math.ceil(cal.months / 2)) {
    let step = 1
    for (const next of [1, 2, 5]) if (step * cal.yearLength < gap) step = next
    for (let scale = 10; step * cal.yearLength < gap; scale *= 10) for (const next of [1, 2, 5]) if (step * cal.yearLength < gap) step = next * scale
    // Round years are 10, 20 and so on, not 1 and 11.
    for (let year = Math.floor((first + 1) / step) * step; year <= last + 1; year += step) {
      // There is no year 0, so year 1 stands in for it among the round years.
      if (year || step > 1) add({ calendarId: cal.id, year: year || 1, precision: 'year' })
    }
    return ticks
  }
  const monthStep = [1, 2, 3, 4, 6].find((n) => cal.months % n === 0 && n * month >= gap) ?? Math.ceil(cal.months / 2)
  const dayStep = [1, 2, 5, 10].find((n) => n * day >= gap)
  for (let y = first; y <= last; y++) {
    const year = yearAfter(y)
    for (let m = 1; m <= cal.months; m++) {
      const start = toAxis({ calendarId: cal.id, year, month: m, precision: 'month' }, calendars)
      if (start.to < from || start.from > to) continue
      if (dayStep) {
        // The last mark of a month keeps its distance from the first of the next one.
        for (let d = 1; d === 1 || d <= days[m - 1] + 1 - dayStep; d += dayStep) add({ calendarId: cal.id, year, month: m, day: d, precision: 'day' })
      } else if ((m - 1) % monthStep === 0) add(m === 1 ? { calendarId: cal.id, year, precision: 'year' } : { calendarId: cal.id, year, month: m, precision: 'month' })
    }
  }
  return ticks
}

const HAN: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }

/** Turns Chinese numerals up to 9999, and 元 for the first year, into digits. */
function hanToDigits(text: string): string {
  return text.replace(/元(?=年)/g, '1').replace(/[零〇一二两三四五六七八九十百千]+/g, (run) => {
    if (!/[十百千]/.test(run)) return [...run].map((c) => HAN[c]).join('')
    let total = 0
    let digit = 0
    for (const c of run) {
      const unit = { 十: 10, 百: 100, 千: 1000 }[c]
      if (unit) {
        total += (digit || 1) * unit
        digit = 0
      } else digit = HAN[c]
    }
    return String(total + digit)
  })
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Reads dates as people write them: "1577", "c. 1570s RK", "5th century", "16 LY",
 * "1577-03-14", "14 March 1577", "2nd century before RK", "王历1577年3月14日", "灯历十六年".
 */
export function parseDate(input: string, calendars: Calendar[]): WorldDate | null {
  let text = hanToDigits(input.trim()).toLowerCase()
  if (!text) return null

  let calendarId = calendars[0].id
  const labels = calendars
    .flatMap((c) => [c.name, c.abbr, ...c.aliases].filter(Boolean).map((label) => ({ id: c.id, label: label.toLowerCase() })))
    .sort((a, b) => b.label.length - a.label.length)
  for (const { id, label } of labels) {
    // Latin labels must be whole words, so that "nc" is not found inside another word.
    const found = /^[a-z0-9 ]+$/.test(label) ? new RegExp(`(?<![a-z])${escape(label)}(?![a-z])`) : new RegExp(escape(label))
    if (found.test(text)) {
      text = text.replace(found, ' ')
      calendarId = id
      break
    }
  }

  const take = (pattern: RegExp) => {
    const hit = pattern.test(text)
    if (hit) text = text.replace(pattern, ' ')
    return hit
  }
  const approximate = take(/^\s*(c\.?|ca\.?|circa|about|around|约)(?=[\s\d])|\s*(左右|前后)/)
  const before = take(/\bbefore\b|前/) || take(/^\s*-(?=\d)/)
  const base = { calendarId, ...(approximate ? { approximate } : {}) }
  text = text.replace(/\s+/g, ' ').trim()

  let m = /^(\d{1,3})(?:st|nd|rd|th)? ?(?:century|c|世纪)$/.exec(text)
  if (m && +m[1] > 0) {
    return { ...base, precision: 'century', year: before ? -(+m[1] * 100) : (+m[1] - 1) * 100 + 1 }
  }
  m = /^(\d{1,5}) ?(?:s|年代)$/.exec(text)
  if (m && +m[1] > 0) return { ...base, precision: 'decade', year: before ? -m[1] : +m[1] }
  const cal = pick(calendars, calendarId)
  const full = (year: number, month: number, day?: number): WorldDate | null => {
    const days = daysOf(cal)
    if (year < 1 || month < 1 || month > days.length || (day !== undefined && (day < 1 || day > days[month - 1]))) return null
    return { ...base, precision: day === undefined ? 'month' : 'day', year: before ? -year : year, month, ...(day !== undefined && { day }) }
  }
  m = /^(\d{1,5}) ?(?:[-/.] ?(\d{1,2})(?: ?[-/.] ?(\d{1,2}))?|年 ?(\d{1,2}) ?月(?: ?(\d{1,2}) ?[日号]?)?)$/.exec(text)
  if (m) return full(+m[1], +(m[2] ?? m[4]), m[3] || m[5] ? +(m[3] ?? m[5]) : undefined)
  // A named month: "14 March 1577", "March 14, 1577", "March 1577".
  const names = cal.monthNames?.length ? cal.monthNames : cal.months === 12 ? MONTHS : []
  const named = names.map((name, i) => ({ name: name.trim().toLowerCase(), month: i + 1 })).filter((x) => x.name).sort((a, b) => b.name.length - a.name.length)
  for (const { name, month } of named) {
    const short = names === MONTHS ? `(?:${name}|${name.slice(0, 3)}\\.?)` : escape(name)
    const found = new RegExp(`^(?:(\\d{1,2})(?:st|nd|rd|th)? (?:of )?)?${short}(?: (\\d{1,2})(?:st|nd|rd|th)?(?=[ ,]))?,? (\\d{1,5})$`).exec(text)
    if (found) return full(+found[3], month, found[1] || found[2] ? +(found[1] ?? found[2]) : undefined)
    const chinese = new RegExp(`^(\\d{1,5}) ?年 ?${escape(name)}(?: ?(\\d{1,2}) ?[日号]?)?$`).exec(text)
    if (chinese) return full(+chinese[1], month, chinese[2] ? +chinese[2] : undefined)
  }
  m = /^(\d{1,5}) ?年?$/.exec(text)
  return m && +m[1] > 0 ? { ...base, precision: 'year', year: before ? -m[1] : +m[1] } : null
}
