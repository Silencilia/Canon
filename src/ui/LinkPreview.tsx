import { t } from '../i18n'
import { useEffect, useState } from 'react'
import { formatRange } from '../data/dates'
import { shown } from '../data/text'
import { isUnwritten, mainName, typeName } from '../data/types'
import { useCanon, useImageUrl } from './context'

const WIDTH = 290

/** The card shown while the pointer rests on a link or a mark that stands for an entry. */
export function LinkPreview() {
  const { store, world, lang } = useCanon()
  const [at, setAt] = useState<{ id: string; left: number; top?: number; bottom?: number } | null>(null)
  const entry = store.get(at?.id)
  const url = useImageUrl(entry?.imageId)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const hide = () => {
      clearTimeout(timer)
      setAt(null)
    }
    const over = (e: MouseEvent) => {
      hide()
      const link = (e.target as Element | null)?.closest?.<HTMLElement>('[data-entry-id]')
      const id = link?.dataset.entryId
      if (!link || !id) return
      timer = setTimeout(() => {
        const box = link.getBoundingClientRect()
        const left = Math.max(8, Math.min(box.left, window.innerWidth - WIDTH - 10))
        setAt({ id, left, ...(box.bottom > window.innerHeight - 220 ? { bottom: window.innerHeight - box.top + 6 } : { top: box.bottom + 6 }) })
      }, 350)
    }
    document.addEventListener('mouseover', over)
    document.addEventListener('keydown', hide)
    document.addEventListener('mousedown', hide)
    window.addEventListener('scroll', hide, true)
    return () => {
      hide()
      document.removeEventListener('mouseover', over)
      document.removeEventListener('keydown', hide)
      document.removeEventListener('mousedown', hide)
      window.removeEventListener('scroll', hide, true)
    }
  }, [])

  if (!at || !entry) return null
  const when = formatRange(entry.start, entry.end, world.calendars)
  return (
    <div className="preview" style={{ left: at.left, top: at.top, bottom: at.bottom, width: WIDTH }}>
      {url && <img src={url} alt="" />}
      <div>
        <strong>{mainName(entry, lang)}</strong>
        <small>{[typeName(world, entry), when].filter(Boolean).join(t(', '))}</small>
        <p>{shown(entry, lang, 'summary') || (isUnwritten(entry) ? t('Nothing written yet.') : t('No summary yet.'))}</p>
      </div>
    </div>
  )
}
