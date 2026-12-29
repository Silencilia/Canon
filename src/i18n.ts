import { LANGS, type Lang } from './data/text'
import { BUILT_IN, ZH } from './i18n.zh'

/**
 * The language of the app itself. It is separate from the language being written in,
 * so someone can use Canon in Chinese while they write in English.
 *
 * English words are the keys, and i18n.zh.ts holds the Chinese ones. A test checks
 * that nothing the app says is missing there.
 */
const KEY = 'canon.language'

const saved = (): Lang => {
  try {
    return LANGS.find((l) => l === localStorage.getItem(KEY)) ?? 'en'
  } catch {
    return 'en'
  }
}

let current: Lang = typeof localStorage === 'undefined' ? 'en' : saved()

export const appLang = () => current

/** Whatever is on the screen has to be drawn again after this. */
export function setAppLang(lang: Lang) {
  current = lang
  localStorage.setItem(KEY, lang)
}

/** The words for the app's language, or for another one, with each {name} filled in. */
export function t(words: string, values: Record<string, string | number> = {}, lang = current): string {
  const text = lang === 'zh' ? (ZH[words] ?? words) : words
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole))
}

/** The name of a type, class or relation. The ones every world starts with are known in Chinese, and any other is the user's own. */
export const known = (name: string, lang = current): string => (lang === 'zh' ? (BUILT_IN[name] ?? name) : name)
