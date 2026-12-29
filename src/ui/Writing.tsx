import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { fieldsToFill, sourceFor, type Target } from '../ai/translate'
import { dismissJob, jobKey, jobState, startJob, startSummary, summaryKey, watchJobs } from '../ai/jobs'
import { canSummarize } from '../ai/summarize'
import type { AiService, SavedKey } from '../ai/service'
import type { Entry } from '../data/types'
import type { WrittenKey } from '../data/store'
import { isNew } from '../data/store'
import { isBlank, LANGS, langFor, textIn, type Lang, type Written } from '../data/text'
import { LinkedEditor, LinkedText } from '../editor/EntryEditor'
import { t } from '../i18n'
import { saveWritingLang, useCanon } from './context'
import { levelFor, ModelChoice } from './ModelChoice'

/** Each language by its own name, so that it can be found whatever language the app is in. */
export const LANGUAGE: Record<Lang, string> = { en: 'English', zh: '中文' }

/** Chooses which language's text is shown and written. It stays the same from page to page. */
export function WritingLanguage() {
  const { store, lang } = useCanon()
  return (
    <span className="segments" role="group" aria-label={t('Language of the text')}>
      {LANGS.map((l) => (
        <button
          key={l}
          lang={l}
          aria-pressed={l === lang}
          onClick={() => {
            saveWritingLang(l)
            store.setLang(l)
          }}
        >
          {LANGUAGE[l]}
        </button>
      ))}
    </span>
  )
}

/** The key an AI job would use, or null when the user has none yet. Undefined when that can't be told, and the job itself will say why. */
async function keyInUse(ai: AiService | undefined): Promise<SavedKey | null | undefined> {
  if (!ai) return null
  const keys = await ai.keys().catch(() => undefined)
  return keys && (keys.find((k) => k.inUse) ?? null)
}

/** The language switch, with the button that translates from the other language into this one. */
export function WritingBar({ target }: { target: Target }) {
  const { store, world, lang, go } = useCanon()
  const [ready, setReady] = useState(true)
  const [saved, setSaved] = useState<SavedKey>()
  const [choosing, setChoosing] = useState(false)
  const [problem, setProblem] = useState('')
  const [sure, setSure] = useState<string | null>(null)
  const from = sourceFor(lang)
  const key = jobKey(target, lang)
  const job = useSyncExternalStore(watchJobs, () => jobState(key))
  const { ai } = store.repository
  const { fields, replaces } = fieldsToFill(world, target, from, lang)
  // Pages open before anyone has a key, and without a connection. Then there is simply no model to show.
  useEffect(() => void ai?.keys().then((keys) => setSaved(keys.find((k) => k.inUse)), () => {}), [ai])
  const choose = async (model: string) => {
    setChoosing(true)
    setProblem('')
    try {
      setSaved((await ai!.use(saved!.provider, model)).find((k) => k.inUse))
    } catch (e) {
      setProblem((e as Error).message)
    } finally {
      setChoosing(false)
    }
  }
  const busy = !!job && 'progress' in job

  const start = async () => {
    dismissJob(key)
    setSure(null)
    setReady(true)
    const used = await keyInUse(ai)
    // Without a key the answer is already known, and the way to add one is a click away.
    if (used === null) return setReady(false)
    void startJob(store, target, from, lang, used && levelFor(used))
  }
  const settings = <button className="text" onClick={() => go({ view: 'settings' })}>{t('Open Settings')}</button>
  return (
    <div className="writing-bar">
      <WritingLanguage />
      {fields.length > 0 &&
        (busy ? (
          <span className="quiet" role="status">
            {job.progress.of > 1 ? t('Translating, {done} of {of} parts done…', { ...job.progress }) : t('Translating…')}
          </span>
        ) : sure === key ? (
          <span>
            {t('Replace what is written here?')} <button onClick={() => void start()}>{t('Replace')}</button>{' '}
            <button className="text" onClick={() => setSure(null)}>{t('Cancel')}</button>
          </span>
        ) : (
          <>
            <button className="text" disabled={choosing} onClick={() => (replaces ? setSure(key) : void start())}>
              {replaces ? t('Translate again from {language}', { language: t(LANGUAGE_NAME[from]) }) : t('Translate from {language}', { language: t(LANGUAGE_NAME[from]) })}
            </button>
            {ai && saved && (
              <span className="model-choice quiet">
                <ModelChoice ai={ai} saved={saved} disabled={choosing} onChoose={(model) => void choose(model)} />
              </span>
            )}
          </>
        ))}
      {problem && <p className="error" role="alert">{problem}</p>}
      {!ready && (
        <p role="status">
          {ai ? t('Add a key for an AI provider in Settings first.') : t('Translation needs the online version of Canon.')} {settings}
        </p>
      )}
      {job && 'error' in job && (
        <p className="error" role="alert">
          {job.error} {settings}{' '}
          <button className="text" onClick={() => dismissJob(key)}>{t('Dismiss')}</button>
        </p>
      )}
    </div>
  )
}

/** Each language by its name in the app's language. */
const LANGUAGE_NAME: Record<Lang, string> = { en: 'English', zh: 'Chinese' }
export const languageName = (lang: Lang) => t(LANGUAGE_NAME[lang])

interface FieldProps {
  of: Written & { id: string }
  in: WrittenKey
  label: string
  className?: string
}

/** A title. While it is blank in this language, the other language's title shows through as a hint. */
export function TitleField({ of, in: key, label, className }: FieldProps) {
  const { store, lang } = useCanon()
  const from = langFor(of, lang, 'title')
  return (
    <input
      className={className}
      aria-label={label}
      lang={lang}
      value={textIn(of, lang).title}
      placeholder={textIn(of, from).title || t('Untitled')}
      onFocus={(e) => isNew(e.target.value) && e.target.select()}
      onChange={(e) => store.write(key, of.id, { title: e.target.value })}
    />
  )
}

/** An entry's summary, with the button that has the user's AI write it from the rest of the entry. */
export function SummaryField({ of }: { of: Entry }) {
  const { store, lang, go } = useCanon()
  const [ready, setReady] = useState(true)
  const { ai } = store.repository
  const key = summaryKey(of.id, lang)
  const job = useSyncExternalStore(watchJobs, () => jobState(key))
  const start = async () => {
    dismissJob(key)
    const used = await keyInUse(ai)
    setReady(used !== null)
    if (used !== null) void startSummary(store, of.id, lang, used && levelFor(used))
  }
  const settings = <button className="text" onClick={() => go({ view: 'settings' })}>{t('Open Settings')}</button>
  return (
    <div className="summary-field">
      <textarea
        className="summary"
        aria-label={t('Summary')}
        lang={lang}
        rows={1}
        placeholder={textIn(of, langFor(of, lang, 'summary')).summary || t('A one-line summary, shown in link suggestions')}
        value={textIn(of, lang).summary}
        onChange={(e) => store.write('entries', of.id, { summary: e.target.value })}
      />
      {job && 'progress' in job ? (
        <span className="quiet" role="status">{t('Summarizing…')}</span>
      ) : (
        canSummarize(of) && <button title={t('Have your AI write one line from the text below')} onClick={() => void start()}>{t('Summarize')}</button>
      )}
      {!ready && (
        <p role="status">
          {ai ? t('Add a key for an AI provider in Settings first.') : t('Summaries need the online version of Canon.')} {settings}
        </p>
      )}
      {job && 'error' in job && (
        <p className="error" role="alert">
          {job.error} {settings}{' '}
          <button className="text" onClick={() => dismissJob(key)}>{t('Dismiss')}</button>
        </p>
      )}
    </div>
  )
}

/**
 * The text itself. While it is blank, the other language's text lies ghosted where the
 * writing will go. Once writing starts, that text moves below it to be read along with.
 */
export function BodyField({ of, in: key, label, placeholder, selfId }: Omit<FieldProps, 'className'> & { placeholder: string; selfId?: string }): ReactNode {
  const { store, lang, go } = useCanon()
  const body = textIn(of, lang).body
  const from = sourceFor(lang)
  const other = textIn(of, from).body
  const blank = isBlank(body)
  const [reading, setReading] = useState(blank)
  const docId = `${of.id}-${lang}-${store.generation}`
  const open = (entryId: string) => go({ view: 'entries', entryId })
  const hint = !isBlank(other)
  return (
    <>
      <div className="writing-stack" data-ghosted={(hint && blank) || undefined}>
        <LinkedEditor
          docId={docId}
          selfId={selfId}
          label={label}
          lang={lang}
          placeholder={hint ? undefined : placeholder}
          body={body}
          onBody={(next) => store.write(key, of.id, { body: next }, lang)}
          store={store}
          onOpen={open}
        />
        {hint && blank && <LinkedText docId={`${of.id}-${from}-${store.generation}`} label={t('The {language} text, as a hint', { language: languageName(from) })} lang={from} body={other} store={store} />}
      </div>
      {hint && !blank && (
        <section className="other-text">
          <button className="text" aria-expanded={reading} onClick={() => setReading(!reading)}>
            {reading ? t('Hide the {language} text', { language: languageName(from) }) : t('Show the {language} text', { language: languageName(from) })}
          </button>
          {reading && <LinkedText docId={`${of.id}-${from}-${store.generation}`} label={t('The {language} text', { language: languageName(from) })} lang={from} body={other} store={store} onOpen={open} />}
        </section>
      )}
    </>
  )
}
