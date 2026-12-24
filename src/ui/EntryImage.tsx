import { useEffect, useRef, useState } from 'react'
import { prepareImage } from '../data/image'
import { mainName, type Entry } from '../data/types'
import { useCanon, useImageUrl } from './context'
import { Icon } from './Icon'

/** The optional picture on an entry. Click, drop or paste to set it. */
export function EntryImage({ entry }: { entry: Entry }) {
  const { store } = useCanon()
  const url = useImageUrl(entry.imageId)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)

  const use = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('That file is not an image.')
    try {
      const imageId = await store.addImage(await prepareImage(file))
      store.updateEntry(entry.id, { imageId })
      setError('')
    } catch {
      setError('Canon could not read that image.')
    }
  }
  const useRefFn = useRef(use)
  useRefFn.current = use

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      if (!file) return
      e.preventDefault()
      void useRefFn.current(file)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [])

  return (
    <div
      className={`entry-image${over ? ' over' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        void use(e.dataTransfer.files[0])
      }}
    >
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void use(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {entry.imageId ? (
        <>
          <button className="picture" aria-label={`View the image of ${mainName(entry)}`} onClick={() => dialog.current?.showModal()}>
            {url && <img src={url} alt="" />}
          </button>
          <div className="image-actions">
            <button onClick={() => input.current?.click()}>Replace</button>
            <button onClick={() => store.updateEntry(entry.id, { imageId: undefined })}>Remove</button>
          </div>
          <dialog ref={dialog} className="lightbox" onClick={() => dialog.current?.close()}>
            {url && <img src={url} alt={mainName(entry)} />}
          </dialog>
        </>
      ) : (
        <button className="picture empty" onClick={() => input.current?.click()}>
          <Icon name="image" size={22} />
          <span>Add an image</span>
          <small>Click, drop or paste</small>
        </button>
      )}
      {error && <small className="error">{error}</small>}
    </div>
  )
}
