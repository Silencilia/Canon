import { t } from '../i18n'
import { useState } from 'react'
import { entryText } from '../data/copy'
import { formatRange } from '../data/dates'
import { datedEvents } from '../data/derive'
import { ENTRY_CLASSES, type ClassId } from '../data/taxonomy'
import { classOf, isNote, mainName, type Entry } from '../data/types'
import { Avatar } from './Avatar'
import { Connections } from './Connections'
import { useCanon, usePreference } from './context'
import { CopyButton } from './CopyButton'
import { EntryFacts } from './EntryFacts'
import { EntryHead } from './EntryHead'
import { EntryImage } from './EntryImage'
import { EntryTimeline } from './EntryTimeline'
import { EntryTree } from './EntryTree'
import { Feature, openForm } from './Feature'
import { Name, UnwrittenMark } from './Name'
import { BodyField, TitleField, WritingBar } from './Writing'

export function EntriesView() {
  const { store, world, place } = useCanon()
  const entry = store.get(place.entryId) ?? world.entries.find(isNote) ?? world.entries.find((e) => ENTRY_CLASSES.includes(classOf(world, e)!))
  return (
    <div className="entries-view">
      <nav className="tree" aria-label={t('Entries')}>
        <EntryTree currentId={entry?.id} classes={ENTRY_CLASSES} />
      </nav>
      <main className="page" key={entry?.id}>
        {!entry ? <p className="quiet">{t('No entries yet. Use the plus beside a type to make one.')}</p> : isNote(entry) ? <Note entry={entry} /> : <EntryPage entry={entry} />}
      </main>
    </div>
  )
}

const EVENT_CLASS: ClassId[] = ['event']

/** What happens in the world, in order of time or by type. */
export function EventsView() {
  const { store, world, place, go } = useCanon()
  const [byType, setByType] = usePreference('events-by-type', false)
  const dated = datedEvents(world).map((e) => e.event)
  const undated = world.entries.filter((e) => classOf(world, e) === 'event' && !dated.includes(e))
  const event = store.get(place.entryId) ?? dated[0] ?? undated[0]
  const row = (e: Entry) => (
    <button key={e.id} className="item event-row" aria-current={e.id === event?.id || undefined} onClick={() => go({ entryId: e.id })}>
      <small>{formatRange(e.start, e.end, world.calendars) || t('No date')}</small>
      <span><Avatar entry={e} /><Name of={e} /><UnwrittenMark entry={e} /></span>
    </button>
  )
  return (
    <div className="entries-view">
      <nav className="tree" aria-label={t('Events')}>
        <div className="tree-top">
          <span className="segments" role="group" aria-label={t('Arrange events')}>
            <button aria-pressed={!byType} onClick={() => setByType(false)}>{t('By date')}</button>
            <button aria-pressed={byType} onClick={() => setByType(true)}>{t('By type')}</button>
          </span>
          <button onClick={() => go({ entryId: store.createBlank(store.firstType('event')).id })}>{t('New event')}</button>
        </div>
        {byType ? (
          <EntryTree currentId={event?.id} classes={EVENT_CLASS} />
        ) : (
          <>
            {dated.map(row)}
            {undated.map(row)}
          </>
        )}
      </nav>
      <main className="page" key={event?.id}>
        {event ? <EntryPage entry={event} /> : <p className="quiet">{t('No events yet. An event joins the entries that take part in it, and places them on the timeline.')}</p>}
      </main>
    </div>
  )
}

function Note({ entry }: { entry: Entry }) {
  const { lang } = useCanon()
  return (
    <article className="note">
      <WritingBar target={{ key: 'entries', id: entry.id }} />
      <TitleField of={entry} in="entries" className="title" label={t('Page title')} />
      <BodyField key={lang} of={entry} in="entries" selfId={entry.id} label={t('Text of {name}', { name: mainName(entry, lang) })} placeholder={t('Write anything. Type a stored name, such as Ona or 欧娜, and press Tab to link it. Type @ to search every entry, or to create one.')} />
    </article>
  )
}

function EntryPage({ entry }: { entry: Entry }) {
  const { store, world, go, lang } = useCanon()
  const classId = classOf(world, entry)
  const [openId, setOpenId] = useState<string>()
  const form = openForm(entry, openId)
  return (
    <article className="entry">
      <div className="entry-main">
        <EntryHead entry={entry}>
          {classId === 'character' && (
            <CopyButton
              key={`${form?.id}-${lang}`}
              title={t('Copies the name, summary, form on the screen, description and features')}
              text={() => entryText(world, entry, form, lang)}
            />
          )}
        </EntryHead>
        {classId === 'character' && <Feature entry={entry} openId={openId} onOpen={setOpenId} />}
        <BodyField key={lang} of={entry} in="entries" selfId={entry.id} label={t('Text of {name}', { name: mainName(entry, lang) })} placeholder={t('Write about this entry. Stored names link as you type. For a new one, type @ and its name, or select the words and right-click.')} />
        <EntryTimeline entry={entry} />
        <button
          className="text danger"
          onClick={() => {
            store.deleteEntry(entry.id, t('Deleted {name}.', { name: mainName(entry, lang) }))
            go({ entryId: undefined })
          }}
        >
          {classId === 'event' ? t('Delete this event') : t('Delete this entry')}
        </button>
      </div>
      <aside className="entry-side">
        <EntryImage entry={entry} />
        <div className="fields">
          <EntryFacts entry={entry} />
        </div>
        <Connections entry={entry} />
      </aside>
    </article>
  )
}
