import type { Lang } from '../data/text'
import { allNames, isNote, mainName, type Entry } from '../data/types'

/**
 * Finds stored names in text. Two jobs:
 *  - suggest: which entries could the text just before the cursor be naming?
 *  - findNames: which complete names occur in a passage?
 *
 * English and Chinese need different rules. English names start at a word
 * boundary. Chinese has no word boundaries, so a name may start at any character.
 */

export interface IndexedName {
  entry: Entry
  text: string
  folded: string
}

export interface Suggestion {
  entry: Entry
  /** The stored name that matched, which becomes the link's label. */
  name: string
  /** How many characters before the cursor the link replaces. */
  length: number
  exact: boolean
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const WORD = /[\p{L}\p{N}\p{M}]/u
const LOOKBACK = 60
const MIN_CJK = 2
const MIN_CAPITALISED = 3
const MIN_LOWERCASE = 5
const STOPWORDS = new Set(['the', 'and', 'for', 'from', 'with', 'of', 'de'])

const isCjk = (ch: string | undefined) => ch !== undefined && CJK.test(ch)
/** A letter or digit that needs a word boundary, which excludes Chinese. */
const isWordChar = (ch: string | undefined) => ch !== undefined && WORD.test(ch) && !CJK.test(ch)

/** Lowercase and drop accents, so "elodie" finds "Élodie". */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function buildIndex(entries: Entry[]): IndexedName[] {
  return entries
    .filter((e) => !isNote(e))
    .flatMap((entry) =>
      allNames(entry)
        .filter((n) => n.text.trim())
        .map((n) => ({ entry, text: n.text.trim(), folded: fold(n.text.trim()) })),
    )
}

function longEnough(tail: string, isExact: boolean): boolean {
  if (isCjk(tail[0])) return tail.length >= MIN_CJK
  if (STOPWORDS.has(fold(tail))) return false
  const capitalised = tail[0] !== tail[0].toLowerCase()
  if (tail.length >= (capitalised ? MIN_CAPITALISED : MIN_LOWERCASE)) return true
  return isExact && capitalised && tail.length >= 2
}

/** Suggestions for ordinary typing, with no trigger character. */
export function suggest(index: IndexedName[], textBefore: string, limit = 6): Suggestion[] {
  const text = textBefore.slice(-LOOKBACK)
  if (!text || /\s$/.test(text)) return []

  const best = new Map<string, Suggestion>()
  // Starts run left to right, so the longest matching text is found first.
  for (let start = 0; start < text.length; start++) {
    const ch = text[start]
    const canStart = isCjk(ch) || (isWordChar(ch) && !isWordChar(text[start - 1]))
    // slice(-LOOKBACK) can cut a word in half, so the very first word is not trusted.
    if (!canStart || (start === 0 && textBefore.length > LOOKBACK && !isCjk(ch))) continue

    const tail = text.slice(start)
    const folded = fold(tail)
    for (const name of index) {
      if (!name.folded.startsWith(folded)) continue
      const exact = name.folded === folded
      if (!longEnough(tail, exact)) continue
      const found: Suggestion = { entry: name.entry, name: name.text, length: tail.length, exact }
      const current = best.get(name.entry.id)
      if (!current || compare(found, current) < 0) best.set(name.entry.id, found)
    }
  }
  return [...best.values()].sort(compare).slice(0, limit)
}

function compare(a: Suggestion, b: Suggestion): number {
  return (
    b.length - a.length ||
    Number(b.exact) - Number(a.exact) ||
    a.name.length - b.name.length ||
    a.name.localeCompare(b.name)
  )
}

export interface AtQuery {
  query: string
  /** Characters to replace, including the @ itself. */
  length: number
}

/** Reads "@query" before the cursor. Also accepts the full-width ＠ that Chinese keyboards type. */
export function readAtQuery(textBefore: string): AtQuery | null {
  const m = /[@＠]([^@＠\n]{0,40})$/u.exec(textBefore)
  if (!m) return null
  if (isWordChar(textBefore[m.index - 1])) return null // an email address, not a trigger
  if (/^\s/.test(m[1])) return null
  return { query: m[1], length: m[0].length }
}

/** Matches anywhere in a name, because the @ has already said that a link is wanted. */
export function searchNames(index: IndexedName[], at: AtQuery, lang: Lang, limit = 8): Suggestion[] {
  const q = fold(at.query.trim())
  const rank = (n: IndexedName) => {
    if (n.folded === q) return 0
    if (n.folded.startsWith(q)) return 1
    const i = n.folded.indexOf(q)
    if (i < 0) return -1
    return isWordChar(n.folded[i - 1]) ? 3 : 2
  }
  const best = new Map<string, { name: IndexedName; rank: number }>()
  for (const name of index) {
    const r = rank(name)
    if (r < 0) continue
    const current = best.get(name.entry.id)
    if (!current || r < current.rank) best.set(name.entry.id, { name, rank: r })
  }
  return [...best.values()]
    .sort((a, b) => a.rank - b.rank || a.name.text.length - b.name.text.length)
    .slice(0, limit)
    .map(({ name, rank: r }) => ({
      entry: name.entry,
      // With nothing typed yet, offer the main name.
      name: q ? name.text : mainName(name.entry, lang),
      length: at.length,
      exact: r === 0,
    }))
}

export interface FoundName {
  entry: Entry
  name: string
  from: number
  to: number
}

/** Every complete stored name in a passage. Longer names win, and matches never overlap. */
export function findNames(index: IndexedName[], text: string): FoundName[] {
  const names = index
    .filter((n) => (isCjk(n.text[0]) ? n.text.length >= MIN_CJK : n.text.length >= 2))
    .sort((a, b) => b.text.length - a.text.length)
  const lower = text.toLowerCase()
  // Lowercasing can change a string's length in a few scripts, which would shift positions.
  const haystack = lower.length === text.length ? lower : text
  const found: FoundName[] = []
  const taken = new Uint8Array(text.length)

  for (const n of names) {
    const needle = haystack === lower ? n.text.toLowerCase() : n.text
    for (let i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + 1)) {
      const end = i + needle.length
      if (taken.subarray(i, end).some(Boolean)) continue
      if (isWordChar(text[i]) && isWordChar(text[i - 1])) continue
      if (isWordChar(text[end - 1]) && isWordChar(text[end])) continue
      const written = text.slice(i, end)
      if (!isCjk(written[0]) && !longEnough(written, true)) continue
      taken.fill(1, i, end)
      found.push({ entry: n.entry, name: n.text, from: i, to: end })
    }
  }
  return found.sort((a, b) => a.from - b.from)
}
