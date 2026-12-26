import { t } from '../i18n'
import { LANGS, type Lang } from './text'
import { mainName, type Entry, type Form, type FormWords } from './types'

/** The colours of a character, which are short enough to share a paragraph with the measurements. */
const COLOUR_FIELDS = ['eyes', 'hair', 'skin'] as const
const PARAGRAPH_FIELDS = ['personality', 'mainWeapon', 'secondWeapon', 'apparel', 'accessory', 'other'] as const
/** What a form says in words, in the order it is shown and copied. */
export const WORD_FIELDS = [...COLOUR_FIELDS, ...PARAGRAPH_FIELDS] as const satisfies (keyof FormWords)[]
export const SEXES = ['male', 'female', 'none'] as const satisfies Form['sex'][]

/** Text that is copied is in the language being written in, whatever language the app is in. */
export const sexName = (sex: NonNullable<Form['sex']>, lang?: Lang) => ({ male: t('Male', {}, lang), female: t('Female', {}, lang), none: t('None', {}, lang) })[sex]
export const wordLabel = (field: (typeof WORD_FIELDS)[number], lang?: Lang) =>
  ({
    eyes: t('Eye color', {}, lang),
    hair: t('Hair color', {}, lang),
    skin: t('Skin color', {}, lang),
    personality: t('Personality', {}, lang),
    mainWeapon: t('Main weapon', {}, lang),
    secondWeapon: t('Secondary weapon', {}, lang),
    apparel: t('Apparel', {}, lang),
    accessory: t('Accessory', {}, lang),
    other: t('Other features', {}, lang),
  })[field]

export const wordIn = (form: Form, lang: Lang, field: keyof FormWords): string => form.texts[lang]?.[field] ?? ''

/** The words in the language asked for, or else what another one says. */
export const shownWord = (form: Form, lang: Lang, field: keyof FormWords): string => [lang, ...LANGS].map((l) => wordIn(form, l, field)).find((words) => words.trim()) ?? ''

/** What to call a form that may have no title yet. */
export const formName = (form: Form, i: number, lang: Lang): string => shownWord(form, lang, 'title').trim() || t('Form {n}', { n: i + 1 })

export function withWord(form: Form, lang: Lang, field: keyof FormWords, words: string): Form {
  const { [lang]: old, ...others } = form.texts
  const { [field]: _, ...rest } = old ?? {}
  const next: FormWords = words ? { ...rest, [field]: words } : rest
  return { ...form, texts: Object.keys(next).length ? { ...others, [lang]: next } : others }
}

/** What to store on the entry. */
export const withForms = (forms: Form[]): Pick<Entry, 'forms'> => ({ forms: forms.length ? forms : undefined })

/** Puts a form where another one is now. */
export function moveForm(forms: Form[], id: string, to: string): Form[] {
  const [from, at] = [id, to].map((x) => forms.findIndex((f) => f.id === x))
  return from < 0 || at < 0 ? forms : forms.toSpliced(from, 1).toSpliced(at, 0, forms[from])
}

/** One form as plain text, to hand over to whoever draws the character. Fields that are blank are left out. */
export function formText(entry: Entry, form: Form, lang: Lang): string {
  const line = (label: string, value: string | undefined) => (value?.trim() ? [t('{label}: {value}', { label, value: value.trim() }, lang)] : [])
  const words = (field: (typeof WORD_FIELDS)[number]) => line(wordLabel(field, lang), shownWord(form, lang, field))
  const title = shownWord(form, lang, 'title').trim()
  const name = mainName(entry, lang)
  const facts = [
    ...line(t('Sex', {}, lang), form.sex && sexName(form.sex, lang)),
    ...line(t('Age', {}, lang), form.age),
    ...line(t('Height', {}, lang), form.height === undefined ? '' : `${form.height} cm`),
    ...line(t('Weight', {}, lang), form.weight === undefined ? '' : `${form.weight} kg`),
    ...COLOUR_FIELDS.flatMap(words),
  ]
  return [title ? t('{name} ({form})', { name, form: title }, lang) : name, facts.join('\n'), ...PARAGRAPH_FIELDS.flatMap(words)].filter(Boolean).join('\n\n')
}
