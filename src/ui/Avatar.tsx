import { t } from '../i18n'
import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react'
import { cutSquare } from '../data/image'
import { classOf, mainName, type Entry } from '../data/types'
import { useCanon, useImageUrl } from './context'
import { Icon } from './Icon'

/** The entry's avatar in a small circle, to stand before its name. Nothing when it has none. */
export function Avatar({ entry }: { entry: Entry }) {
  const { world } = useCanon()
  const url = useImageUrl(entry.avatarId)
  return url && <img className="avatar" data-class={classOf(world, entry)} src={url} alt="" draggable={false} />
}

/** The avatar, or a dot in the colour of the class for an entry that has none. */
export function AvatarOrDot({ entry }: { entry: Entry }) {
  return entry.avatarId ? <Avatar entry={entry} /> : <i className="dot" />
}

/** The avatar before the title on an entry's own page, where it is set. */
export function AvatarField({ entry }: { entry: Entry }) {
  const { store, world, lang } = useCanon()
  const url = useImageUrl(entry.avatarId)
  const button = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  /** A picture that was just chosen, before its square is cut out. */
  const [chosen, setChosen] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)

  const choose = (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return setError(t('That file is not an image.'))
    setError('')
    setChosen(URL.createObjectURL(file))
    if (!dialog.current!.open) dialog.current!.showModal()
  }
  useEffect(() => () => void (chosen && URL.revokeObjectURL(chosen)), [chosen])

  const save = async (picture: Blob) => {
    try {
      store.updateEntry(entry.id, { avatarId: await store.addImage(picture) })
      dialog.current?.close()
    } catch {
      setError(t('Canon could not save that image.'))
    }
  }
  const chooseRef = useRef(choose)
  chooseRef.current = choose
  useEffect(() => {
    // Pasting anywhere else on the page sets the concept art, so this one has to come first.
    const paste = (e: ClipboardEvent) => {
      if (!dialog.current?.open && document.activeElement !== button.current) return
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      if (!file) return
      e.preventDefault()
      e.stopPropagation()
      chooseRef.current(file)
    }
    document.addEventListener('paste', paste, true)
    return () => document.removeEventListener('paste', paste, true)
  }, [])

  const drop = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      setOver(true)
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      setOver(false)
      choose(e.dataTransfer.files[0])
    },
  }
  const label = entry.avatarId ? t('Avatar of {name}', { name: mainName(entry, lang) }) : t('Add an avatar')
  return (
    <div className="avatar-field" data-class={classOf(world, entry)} {...drop}>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          choose(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <button
        ref={button}
        className={`avatar-slot${entry.avatarId ? '' : ' empty'}${over ? ' over' : ''}`}
        aria-label={label}
        title={entry.avatarId ? label : `${label}\n${t('Click, drop or paste')}`}
        onClick={() => (entry.avatarId ? dialog.current?.showModal() : input.current?.click())}
      >
        {entry.avatarId ? url && <img src={url} alt="" /> : <Icon name="image" size={20} />}
      </button>
      {error && !dialog.current?.open && <small className="error" role="alert">{error}</small>}
      <dialog
        ref={dialog}
        className="world-window avatar-window"
        aria-label={label}
        onClose={() => {
          setChosen(null)
          setError('')
        }}
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
      >
        <div>
          <button className="close" aria-label={t('Close')} onClick={() => dialog.current?.close()}>
            <Icon name="close" size={16} />
          </button>
          {chosen ? (
            <Cropper
              key={chosen}
              src={chosen}
              onUse={(picture) => void save(picture)}
              onCancel={() => dialog.current?.close()}
              onFail={() => {
                setChosen(null)
                setError(t('Canon could not read that image.'))
              }}
            />
          ) : (
            <>
              {url && <img className="avatar-large" src={url} alt={label} />}
              <p className="actions">
                <button onClick={() => input.current?.click()}>{entry.avatarId ? t('Replace') : t('Add an avatar')}</button>
                {entry.avatarId && (
                  <button
                    onClick={() => {
                      store.updateEntry(entry.id, { avatarId: undefined })
                      dialog.current?.close()
                    }}
                  >
                    {t('Remove')}
                  </button>
                )}
              </p>
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      </dialog>
    </div>
  )
}

/** The side of the frame, in pixels of the screen. */
const FRAME = 260
const MAX_ZOOM = 5

/** Chooses which square of a picture to keep, by dragging it behind a round frame. */
function Cropper({ src, onUse, onCancel, onFail }: { src: string; onUse(picture: Blob): void; onCancel(): void; onFail(): void }) {
  const image = useRef<HTMLImageElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  /** The point of the picture in the middle of the frame, from 0 to 1 each way. */
  const [middle, setMiddle] = useState({ x: 0.5, y: 0.5 })
  const drag = useRef<{ x: number; y: number } | null>(null)

  /** How large the picture is drawn. At its smallest it just covers the frame. */
  const drawn = (z: number) => {
    const scale = size ? (FRAME / Math.min(size.width, size.height)) * z : 0
    return { width: (size?.width ?? 0) * scale, height: (size?.height ?? 0) * scale, scale }
  }
  /** Keeps the frame filled. */
  const within = (at: number, length: number) => Math.min(1 - FRAME / 2 / length, Math.max(FRAME / 2 / length, at))
  const { width, height, scale } = drawn(zoom)
  const show = (z: number, x: number, y: number) => {
    const next = Math.min(MAX_ZOOM, Math.max(1, z))
    const d = drawn(next)
    setZoom(next)
    setMiddle({ x: within(x, d.width), y: within(y, d.height) })
  }
  const move = (dx: number, dy: number) => show(zoom, middle.x - dx / width, middle.y - dy / height)

  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => {
    e.preventDefault()
    show(zoom * Math.exp(-e.deltaY * 0.0015), middle.x, middle.y)
  }
  useEffect(() => {
    const el = frame.current!
    const on = (e: WheelEvent) => wheel.current(e)
    el.addEventListener('wheel', on, { passive: false })
    return () => el.removeEventListener('wheel', on)
  }, [])

  const left = FRAME / 2 - middle.x * width
  const top = FRAME / 2 - middle.y * height
  const use = async () => {
    try {
      onUse(await cutSquare(image.current!, { x: -left / scale, y: -top / scale, side: FRAME / scale }))
    } catch {
      onFail()
    }
  }
  const STEPS: Record<string, [number, number]> = { ArrowLeft: [8, 0], ArrowRight: [-8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }
  return (
    <>
      <div
        ref={frame}
        className="cropper"
        style={{ width: FRAME, height: FRAME }}
        tabIndex={0}
        role="group"
        aria-label={t('Drag to choose what the circle shows')}
        onKeyDown={(e) => {
          const step = STEPS[e.key]
          if (!step) return
          e.preventDefault()
          move(...step)
        }}
        onPointerDown={(e: PointerEvent) => {
          drag.current = { x: e.clientX, y: e.clientY }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!drag.current) return
          move(e.clientX - drag.current.x, e.clientY - drag.current.y)
          drag.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <img
          ref={image}
          src={src}
          alt=""
          draggable={false}
          style={{ width, height, left, top }}
          onLoad={(e) => {
            const { naturalWidth, naturalHeight } = e.currentTarget
            if (naturalWidth && naturalHeight) setSize({ width: naturalWidth, height: naturalHeight })
            else onFail()
          }}
          onError={onFail}
        />
      </div>
      <p className="quiet">{t('Drag to choose what the circle shows')}</p>
      <label className="crop-zoom">
        {t('Zoom')}
        <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => show(e.target.valueAsNumber, middle.x, middle.y)} />
      </label>
      <p className="actions">
        <button disabled={!size} onClick={() => void use()}>{t('Use as avatar')}</button>
        <button className="text" onClick={onCancel}>{t('Cancel')}</button>
      </p>
    </>
  )
}
