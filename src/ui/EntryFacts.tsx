import { t } from '../i18n'
import { CLASSES, ENTITY_CLASSES } from '../data/taxonomy'
import { classOf, type Entry } from '../data/types'
import { useCanon } from './context'
import { DateField, EntryChip, EntryPicker } from './pickers'

/** An entry's dates, and for an event who takes part. Used on the entry page and beside the other systems. */
export function EntryFacts({ entry }: { entry: Entry }) {
  const { store, world } = useCanon()
  const classId = classOf(world, entry)
  if (!classId) return null
  const event = classId === 'event'
  const [from, to] = CLASSES[classId].dates.map((name) => t(name))
  const involved = (entry.involved ?? []).flatMap((id) => store.get(id) ?? [])
  return (
    <>
      <span className="label">{from}</span>
      <DateField label={from} value={entry.start} placeholder={event ? t('Year, month or day') : t('Not set')} onChange={(start) => store.updateEntry(entry.id, { start })} />
      <span className="label">{to}</span>
      <DateField label={to} value={entry.end} placeholder={event ? t('Empty for a single moment') : t('Not set')} onChange={(end) => store.updateEntry(entry.id, { end })} />
      {event && (
        <>
          <span className="label">{t('Involved')}</span>
          <div className="chips">
            {involved.map((e) => (
              <EntryChip key={e.id} entry={e} onRemove={() => store.updateEntry(entry.id, { involved: entry.involved?.filter((id) => id !== e.id) })} />
            ))}
            <EntryPicker
              label={t('Add someone or something involved')}
              placeholder={t('Add')}
              classes={ENTITY_CLASSES}
              exclude={[entry.id, ...(entry.involved ?? [])]}
              onPick={(e) => store.updateEntry(entry.id, { involved: [...(entry.involved ?? []), e.id] })}
            />
          </div>
        </>
      )}
    </>
  )
}
