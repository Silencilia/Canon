import { t } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import { makeBackup, restoreBackup } from '../data/backup'
import type { WorldInfo } from '../data/repository'
import { blankWorld } from '../data/sample'
import { useCanon } from './context'
import { Icon } from './Icon'

/** Everything about whole worlds: naming, switching, adding and backing up. */
export function Worlds({ onClose }: { onClose(): void }) {
  const { store, world, go, setAsOf } = useCanon()
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [others, setOthers] = useState<WorldInfo[]>([])
  const [removing, setRemoving] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => dialog.current?.showModal(), [])
  useEffect(() => {
    void store.repository.worlds().then((all) => setOthers(all.filter((w) => w.id !== world.id)))
  }, [store, world.id])

  const leave = async (move: Promise<void>, failure: string) => {
    try {
      await move
      setAsOf(null)
      go({ entryId: undefined, sceneId: undefined })
      dialog.current?.close()
    } catch {
      setError(failure)
    }
  }
  const save = async () => {
    const url = URL.createObjectURL(await makeBackup(store))
    const a = document.createElement('a')
    a.href = url
    a.download = `canon-backup-${new Date().toISOString().slice(0, 10)}.json`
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
          <button title={t('Download one file with everything, images included')} onClick={() => void save()}>{t('Back up')}</button>
          <button onClick={() => file.current?.click()}>{t('Open a backup')}</button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            aria-label={t('Backup file')}
            hidden
            onChange={(e) => {
              const chosen = e.target.files?.[0]
              e.target.value = ''
              if (chosen) void leave(restoreBackup(store, chosen), t('That file is not a Canon backup.'))
            }}
          />
        </p>
        <h3>{t('Other worlds')}</h3>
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
        <button onClick={() => void leave(store.addWorld(blankWorld(t('New world'), store.lang)), t('The new world could not be saved.'))}>{t('New empty world')}</button>
        {store.repository.signOut && (
          <p className="sign-out">
            <button className="text" onClick={() => void store.flush().then(() => store.repository.signOut!())}>{t('Sign out')}</button>
          </p>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </dialog>
  )
}
