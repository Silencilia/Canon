import { useEffect, useState } from 'react'
import { PROVIDERS, type AiService, type ProviderId, type SavedKey } from '../ai/service'
import { LANGS } from '../data/text'
import { appLang, t } from '../i18n'
import { useCanon } from './context'
import { LANGUAGE } from './Writing'

export function SettingsView() {
  const { store, setAppLang } = useCanon()
  const { ai } = store.repository
  return (
    <main className="page">
      <article className="settings">
        <h1 className="title">{t('Settings')}</h1>
        <section>
          <h2>{t('Language of the app')}</h2>
          <span className="segments" role="group" aria-label={t('Language of the app')}>
            {LANGS.map((l) => (
              <button key={l} lang={l} aria-pressed={l === appLang()} onClick={() => setAppLang(l)}>{LANGUAGE[l]}</button>
            ))}
          </span>
          <p className="quiet">{t('This changes the menus and labels. The language you write in is chosen above each entry, event and scene.')}</p>
        </section>
        <section>
          <h2>{t('AI provider')}</h2>
          {ai ? <Provider ai={ai} /> : <p className="quiet">{t('AI needs the online version of Canon, where your key can be kept safely away from the browser.')}</p>}
        </section>
      </article>
    </main>
  )
}

/** Chooses the provider that translates, and takes the user's key for it. */
function Provider({ ai }: { ai: AiService }) {
  const [keys, setKeys] = useState<SavedKey[] | null>(null)
  const [chosen, setChosen] = useState<ProviderId | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [replacing, setReplacing] = useState(false)

  const inUse = keys?.find((k) => k.inUse)
  const id = chosen ?? inUse?.provider ?? PROVIDERS[0].id
  const provider = PROVIDERS.find((p) => p.id === id)!
  const saved = keys?.find((k) => k.provider === id)

  const run = async (act: () => Promise<SavedKey[]>): Promise<boolean> => {
    setBusy(true)
    setError('')
    try {
      setKeys(await act())
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => void run(() => ai.keys()), [ai])

  const choose = (next: ProviderId) => {
    setChosen(next)
    setReplacing(false)
    setError('')
    const key = keys?.find((k) => k.provider === next)
    if (key && !key.inUse) void run(() => ai.use(next, key.model))
  }
  const save = async (form: HTMLFormElement) => {
    const key = String(new FormData(form).get('key')).trim()
    // Taken off the page at once, whether or not the provider accepts it.
    form.reset()
    if (key && (await run(() => ai.save(id, key)))) setReplacing(false)
  }

  if (!keys) return error ? <p className="error" role="alert">{error}</p> : <p className="quiet" role="status">{t('Loading…')}</p>
  return (
    <>
      <span className="segments" role="group" aria-label={t('AI provider')}>
        {PROVIDERS.map((p) => (
          <button key={p.id} aria-pressed={p.id === id} disabled={busy} onClick={() => choose(p.id)}>
            {p.name}
            {keys.some((k) => k.provider === p.id) && <i className="dot" title={t('Has a key')} />}
          </button>
        ))}
      </span>
      {saved && !replacing ? (
        <div className="provider-key">
          <p>
            {t('Key ending in {hint}', { hint: saved.hint })}
            <button className="text" disabled={busy} onClick={() => setReplacing(true)}>{t('Replace')}</button>
            <button className="text danger" disabled={busy} onClick={() => void run(() => ai.remove(id))}>{t('Remove')}</button>
          </p>
          <Model key={id} ai={ai} saved={saved} disabled={busy} onChoose={(model) => void run(() => ai.use(id, model))} />
        </div>
      ) : (
        <form
          className="provider-key"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault()
            void save(e.currentTarget)
          }}
        >
          <label>
            {t('{provider} API key', { provider: provider.name })}
            {/* Not the kind of password a browser should offer to remember. */}
            <input name="key" type="password" autoComplete="new-password" spellCheck={false} required placeholder={t('Paste your key')} data-1p-ignore data-lpignore="true" />
          </label>
          <p>
            <button type="submit" disabled={busy}>{busy ? t('Checking…') : t('Save key')}</button>
            {replacing && <button type="button" className="text" onClick={() => setReplacing(false)}>{t('Cancel')}</button>}
            <a href={provider.keys} target="_blank" rel="noreferrer">{t('Get a key from {provider}', { provider: provider.name })}</a>
          </p>
          {inUse && inUse.provider !== id && <p className="quiet">{t('{provider} stays in use until you save a key here.', { provider: PROVIDERS.find((p) => p.id === inUse.provider)!.name })}</p>}
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <p className="quiet">
        {t('Your key is encrypted in your own database and is never kept in this browser or in an exported world. It is only sent to the provider it belongs to. Translating sends the text, and the names and summaries of the entries it mentions, to that provider.')}
      </p>
    </>
  )
}

/** The models the key can use, read from the provider so that new ones appear by themselves. */
function Model({ ai, saved, disabled, onChoose }: { ai: AiService; saved: SavedKey; disabled: boolean; onChoose(model: string): void }) {
  const [models, setModels] = useState<string[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    ai.models(saved.provider).then(
      (all) => current && setModels(all),
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [ai, saved.provider, saved.hint])
  return (
    <label>
      {t('Model')}
      <select value={saved.model} disabled={disabled} onChange={(e) => onChoose(e.target.value)}>
        {[...new Set([saved.model, ...models])].map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      {error && <small className="error">{error}</small>}
    </label>
  )
}
