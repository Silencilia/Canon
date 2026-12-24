import { useState } from 'react'
import { formatDate, parseDate, type WorldDate } from '../data/dates'
import { momentText } from '../data/derive'
import type { ClassId } from '../data/taxonomy'
import { classOf, mainName, typeOf, type Entry, type Moment } from '../data/types'
import { searchNames } from '../linking/match'
import { Combobox, type Option } from './Combobox'
import { useCanon } from './context'
import { Icon } from './Icon'

/** Finds an entry by any of its names, or makes a new one. */
export function EntryPicker({ label, placeholder, classes, createIn = classes, exclude = [], autoFocus, onPick }: {
  label: string
  placeholder: string
  classes: ClassId[]
  /** Classes offered for a new entry, when not every class that can be picked. */
  createIn?: ClassId[]
  exclude?: string[]
  autoFocus?: boolean
  onPick(entry: Entry): void
}) {
  const { store, world } = useCanon()
  const options = (query: string): Option[] => {
    const index = store.index.filter((n) => !exclude.includes(n.entry.id) && classes.includes(classOf(world, n.entry)!))
    const found = searchNames(index, { query, length: 0 }, 7)
    const list: Option[] = found.map((s) => ({
      key: s.entry.id,
      label: mainName(s.entry),
      hint: s.name === mainName(s.entry) ? typeOf(world, s.entry)?.name : s.name,
      pick: () => onPick(s.entry),
    }))
    const name = query.trim()
    if (name && !found.some((s) => s.exact)) {
      for (const classId of createIn) {
        const type = world.types.find((t) => t.id === store.firstType(classId))!
        list.push({ key: `create-${classId}`, label: `Create “${name}”`, hint: type.name, pick: () => onPick(store.createEntry(name, type.id)) })
      }
    }
    return list
  }
  return <Combobox label={label} placeholder={placeholder} autoFocus={autoFocus} options={options} />
}

/** An entry shown as a small button, with an optional way to remove it. */
export function EntryChip({ entry, onRemove, onOpen }: { entry: Entry; onRemove?(): void; onOpen?(): void }) {
  const { go, world } = useCanon()
  return (
    <span className="chip" data-class={classOf(world, entry)}>
      <button className="chip-name" data-entry-id={entry.id} onClick={onOpen ?? (() => go({ entryId: entry.id }))}>
        <i className="dot" />
        {mainName(entry)}
      </button>
      {onRemove && (
        <button className="chip-remove" aria-label={`Remove ${mainName(entry)}`} onClick={onRemove}>
          <Icon name="close" size={12} />
        </button>
      )}
    </span>
  )
}


/** A date typed the way people write dates, read when the field is left. */
export function DateField({ label, value, placeholder = 'Not set', onChange }: {
  label: string
  value: WorldDate | undefined
  placeholder?: string
  onChange(date: WorldDate | undefined): void
}) {
  const { world } = useCanon()
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const shown = value ? formatDate(value, world.calendars) : ''
  const commit = () => {
    if (draft === null || draft.trim() === shown) {
      setDraft(null)
      return setError(false)
    }
    const date = draft.trim() ? parseDate(draft, world.calendars) : undefined
    if (date === null) return setError(true)
    onChange(date)
    setDraft(null)
    setError(false)
  }
  return (
    <span className="date-field">
      <input
        aria-label={label}
        aria-invalid={error || undefined}
        placeholder={placeholder}
        value={draft ?? shown}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) commit()
          if (e.key === 'Escape') {
            setDraft(null)
            setError(false)
          }
        }}
      />
      {error && <small className="error">Canon can’t read that date. Try 1577-03-14, 1577-03, 1577, 1570s, 5th century, {`16 ${world.calendars.at(-1)!.abbr}`} or 1577年3月14日. The day has to exist in that calendar.</small>}
    </span>
  )
}

/** When a relation begins or ends: an event, or a date. */
export function MomentField({ label, value, onChange }: { label: string; value: Moment | undefined; onChange(m: Moment | undefined): void }) {
  const { store, world } = useCanon()
  if (value) {
    return (
      <span className="chip">
        <span className="chip-name">{momentText(value, world)}</span>
        <button className="chip-remove" aria-label={`Clear ${label}`} onClick={() => onChange(undefined)}>
          <Icon name="close" size={12} />
        </button>
      </span>
    )
  }
  const options = (query: string): Option[] => {
    const date = parseDate(query, world.calendars)
    const events = searchNames(store.index.filter((n) => classOf(world, n.entry) === 'event'), { query, length: 0 }, 6)
    return [
      ...(date ? [{ key: 'date', label: formatDate(date, world.calendars), hint: 'Date', pick: () => onChange({ date }) }] : []),
      ...events.map((s) => ({
        key: s.entry.id,
        label: mainName(s.entry),
        hint: s.entry.start && formatDate(s.entry.start, world.calendars),
        pick: () => onChange({ eventId: s.entry.id }),
      })),
    ]
  }
  return <Combobox label={label} placeholder="Event or date" options={options} />
}
