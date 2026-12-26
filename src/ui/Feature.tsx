import { useEffect, useRef, useState } from 'react'
import { formName, formText, moveForm, SEXES, sexName, shownWord, withForms, withWord, WORD_FIELDS, wordIn, wordLabel } from '../data/forms'
import type { Entry, Form, FormWords } from '../data/types'
import { t } from '../i18n'
import { useCanon } from './context'
import { useReorder } from './useReorder'

/** What a character looks like and carries, once for each form they take. Every field is optional. */
export function Feature({ entry }: { entry: Entry }) {
  const { store, lang } = useCanon()
  const forms = entry.forms ?? []
  const [openId, setOpenId] = useState<string>()
  const [naming, setNaming] = useState(false)
  const title = useRef<HTMLInputElement>(null)
  // A form that is no longer there gives way to the first, and comes back into view if its deletion is undone.
  const at = Math.max(0, forms.findIndex((f) => f.id === openId))
  const form = forms[at] as Form | undefined
  const { target, drag } = useReorder('application/x-canon-form', (id, to) => store.updateEntry(entry.id, withForms(moveForm(forms, id, to))))

  useEffect(() => {
    if (!naming) return
    title.current?.focus()
    setNaming(false)
  }, [naming])

  const add = () => {
    const id = crypto.randomUUID()
    store.updateEntry(entry.id, withForms([...forms, { id, texts: {} }]))
    setOpenId(id)
    setNaming(true)
  }
  if (!form) return <button className="text add-feature" onClick={add}>{t('Add features')}</button>

  const change = (next: Form) => store.updateEntry(entry.id, withForms(forms.map((f) => (f.id === form.id ? next : f))))
  const word = (field: keyof FormWords) => ({
    lang,
    value: wordIn(form, lang, field),
    // While it is blank in this language, the other language's words show through as a hint.
    placeholder: shownWord(form, lang, field),
    onChange: (e: { target: { value: string } }) => change(withWord(form, lang, field, e.target.value)),
  })
  const measure = (field: 'height' | 'weight') => ({
    type: 'number',
    min: 0,
    step: 'any',
    value: form[field] ?? '',
    onChange: (e: { target: HTMLInputElement }) => {
      const n = e.target.valueAsNumber
      change({ ...form, [field]: n >= 0 ? n : undefined })
    },
  })
  return (
    <section className="feature" aria-label={t('Feature')}>
      <h3>
        {t('Feature')}
        <CopyButton key={`${form.id}-${lang}`} text={() => formText(entry, form, lang)} />
      </h3>
      <div className="forms" role="group" aria-label={t('Forms')}>
        {forms.map((f, i) => (
          <button key={f.id} className={target === f.id ? 'over' : undefined} aria-pressed={f === form} onClick={() => setOpenId(f.id)} {...drag(f.id)}>
            {formName(f, i, lang)}
          </button>
        ))}
        <button className="text" onClick={add}>{t('Add a form')}</button>
      </div>
      <div className="form-fields" key={form.id}>
        <input ref={title} className="form-title" aria-label={t('Title of this form')} {...word('title')} placeholder={shownWord(form, lang, 'title') || t('Title of this form, such as Childhood')} />
        <label>
          {t('Sex')}
          <select value={form.sex ?? ''} onChange={(e) => change({ ...form, sex: (e.target.value || undefined) as Form['sex'] })}>
            <option value="">{t('Not set')}</option>
            {SEXES.map((sex) => <option key={sex} value={sex}>{sexName(sex)}</option>)}
          </select>
        </label>
        <label>{t('Age')}<input value={form.age ?? ''} onChange={(e) => change({ ...form, age: e.target.value || undefined })} /></label>
        <label>{t('Height (cm)')}<input {...measure('height')} /></label>
        <label>{t('Weight (kg)')}<input {...measure('weight')} /></label>
        {WORD_FIELDS.map((field) => (
          <label key={field} className={field}>{wordLabel(field)}<textarea rows={1} {...word(field)} /></label>
        ))}
      </div>
      <button className="text danger" onClick={() => store.updateEntry(entry.id, withForms(forms.filter((f) => f !== form)), t('Deleted {name}.', { name: formName(form, at, lang) }))}>
        {t('Delete this form')}
      </button>
    </section>
  )
}

function CopyButton({ text }: { text: () => string }) {
  const [result, setResult] = useState<'copied' | 'failed'>()
  useEffect(() => {
    if (result !== 'copied') return
    const timer = setTimeout(() => setResult(undefined), 2000)
    return () => clearTimeout(timer)
  }, [result])
  const copy = async () => {
    setResult((await copyText(text())) ? 'copied' : 'failed')
  }
  return (
    <span className="copy" role="status">
      {result === 'failed' && <span className="error">{t('The browser did not allow copying.')}</span>}
      <button onClick={() => void copy()}>{result === 'copied' ? t('Copied') : t('Copy as text')}</button>
    </span>
  )
}

/** Some browsers keep the clipboard from a page opened as a file, but still copy what is selected on it. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const focused = document.activeElement as HTMLElement | null
    const area = document.body.appendChild(document.createElement('textarea'))
    area.value = text
    area.style.position = 'fixed'
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    focused?.focus()
    return copied
  }
}
