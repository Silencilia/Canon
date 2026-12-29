import { known, t } from '../i18n'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { isMutual, other, own, reads, sidesOf, widened, type Side } from '../data/relationKinds'
import type { ClassId } from '../data/taxonomy'
import { classOf, isParticular, mainName, withUnique, type Entry, type Relation } from '../data/types'
import { useCanon } from './context'
import type { Point } from './mapLayout'
import { EntryPicker } from './pickers'
import { NewRelationType } from './RelationTypes'

/** Something that opens over the map at the pointer, and closes on Escape or a click elsewhere. */
function Popover({ at, label, menu, onClose, children }: { at: Point; label: string; menu?: boolean; onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = box.current!
    const observer = new ResizeObserver(() => setSize({ width: el.offsetWidth, height: el.offsetHeight }))
    observer.observe(el)
    if (!el.contains(document.activeElement)) (el.querySelector<HTMLElement>('button') ?? el).focus()
    return () => observer.disconnect()
  }, [])
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const down = (e: PointerEvent) => !box.current!.contains(e.target as Node) && close.current()
    window.addEventListener('pointerdown', down, true)
    return () => window.removeEventListener('pointerdown', down, true)
  }, [])
  return (
    <div
      ref={box}
      className={menu ? 'map-menu' : 'map-form'}
      role={menu ? 'menu' : 'dialog'}
      aria-label={label}
      tabIndex={-1}
      // Kept inside the map, however close to its edge the pointer was.
      style={{ '--x': `${at.x}px`, '--y': `${at.y}px`, '--w': `${size.width}px`, '--h': `${size.height}px` } as CSSProperties}
      onContextMenu={(e) => menu && e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
        if (!menu || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
        e.preventDefault()
        const items = [...box.current!.querySelectorAll('button')]
        const step = e.key === 'ArrowDown' ? 1 : -1
        items.at((items.indexOf(document.activeElement as HTMLButtonElement) + step) % items.length)?.focus()
      }}
    >
      {children}
    </div>
  )
}

export interface MenuItem {
  label: string
  danger?: boolean
  pick(): void
}

export function MapMenu({ at, label, items, onClose }: { at: Point; label: string; items: MenuItem[]; onClose(): void }) {
  return (
    <Popover at={at} label={label} menu onClose={onClose}>
      <p>{label}</p>
      {items.map((item) => (
        <button
          key={item.label}
          role="menuitem"
          className={item.danger ? 'danger' : undefined}
          onClick={() => {
            onClose()
            item.pick()
          }}
        >
          {item.label}
        </button>
      ))}
    </Popover>
  )
}

/**
 * Chooses the class and type of a relation drawn on the map, and first the entry
 * at its other end when the line was dropped on an empty spot. Several entries
 * can be related to the same one at once.
 */
export function RelationPicker({ at, from, to, current, classes, onTarget, onPick, onClose }: {
  at: Point
  from: Entry[]
  to?: Entry
  /** The relation being changed, if it is not a new one. */
  current?: Relation
  /** The classes that the map can show. */
  classes: ClassId[]
  onTarget(entry: Entry): void
  onPick(side: Side): void
  onClose(): void
}) {
  const { store, world, lang } = useCanon()
  const [chosen, setChosen] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [naming, setNaming] = useState(false)
  const name = from.length === 1 ? mainName(from[0], lang) : t('{n} entries', { n: from.length })

  if (!to) {
    // Only one-of-a-kind things are on the map, and an entry cannot relate to itself.
    const exclude = world.entries.filter((e) => !isParticular(world, e) || from.includes(e)).map((e) => e.id)
    return (
      <Popover at={at} label={t('New relation')} onClose={onClose}>
        <h3>{t('Relate {name} to', { name })}</h3>
        <EntryPicker
          autoFocus
          label={t('Related entry')}
          placeholder={t('Find or create an entry')}
          classes={classes}
          exclude={exclude}
          onPick={(e) => {
            if (!isParticular(store.snapshot(), e)) store.updateEntry(e.id, withUnique(store.snapshot(), e, true))
            onTarget(store.get(e.id)!)
          }}
        />
      </Popover>
    )
  }

  const mine = [...new Set(from.map((e) => classOf(world, e)!))]
  const theirs = [classOf(world, to)!]
  const sides = sidesOf(world)
  const fits = (s: Side) => mine.every((c) => own(s).includes(c)) && theirs.every((c) => other(s).includes(c))
  const isCurrent = (s: Side) => current?.typeId === s.type.id && (isMutual(s.type) || s.forward === (current.from === from[0].id))
  const families = world.relationFamilies
  const family =
    families.find((f) => f.id === chosen) ??
    families.find((f) => sides.some((s) => s.type.familyId === f.id && isCurrent(s))) ??
    families.find((f) => sides.some((s) => s.type.familyId === f.id && fits(s))) ??
    families[0]
  const inFamily = sides.filter((s) => s.type.familyId === family.id)
  const shown = inFamily.filter((s) => more || fits(s) || isCurrent(s))
  const pick = (s: Side) => {
    // Choosing a type that these classes could not use before allows it from now on.
    if (!fits(s)) store.patch('relationTypes', s.type.id, widened(s, mine, theirs))
    onPick(s)
  }
  return (
    <Popover at={at} label={current ? t('Change relation') : t('New relation')} onClose={onClose}>
      <h3>
        {name} <span className="quiet">{t('and')}</span> {mainName(to, lang)}
      </h3>
      <div className="relation-classes" role="group" aria-label={t('Class of relation')}>
        {families.map((f) => (
          <button
            key={f.id}
            data-colour={f.colour}
            aria-pressed={f === family}
            onClick={() => {
              setChosen(f.id)
              setNaming(false)
              setMore(false)
            }}
          >
            <i />
            {known(f.name)}
          </button>
        ))}
      </div>
      {naming ? (
        <NewRelationType key={family.id} words="" from={mine} familyId={family.id} onCancel={() => setNaming(false)} onCreate={(type) => pick({ type, forward: true })} />
      ) : (
        <div className="relation-choices" role="group" aria-label={t('Type of relation')}>
          <p className="quiet">{from.length === 1 ? `${name}…` : t('Each of them…')}</p>
          {shown.map((s) => (
            <button key={`${s.type.id}-${s.forward}`} aria-pressed={isCurrent(s)} onClick={() => pick(s)}>
              {reads(s)}
              {!fits(s) && <small>{t('Not used here yet')}</small>}
            </button>
          ))}
          {!shown.length && <p className="quiet">{t('Nothing in this class links these two yet.')}</p>}
          <p className="more">
            <button className="text" onClick={() => setNaming(true)}>{t('New type')}</button>
            {shown.length < inFamily.length && <button className="text" onClick={() => setMore(true)}>{t('Show every type')}</button>}
          </p>
        </div>
      )}
    </Popover>
  )
}
