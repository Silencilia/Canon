import { t } from '../i18n'
import { useState } from 'react'
import { daysOf, dependents, epochs, yearAt, type Calendar } from '../data/dates'
import { useCanon } from './context'

/** The world's calendars and how they line up with each other. */
export function Calendars({ shownIn, onShowIn }: { shownIn: string; onShowIn(id: string): void }) {
  const { store, world } = useCanon()
  const { calendars } = world
  const add = () => {
    const main = calendars.find((c) => !c.anchor) ?? calendars[0]
    store.add('calendars', { id: crypto.randomUUID(), name: t('New calendar'), abbr: freeAbbr(calendars), aliases: [], anchor: { calendarId: main.id, year: 1, own: 1 }, yearLength: 1, months: 12 })
  }
  return (
    <section className="calendars" aria-label={t('Calendars')}>
      {calendars.map((c) => (
        <CalendarCard key={c.id} calendar={c} />
      ))}
      <p>
        <button onClick={add}>{t('New calendar')}</button>
        {calendars.length > 1 && (
          <label>
            {t('Show years in')}{' '}
            <select value={shownIn} onChange={(e) => onShowIn(e.target.value)}>
              <option value="">{t('the calendar in use at the time')}</option>
              {calendars.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        )}
      </p>
    </section>
  )
}

/** Two calendars with one short form could not be told apart in a typed date. */
function freeAbbr(calendars: Calendar[]): string {
  for (let n = 1; ; n++) if (!calendars.some((c) => c.abbr === `C${n}`)) return `C${n}`
}

function CalendarCard({ calendar: c }: { calendar: Calendar }) {
  const { store, world, setAsOf } = useCanon()
  const { calendars } = world
  const [moveTo, setMoveTo] = useState<string | null>(null)
  const others = calendars.filter((x) => x.id !== c.id)
  // A calendar can't be placed by one that is itself placed by it.
  const below = dependents(c.id, calendars)
  const bases = others.filter((x) => !below.has(x.id))
  const patch = (p: Partial<Calendar>) => store.patch('calendars', c.id, p)
  const anchor = (p: Partial<NonNullable<Calendar['anchor']>>) => patch({ anchor: { ...c.anchor!, ...p } })
  const clash = others.some((x) => x.abbr.trim().toLowerCase() === c.abbr.trim().toLowerCase())
  const base = others.find((x) => x.id === c.anchor?.calendarId)
  return (
    <div className="calendar">
      <label>
        {t('Name')}
        <input value={c.name} onChange={(e) => patch({ name: e.target.value })} />
      </label>
      <label>
        {t('Short form')}
        <input className="short" value={c.abbr} aria-invalid={clash || !c.abbr.trim() || undefined} onChange={(e) => patch({ abbr: e.target.value })} />
      </label>
      <label>
        {t('Also written')}
        <TextList value={c.aliases} label={t('Other ways to write {name}', { name: c.name })} onChange={(aliases) => patch({ aliases })} />
      </label>
      <label>
        {t('Months')}
        <NumberBox label={t('Months in a year of {name}', { name: c.name })} value={c.months} min={1} onChange={(months) => patch({ months, monthDays: c.monthDays && Array.from({ length: months }, (_, i) => c.monthDays![i] ?? c.monthDays!.at(-1)!) })} />
      </label>
      <label>
        {t('Days in each')}
        <MonthDays calendar={c} onChange={(monthDays) => patch({ monthDays })} />
      </label>
      <label>
        {t('Month names')}
        <TextList value={c.monthNames ?? []} label={t('Names of the months of {name}', { name: c.name })} onChange={(names) => patch({ monthNames: names.length ? names : undefined })} />
      </label>
      {base ? (
        <>
          <span className="link-line">
            {t('Year')} <NumberBox label={t('Year of {name}', { name: c.name })} value={c.anchor!.own} onChange={(own) => anchor({ own })} />
            {t('is year')} <NumberBox label={t('Matching year of {name}', { name: base.name })} value={c.anchor!.year} onChange={(year) => anchor({ year })} />
            {t('of')}{' '}
            <select aria-label={t('Calendar that {name} is linked to', { name: c.name })} value={base.id} onChange={(e) => {
              // Moving the link to another calendar keeps this one where it is in time.
              const to = e.target.value
              patch({ anchor: { calendarId: to, own: 1, year: yearAt(epochs(calendars).get(c.id)!, to, calendars) } })
            }}>
              {bases.map((x) => (
                <option key={x.id} value={x.id}>{x.name}</option>
              ))}
            </select>
          </span>
          <label>
            {t('Its year lasts')}
            <NumberBox label={t('Length of a year of {name}', { name: c.name })} value={c.yearLength} min={0.01} whole={false} onChange={(yearLength) => patch({ yearLength })} />
            {t('main years')}
          </label>
        </>
      ) : (
        others.length > 0 && <span className="quiet">{t('Main calendar. The others are placed in time by it.')}</span>
      )}
      {others.length > 0 &&
        (moveTo === null ? (
          <button className="text danger" aria-label={t('Remove {name}', { name: c.name })} onClick={() => setMoveTo(others[0].id)}>{t('Remove')}</button>
        ) : (
          <span className="link-line">
            {t('Rewrite its dates in')}{' '}
            <select aria-label={t('Calendar for its dates')} value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              {others.map((x) => (
                <option key={x.id} value={x.id}>{x.name}</option>
              ))}
            </select>
            <button
              onClick={() => {
                store.deleteCalendar(c.id, moveTo)
                setAsOf(null)
              }}
            >
              {t('Remove calendar')}
            </button>
            <button className="text" onClick={() => setMoveTo(null)}>{t('Cancel')}</button>
          </span>
        ))}
      {clash && <small className="error">{t('Another calendar has this short form, so a typed date could mean either.')}</small>}
      {c.note && <small className="quiet">{c.note}</small>}
    </div>
  )
}

/** A number that is only taken once it makes sense. There is no year 0. */
function NumberBox({ label, value, min, whole = true, onChange }: { label: string; value: number; min?: number; whole?: boolean; onChange(n: number): void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type="number"
      className="short"
      aria-label={label}
      step={whole ? 1 : 'any'}
      min={min}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value)
        const n = e.target.valueAsNumber
        if (Number.isFinite(n) && n !== 0 && (min === undefined || n >= min) && (!whole || Number.isInteger(n))) onChange(n)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

/** One number when every month is alike, or one for each month. */
function MonthDays({ calendar, onChange }: { calendar: Calendar; onChange(days: number[]): void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const days = daysOf(calendar)
  const read = (text: string) => {
    const list = text.split(/[,，\s]+/).filter(Boolean).map(Number)
    if (!list.length || list.some((n) => !Number.isInteger(n) || n < 1)) return null
    return list.length === 1 ? days.map(() => list[0]) : list.length === calendar.months ? list : null
  }
  const wrong = draft !== null && !read(draft)
  return (
    <>
      <input
        aria-label={t('Days in each month of {name}', { name: calendar.name })}
        aria-invalid={wrong || undefined}
        value={draft ?? (new Set(days).size === 1 ? days[0] : days.join(', '))}
        onChange={(e) => {
          setDraft(e.target.value)
          const next = read(e.target.value)
          if (next) onChange(next)
        }}
        onBlur={() => setDraft(null)}
      />
      {wrong && <small className="error">{t('Write one number for every month, or {n} numbers with commas between.', { n: calendar.months })}</small>}
    </>
  )
}

function TextList({ value, label, onChange }: { value: string[]; label: string; onChange(next: string[]): void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      aria-label={label}
      placeholder={t('Separate with commas')}
      value={draft ?? value.join(', ')}
      onChange={(e) => {
        setDraft(e.target.value)
        onChange(e.target.value.split(/[,，]/).map((x) => x.trim()).filter(Boolean))
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
