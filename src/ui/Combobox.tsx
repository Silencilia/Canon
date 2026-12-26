import { useId, useRef, useState } from 'react'
import type { Entry } from '../data/types'
import { Avatar } from './Avatar'

export interface Option {
  key: string
  label: string
  /** The entry this stands for, to show its avatar. */
  entry?: Entry
  hint?: string
  pick(): void
}

interface Props {
  label: string
  placeholder: string
  autoFocus?: boolean
  options(query: string): Option[]
}

/** A small search box with a list. Choosing an option clears the box. */
export function Combobox({ label, placeholder, autoFocus, options }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState(0)
  const listId = useId()
  const input = useRef<HTMLInputElement>(null)
  const shown = open ? options(query) : []
  const active = Math.min(selected, shown.length - 1)

  const pick = (option: Option) => {
    option.pick()
    setQuery('')
    setSelected(0)
    setOpen(false)
  }

  return (
    <div className="combobox">
      <input
        ref={input}
        role="combobox"
        autoFocus={autoFocus}
        aria-label={label}
        aria-expanded={shown.length > 0}
        aria-controls={listId}
        placeholder={placeholder}
        value={query}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setQuery(e.target.value)
          setSelected(0)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape') setOpen(false)
          if (!shown.length) {
            if (e.key === 'ArrowDown') setOpen(true)
            return
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setSelected((active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length)
          }
          if (e.key === 'Enter') {
            e.preventDefault()
            pick(shown[active])
          }
        }}
      />
      {shown.length > 0 && (
        <ul id={listId} role="listbox" aria-label={label}>
          {shown.map((o, i) => (
            <li
              key={o.key}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(o)
              }}
            >
              <span>{o.entry && <Avatar entry={o.entry} />}{o.label}</span>
              {o.hint && <small>{o.hint}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
