import type { JSONContent } from '@tiptap/core'

/** The languages a world can be written in. Another one needs an entry here and in the database's check on texts.lang. */
export const LANGS = ['en', 'zh'] as const
export type Lang = (typeof LANGS)[number]

/** What the user writes about one thing in one language. */
export interface Text {
  title: string
  summary: string
  body: JSONContent | null
}
export type Field = keyof Text

/** The languages are independent: one that has nothing written in it is simply absent. */
export type Texts = Partial<Record<Lang, Text>>
export interface Written {
  texts: Texts
}

const EMPTY: Text = { title: '', summary: '', body: null }
const HAN = /\p{Script=Han}/gu
const LATIN = /\p{Script=Latin}/gu

/** The language a piece of writing is in. A few names in the other script do not change it. */
export function langOf(text: string): Lang {
  const han = text.match(HAN)?.length ?? 0
  return han > 0 && han * 2 >= (text.match(LATIN)?.length ?? 0) ? 'zh' : 'en'
}

/** The plain words of a body, including what its links say. */
export function plainText(body: JSONContent | null): string {
  if (!body) return ''
  const own = body.type === 'entryLink' ? String(body.attrs?.label ?? '') : (body.text ?? '')
  return own + (body.content ?? []).map(plainText).join('')
}

/** An editor that was emptied still holds a paragraph. */
export function isBlank(value: Text[Field]): boolean {
  if (value === null) return true
  if (typeof value === 'string') return !value.trim()
  const empty = (node: JSONContent): boolean => (node.type === 'doc' || node.type === 'paragraph') && (node.content ?? []).every(empty)
  return empty(value)
}

export const textIn = (item: Written, lang: Lang): Text => item.texts[lang] ?? EMPTY

export function withText(texts: Texts, lang: Lang, patch: Partial<Text>): Texts {
  const text = { ...EMPTY, ...texts[lang], ...patch }
  const { [lang]: _, ...rest } = texts
  return isBlank(text.title) && isBlank(text.summary) && isBlank(text.body) ? rest : { ...texts, [lang]: text }
}

export const newTexts = (lang: Lang, title: string): Texts => withText({}, lang, { title })

/** The language to show a field in: the one asked for, or else another that has something to show as a hint. */
export function langFor(item: Written, lang: Lang, field: Field): Lang {
  if (!isBlank(textIn(item, lang)[field])) return lang
  return LANGS.find((l) => !isBlank(textIn(item, l)[field])) ?? lang
}

export const shown = <F extends Field>(item: Written, lang: Lang, field: F): Text[F] => textIn(item, langFor(item, lang, field))[field]
