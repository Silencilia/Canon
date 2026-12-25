import { appLang, t } from '../i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { WorldInfo } from '../data/repository'
import { blankWorld } from '../data/sample'
import { addSample, importWorld } from '../data/worldFile'
import { useCanon } from './context'
import { Icon } from './Icon'

/** The first page: every world, and the ways to add one. */
export function Home() {
  const { store, world, go, setAsOf } = useCanon()
  const file = useRef<HTMLInputElement>(null)
  const [worlds, setWorlds] = useState<WorldInfo[] | null>(null)
  const [naming, setNaming] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null)

  const list = useCallback(async () => {
    // The open world may have a change, such as a new name, that is still waiting to be saved.
    await store.flush()
    setWorlds(await store.repository.worlds())
  }, [store])

  /** Does one thing at a time. Anything that goes wrong is said on the page. */
  const run = useCallback(async (act: () => Promise<void>, failure?: string) => {
    setBusy(true)
    setMessage(null)
    try {
      await act()
    } catch (e) {
      setMessage({ bad: true, text: failure ?? (e as Error).message })
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => void run(list), [run, list])

  const enter = () => {
    setAsOf(null)
    go({ view: 'entries', entryId: undefined, sceneId: undefined })
  }
  const open = (id: string) =>
    run(async () => {
      if (id !== world.id) await store.openWorld(id)
      enter()
    })
  const add = (make: () => Promise<void>) =>
    run(async () => {
      await make()
      enter()
    }, t('The new world could not be saved.'))
  const bring = (chosen: File) =>
    run(async () => {
      const { missingImages, dropped } = await importWorld(store, chosen)
      const left = [
        missingImages && t('Pictures that could not be brought along: {n}.', { n: missingImages }),
        dropped && t('Links to things the file does not contain, which were left out: {n}.', { n: dropped }),
      ].filter(Boolean)
      if (!left.length) return enter()
      await list()
      setMessage({ bad: false, text: [t('Imported.'), ...left].join(' ') })
    })
  const remove = (id: string) =>
    run(async () => {
      // One world is always open, so another has to take its place first.
      if (id === world.id) await store.openWorld(worlds!.find((w) => w.id !== id)!.id)
      await store.repository.deleteWorld(id)
      setRemoving(null)
      await list()
    })

  return (
    <main className="page home">
      <h1 className="title">{t('Worlds')}</h1>
      {worlds && (
        <ul className="world-cards">
          {worlds.map((w) => (
            <li key={w.id} className="world-card">
              <button className="open-world" disabled={busy} onClick={() => void open(w.id)}>
                <strong>{w.name || t('Untitled world')}</strong>
                {w.changedAt && <small>{t('Changed {date}', { date: day(w.changedAt) })}</small>}
              </button>
              {worlds.length > 1 && (
                <span className="remove-world">
                  {removing === w.id ? (
                    <>
                      <button className="text danger" autoFocus disabled={busy} onClick={() => void remove(w.id)}>{t('Delete for good')}</button>
                      <button className="text" onClick={() => setRemoving(null)}>{t('Cancel')}</button>
                    </>
                  ) : (
                    <button className="text danger" aria-label={t('Delete {name}', { name: w.name || t('Untitled world') })} onClick={() => setRemoving(w.id)}>{t('Delete')}</button>
                  )}
                </span>
              )}
            </li>
          ))}
          <li className="world-card new">
            {naming ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const name = String(new FormData(e.currentTarget).get('name')).trim()
                  void add(() => store.addWorld(blankWorld(name || t('New world'), store.lang)))
                }}
              >
                <input name="name" aria-label={t('Name of the new world')} placeholder={t('Name of the new world')} autoComplete="off" autoFocus />
                <p>
                  <button type="submit" disabled={busy}>{t('Create')}</button>
                  <button type="button" className="text" onClick={() => setNaming(false)}>{t('Cancel')}</button>
                </p>
              </form>
            ) : (
              <button className="open-world" disabled={busy} onClick={() => setNaming(true)}>
                <Icon name="plus" size={22} />
                {t('New world')}
              </button>
            )}
          </li>
        </ul>
      )}
      <p className="add-world">
        <button className="text" disabled={busy} title={t('An imported world is added beside the others and never replaces one.')} onClick={() => file.current?.click()}>{t('Import a file')}</button>
        <button className="text" disabled={busy} onClick={() => void add(() => addSample(store))}>{t('Add the sample world')}</button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          aria-label={t('World file')}
          hidden
          onChange={(e) => {
            const chosen = e.target.files?.[0]
            e.target.value = ''
            if (chosen) void bring(chosen)
          }}
        />
      </p>
      {busy && <p className="quiet" role="status">{t('Loading…')}</p>}
      {message && <p className={message.bad ? 'error' : undefined} role={message.bad ? 'alert' : 'status'}>{message.text}</p>}
    </main>
  )
}

const day = (when: string) => new Date(when).toLocaleDateString(appLang() === 'zh' ? 'zh-CN' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
