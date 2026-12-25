import { t } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import { exportWorld } from '../data/worldFile'
import { useCanon } from './context'
import { Icon } from './Icon'

/** Names and exports the open world. Everything about the other worlds is on the first page. */
export function WorldWindow({ onClose }: { onClose(): void }) {
  const { store, world } = useCanon()
  const dialog = useRef<HTMLDialogElement>(null)
  const [done, setDone] = useState('')

  useEffect(() => dialog.current?.showModal(), [])

  const save = async () => {
    const { file, name, missingImages } = await exportWorld(store)
    setDone(missingImages ? t('Pictures that could not be brought along: {n}.', { n: missingImages }) : '')
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  return (
    <dialog ref={dialog} className="world-window" aria-label={t('This world')} onClose={onClose} onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}>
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
        {done && <p role="status">{done}</p>}
      </div>
    </dialog>
  )
}
