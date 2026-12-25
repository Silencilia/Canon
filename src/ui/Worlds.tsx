import { t } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import { addSample, exportWorld, importWorld, type Imported } from '../data/worldFile'
import type { WorldInfo } from '../data/repository'
import { blankWorld } from '../data/sample'
import { useCanon } from './context'
import { Icon } from './Icon'

/** Everything about whole worlds: naming, switching, adding, exporting and importing. */
export function Worlds({ onClose }: { onClose(): void }) {
  const { store, world, go, setAsOf } = useCanon()
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [others, setOthers] = useState<WorldInfo[]>([])
  const [removing, setRemoving] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => dialog.current?.showModal(), [])
  useEffect(() => {
    void store.repository.worlds().then((all) => setOthers(all.filter((w) => w.id !== world.id)))
  }, [store, world.id])

  /** Opens another world. The window stays open only when there is something to say. */
  const leave = async (move: Promise<Imported | void>, failure?: string) => {
    setBusy(true)
    setError('')
    setDone('')
    try {
      const found = await move
      setAsOf(null)
      go({ entryId: undefined, sceneId: undefined })
      const left = [
        found?.missingImages && t('Pictures that could not be brought along: {n}.', { n: found.missingImages }),
        found?.dropped && t('Links to things the file does not contain, which were left out: {n}.', { n: found.dropped }),
      ].filter(Boolean)
      if (left.length) setDone([t('Imported.'), ...left].join(' '))
      else dialog.current?.close()
    } catch (e) {
      setError(failure ?? (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const save = async () => {
    setError('')
    const { file, name, missingImages } = await exportWorld(store)
    setDone(missingImages ? t('Pictures that could not be brought along: {n}.', { n: missingImages }) : '')
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  const remove = async (id: string) => {
    await store.repository.deleteWorld(id)
    setOthers(others.filter((w) => w.id !== id))
  }

  return (
    <dialog ref={dialog} className="worlds" aria-label={t('Worlds')} onClose={onClose} onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}>
      <div>
        <button className="close" aria-label={t('Close')} onClick={() => dialog.current?.close()}>
          <Icon name="close" size={16} />
        </button>
        <label>
          {t('This world')}
          <input className="peek-title" value={world.name} placeholder={t('Untitled world')} onChange={(e) => store.change((w) => ({ ...w, name: e.target.value }))} />
        </label>
        <p className="actions">
          <button onClick={() => void save()}>{t('Export')}</button>
          <small className="quiet">{t('One file with everything in this world, pictures included.')}</small>
        </p>
        {others.length > 0 && <h3>{t('Other worlds')}</h3>}
        {others.map((w) => (
          <div key={w.id} className="other-world">
            <button className="row" onClick={() => void leave(store.openWorld(w.id), t('That world could not be opened.'))}>
              {w.name || t('Untitled world')}
            </button>
            {removing === w.id ? (
              <button className="text danger" onClick={() => void remove(w.id)}>{t('Delete for good')}</button>
            ) : (
              <button className="text" aria-label={t('Delete {name}', { name: w.name })} onClick={() => setRemoving(w.id)}>{t('Delete')}</button>
            )}
          </div>
        ))}
        <h3>{t('Add a world')}</h3>
        <p className="actions">
          <button disabled={busy} onClick={() => file.current?.click()}>{t('Import a file')}</button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            aria-label={t('World file')}
            hidden
            onChange={(e) => {
              const chosen = e.target.files?.[0]
              e.target.value = ''
              if (chosen) void leave(importWorld(store, chosen))
            }}
          />
          <button disabled={busy} onClick={() => void leave(store.addWorld(blankWorld(t('New world'), store.lang)), t('The new world could not be saved.'))}>{t('New empty world')}</button>
          <button disabled={busy} onClick={() => void leave(addSample(store), t('The new world could not be saved.'))}>{t('Sample world')}</button>
        </p>
        <p className="quiet about">{t('An imported world is added beside the others and never replaces one.')}</p>
        {store.repository.signOut && (
          <p className="sign-out">
            <button className="text" onClick={() => void store.flush().then(() => store.repository.signOut!())}>{t('Sign out')}</button>
          </p>
        )}
        {busy && <p className="quiet" role="status">{t('Loading…')}</p>}
        {done && <p role="status">{done}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </dialog>
  )
}
