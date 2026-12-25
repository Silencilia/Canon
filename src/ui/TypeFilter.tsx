import { known, t } from '../i18n'
import { useEffect, useRef, type ReactNode } from 'react'
import { CLASSES, type ClassId } from '../data/taxonomy'
import { useCanon, usePreference } from './context'
import { Icon } from './Icon'

/** Hidden rather than shown types are remembered, so that a new type starts out visible. */
export const useHiddenTypes = (view: string) => usePreference<string[]>(`hidden-types-${view}`, [])

/** Chooses which classes and types a view shows. */
export function TypeFilter({ classes, hidden, onChange, children }: { classes: ClassId[]; hidden: string[]; onChange(hidden: string[]): void; children?: ReactNode }) {
  const { world } = useCanon()
  const box = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) box.current?.removeAttribute('open')
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [])

  const offered = world.types.filter((t) => classes.includes(t.classId))
  const off = offered.filter((t) => hidden.includes(t.id)).length
  const set = (ids: string[], show: boolean) => onChange(show ? hidden.filter((id) => !ids.includes(id)) : [...new Set([...hidden, ...ids])])
  return (
    <details ref={box} className="filter">
      <summary>
        <Icon name="filter" size={16} />
        {t('Filter')}
        {off > 0 && <small>{off === 1 ? t('1 type hidden') : t('{n} types hidden', { n: off })}</small>}
      </summary>
      <div className="filter-panel">
        {classes.map((c) => {
          const types = offered.filter((t) => t.classId === c)
          const ids = types.map((t) => t.id)
          const shown = ids.filter((id) => !hidden.includes(id)).length
          return (
            <fieldset key={c} data-class={c}>
              <label className="check filter-class">
                <input
                  type="checkbox"
                  checked={shown > 0}
                  ref={(el) => {
                    if (el) el.indeterminate = shown > 0 && shown < ids.length
                  }}
                  onChange={() => set(ids, shown < ids.length)}
                />
                <i className="dot" />
                {t(CLASSES[c].name)}
              </label>
              {types.map((t) => (
                <label key={t.id} className="check">
                  <input type="checkbox" checked={!hidden.includes(t.id)} onChange={(e) => set([t.id], e.target.checked)} />
                  {known(t.name)}
                </label>
              ))}
            </fieldset>
          )
        })}
        {children}
        {off > 0 && <button className="text" onClick={() => set(offered.map((t) => t.id), true)}>{t('Show everything')}</button>}
      </div>
    </details>
  )
}
