import { t } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import { addArt, artOf, boardOf, LARGE, moveArt, nameArt, primaryArt, removeArt, replaceArt, swapArt, withArt } from '../data/art'
import { LANGS, type Lang } from '../data/text'
import { prepareImage } from '../data/image'
import { mainName, type ArtVersion, type Entry } from '../data/types'
import { useCanon, useImageUrl } from './context'
import { Icon } from './Icon'
import { useReorder } from './useReorder'

const versionName = (version: ArtVersion, i: number) => version.name.trim() || t('Version {n}', { n: i + 1 })

/** The two views a place is usually drawn in, in the language asked for. */
const VIEWS = [(lang?: Lang) => t('Human view', {}, lang), (lang?: Lang) => t('Top-down view', {}, lang)]

/**
 * The optional concept art of an entry: its primary version, and all versions below it. Click, drop or paste to add one.
 * On the board of a place, the first two are shown large, and the others below them.
 */
export function EntryImage({ entry, board }: { entry: Entry; board?: boolean }) {
  const { store, lang } = useCanon()
  const versions = board ? boardOf(entry) : artOf(entry)
  const primary = primaryArt(entry)
  const main = versions.find((v) => v.imageId === primary)
  const url = useImageUrl(primary)
  const input = useRef<HTMLInputElement>(null)
  /** The version a chosen file takes the place of, or null to add one. */
  const replacing = useRef<string | null>(null)
  /** What to call the picture that is being chosen. */
  const naming = useRef('')
  /** The version seen in full size. One that was just added is ready to be named. */
  const [open, setOpen] = useState<{ id: string; naming?: boolean } | null>(null)
  /** The last thing that can be undone here, and the version it brings back. */
  const [changed, setChanged] = useState<{ undo: typeof store.undo; id: string } | null>(null)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)

  const choose = (replace: string | null, name = '') => {
    replacing.current = replace
    naming.current = name
    input.current!.multiple = !replace && !name
    input.current!.click()
  }
  const use = async (files: File[], replace: string | null = null, name = '') => {
    if (!files.length) return
    const pictures = files.filter((f) => f.type.startsWith('image/'))
    const saved = await Promise.allSettled(pictures.map(async (f) => store.addImage(await prepareImage(f))))
    const ids = saved.flatMap((s) => (s.status === 'fulfilled' ? [s.value] : []))
    setError(pictures.length < files.length ? t('That file is not an image.') : ids.length < files.length ? t('Canon could not read that image.') : '')
    // The entry may have changed while the pictures were being saved.
    const now = store.get(entry.id)
    if (!now || !ids.length) return
    if (replace) {
      store.updateEntry(entry.id, replaceArt(now, replace, ids[0]), t('Replaced a picture.'))
      setChanged({ undo: store.undo, id: replace })
      setOpen((o) => (o?.id === replace ? { id: ids[0] } : o))
    } else {
      const added = addArt(now, ids)
      store.updateEntry(entry.id, name ? nameArt(added, ids[0], name) : added)
      // Names tell versions apart, so they matter from the second one on.
      if (!name && artOf(now).length + ids.length > 1) setOpen({ id: ids[0], naming: true })
    }
  }
  const remove = (version: ArtVersion) => {
    const i = versions.findIndex((v) => v.imageId === version.imageId)
    const next = versions[i + 1] ?? versions[i - 1]
    store.updateEntry(entry.id, removeArt(entry, version.imageId), t('Deleted {name}.', { name: versionName(version, i) }))
    setChanged({ undo: store.undo, id: version.imageId })
    setOpen((o) => o && next && { id: next.imageId })
  }
  const useRefFn = useRef(use)
  useRefFn.current = use

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
      if (!files.length) return
      e.preventDefault()
      void useRefFn.current(files)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [])

  const large = board ? versions.slice(0, LARGE) : []
  const reorder = (id: string, to: string) => store.updateEntry(entry.id, (board ? swapArt : moveArt)(store.get(entry.id)!, id, to))
  const strip = (current?: string) => (
    <Versions versions={current || !board ? versions : versions.slice(LARGE)} from={current || !board ? 0 : LARGE} marked={board ? large.map((v) => v.imageId) : [primary]} current={current} board={board} onMove={reorder} onOpen={(id) => setOpen({ id })} onAdd={() => choose(null)} />
  )
  const lightbox = open && main && (
    <Lightbox
      entry={entry}
      versions={versions}
      primary={primary}
      open={open}
      board={board}
      error={error}
      undoTo={changed && changed.undo === store.undo ? changed.id : undefined}
      onShow={(id) => setOpen({ id })}
      onReplace={choose}
      onRemove={remove}
      onClose={() => setOpen(null)}
    >
      {strip(open.id)}
    </Lightbox>
  )
  const unused = VIEWS.filter((view) => !versions.some((v) => LANGS.some((l) => v.name.trim() === view(l))))
  return (
    <div
      className={`entry-image${board ? ' board' : ''}${over ? ' over' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(false)
        void use([...e.dataTransfer.files])
      }}
    >
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void use([...(e.target.files ?? [])], replacing.current, naming.current)
          e.target.value = ''
        }}
      />
      {board ? (
        <>
          <div className="large-art" data-count={large.length}>
            {large.map((v, i) => (
              <LargeArt key={v.imageId} version={v} name={versionName(v, i)} onMove={reorder} onOpen={() => setOpen({ id: v.imageId })} onReplace={() => choose(v.imageId)} onRemove={() => remove(v)} />
            ))}
            {/* Offers the usual views that are not there yet, and past those any other one. */}
            {Array.from({ length: LARGE - large.length }, (_, i) => (
              <button key={i} className="picture empty" onClick={() => choose(null, unused[i]?.(lang))}>
                <Icon name="image" size={22} />
                <span>{unused[i] ? t('Add: {name}', { name: unused[i]() }) : t('Add another picture')}</span>
                <small>{t('Click, drop or paste')}</small>
              </button>
            ))}
          </div>
          {versions.length > LARGE ? strip() : versions.length === LARGE && <button className="text" onClick={() => choose(null)}>{t('Add another picture')}</button>}
          {lightbox}
        </>
      ) : main ? (
        <>
          <div className="primary-art">
            <button className="picture" aria-label={t('View the concept art of {name}', { name: mainName(entry, lang) })} onClick={() => setOpen({ id: main.imageId })}>
              {url && <img src={url} alt="" draggable={false} />}
            </button>
            <div className="image-actions">
              <button onClick={() => choose(main.imageId)}>{t('Replace')}</button>
              <button onClick={() => remove(main)}>{t('Remove')}</button>
            </div>
          </div>
          {versions.length > 1 ? (
            strip()
          ) : (
            <p className="only-version">
              <span>{main.name}</span>
              <button className="text" onClick={() => choose(null)}>{t('Add another version')}</button>
            </p>
          )}
          {lightbox}
        </>
      ) : (
        <button className="picture empty" onClick={() => choose(null)}>
          <Icon name="image" size={22} />
          <span>{t('Add concept art')}</span>
          <small>{t('Click, drop or paste')}</small>
        </button>
      )}
      {error && !open && <small className="error" role="alert">{error}</small>}
    </div>
  )
}

const DRAG = 'application/x-canon-art'

interface LargeProps {
  version: ArtVersion
  name: string
  onMove(id: string, to: string): void
  onOpen(): void
  onReplace(): void
  onRemove(): void
}

/** A picture on the board of a place, shown whole. Dragging another one onto it trades their places. */
function LargeArt({ version, name, onMove, onOpen, onReplace, onRemove }: LargeProps) {
  const url = useImageUrl(version.imageId)
  const { target, drag } = useReorder(DRAG, onMove)
  return (
    <figure className={`primary-art${target ? ' over' : ''}`} {...drag(version.imageId)}>
      <button className="picture" aria-label={t('View {name}', { name })} onClick={onOpen}>
        {url && <img src={url} alt={name} draggable={false} />}
      </button>
      <div className="image-actions">
        <button onClick={onReplace}>{t('Replace')}</button>
        <button onClick={onRemove}>{t('Remove')}</button>
      </div>
      <figcaption>{name}</figcaption>
    </figure>
  )
}

interface VersionsProps {
  versions: ArtVersion[]
  /** How many versions come before these, which the ones without a name are counted by. */
  from: number
  /** The primary version, or on the board of a place the ones shown large. */
  marked: (string | undefined)[]
  board?: boolean
  onMove(id: string, to: string): void
  /** The one being looked at, in full size. */
  current?: string
  onOpen(id: string): void
  onAdd(): void
}

/** A small picture of every version with its name. Dragging one changes the order. */
function Versions({ versions, from, marked, board, current, onMove, onOpen, onAdd }: VersionsProps) {
  const { target, drag } = useReorder(DRAG, onMove)
  return (
    <div className="versions" role="group" aria-label={t('Versions of the concept art')}>
      {versions.map((v, i) => (
        <button key={v.imageId} className={`version${target === v.imageId ? ' over' : ''}`} aria-current={v.imageId === current || undefined} title={versionName(v, from + i)} onClick={() => onOpen(v.imageId)} {...drag(v.imageId)}>
          <Thumbnail id={v.imageId} />
          {marked.includes(v.imageId) && <span className="primary-mark" role="img" aria-label={board ? t('Shown large') : t('Primary version')}><Icon name="star" size={12} /></span>}
          <span className={`version-name${v.name.trim() ? '' : ' quiet'}`}>{versionName(v, from + i)}</span>
        </button>
      ))}
      <button className="version add" onClick={onAdd}>
        <span className="thumbnail"><Icon name="plus" size={16} /></span>
        <span className="version-name">{t('Add')}</span>
      </button>
    </div>
  )
}

function Thumbnail({ id }: { id: string }) {
  const url = useImageUrl(id)
  return <span className="thumbnail">{url && <img src={url} alt="" draggable={false} />}</span>
}

interface LightboxProps {
  entry: Entry
  versions: ArtVersion[]
  primary: string | undefined
  open: { id: string; naming?: boolean }
  /** For a place, which shows several large instead of having one primary version. */
  board?: boolean
  error: string
  /** Set when the last change can be undone, to the version that this brings back. */
  undoTo: string | undefined
  onShow(id: string): void
  onReplace(id: string): void
  onRemove(version: ArtVersion): void
  onClose(): void
  /** The small pictures of all versions. */
  children: React.ReactNode
}

/** One version in full size, with a way to every other one. */
function Lightbox({ entry, versions, primary, open, board, error, undoTo, onShow, onReplace, onRemove, onClose, children }: LightboxProps) {
  const { store, lang } = useCanon()
  const dialog = useRef<HTMLDialogElement>(null)
  const name = useRef<HTMLInputElement>(null)
  // A version that is no longer there gives way to the first.
  const at = Math.max(0, versions.findIndex((v) => v.imageId === open.id))
  const version = versions[at]
  const url = useImageUrl(version.imageId)
  const step = (by: number) => versions.length > 1 && onShow(versions[(at + by + versions.length) % versions.length].imageId)

  useEffect(() => dialog.current!.showModal(), [])
  useEffect(() => {
    if (open.naming) name.current!.focus()
    dialog.current!.querySelector('.version[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [open])
  const stepRef = useRef(step)
  stepRef.current = step
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!by || e.target === name.current || e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      stepRef.current(by)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])

  return (
    <dialog ref={dialog} className="lightbox" aria-label={t('Concept art of {name}', { name: mainName(entry, lang) })} onClose={onClose}>
      <button className="close" aria-label={t('Close')} onClick={() => dialog.current!.close()}>
        <Icon name="close" size={20} />
      </button>
      <div className="stage" onClick={(e) => e.target === e.currentTarget && dialog.current!.close()}>
        {url && <img key={url} src={url} alt={versionName(version, at)} draggable={false} />}
        {versions.length > 1 && (
          <>
            <button className="step back" aria-label={t('Previous version')} onClick={() => step(-1)}><Icon name="chevron" size={26} /></button>
            <button className="step" aria-label={t('Next version')} onClick={() => step(1)}><Icon name="chevron" size={26} /></button>
          </>
        )}
      </div>
      <div className="version-line">
        <input
          ref={name}
          aria-label={t('Name of this version')}
          placeholder={t('Name this version')}
          value={version.name}
          onChange={(e) => store.updateEntry(entry.id, nameArt(entry, version.imageId, e.target.value))}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
        />
        <p className="version-actions">
          <span className="quiet" role="status">{at + 1} / {versions.length}</span>
          {board && at < LARGE ? (
            <span className="is-primary"><Icon name="star" size={14} />{t('Shown large')}</span>
          ) : board ? (
            <button onClick={() => store.updateEntry(entry.id, swapArt(entry, version.imageId, versions[LARGE - 1].imageId))}>{t('Show large')}</button>
          ) : version.imageId === primary ? (
            <span className="is-primary"><Icon name="star" size={14} />{t('Primary version')}</span>
          ) : (
            <button onClick={() => store.updateEntry(entry.id, withArt(versions, version.imageId))}>{t('Make primary')}</button>
          )}
          <button onClick={() => onReplace(version.imageId)}>{t('Replace')}</button>
          <button onClick={() => onRemove(version)}>{t('Delete')}</button>
        </p>
        {/* Notices lie behind this window, so what can be undone here is offered here. */}
        {undoTo && store.undo && (
          <p role="status">
            {store.undo.label}{' '}
            <button
              className="text"
              onClick={() => {
                store.undoLast()
                onShow(undoTo)
              }}
            >
              {t('Undo')}
            </button>
          </p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      {children}
    </dialog>
  )
}
