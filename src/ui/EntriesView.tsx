import { known, t } from '../i18n'
import { useState } from 'react'
import { formatRange } from '../data/dates'
import { datedEvents } from '../data/derive'
import { CLASSES, ENTITY_CLASSES, type ClassId } from '../data/taxonomy'
import { langOf, textIn } from '../data/text'
import { allNames, classOf, isNote, mainName, type AliasKind, type Entry, type Folder } from '../data/types'
import { Avatar, AvatarField } from './Avatar'
import { Connections } from './Connections'
import { useCanon, usePreference } from './context'
import { EntryFacts } from './EntryFacts'
import { EntryTimeline } from './EntryTimeline'
import { EntryImage } from './EntryImage'
import { EntryTree } from './EntryTree'
import { Feature } from './Feature'
import { Icon } from './Icon'
import { Name, UnwrittenMark } from './Name'
import { BodyField, languageName, SummaryField, TitleField, WritingBar } from './Writing'

export function EntriesView() {
  const { store, world, place } = useCanon()
  const entry = store.get(place.entryId) ?? world.entries.find(isNote) ?? world.entries.find((e) => classOf(world, e) !== 'event')
  return (
    <div className="entries-view">
      <nav className="tree" aria-label={t('Entries')}>
        <EntryTree currentId={entry?.id} classes={ENTITY_CLASSES} />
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
      <h1 className="title"><Name of={entry} /></h1>
      <BodyField key={lang} of={entry} in="entries" selfId={entry.id} label={t('Text of {name}', { name: mainName(entry, lang) })} placeholder={t('Write anything. Type a stored name, such as Ona or 欧娜, and press Tab to link it. Type @ to search every entry, or to create one.')} />
    </article>
  )
}

/** A folder's name with its parents, such as "North / Miners". */
function folderPath(folder: Folder, folders: Folder[]): string {
  const parent = folders.find((f) => f.id === folder.parentId)
  return parent ? `${folderPath(parent, folders)} / ${folder.name}` : folder.name
}

function EntryPage({ entry }: { entry: Entry }) {
  const { store, world, go, lang } = useCanon()
  const folders = world.folders.filter((f) => f.typeId === entry.typeId)
  const classId = classOf(world, entry)
  return (
    <article className="entry">
      <div className="entry-main">
        <WritingBar target={{ key: 'entries', id: entry.id }} />
        <p className="type" data-class={classId}>
          <i className="dot" />
          <select aria-label={t('Type')} value={entry.typeId} onChange={(e) => store.setType(entry.id, e.target.value)}>
            {(classId === 'event' ? EVENT_CLASS : ENTITY_CLASSES).map((c) => (
              <optgroup key={c} label={t(CLASSES[c].name)}>
                {world.types.filter((t) => t.classId === c).map((t) => (
                  <option key={t.id} value={t.id}>{known(t.name)}</option>
                ))}
              </optgroup>
            ))}
          </select>
          {classId === 'artifact' && (
            <label className="check" title={t('Only one of it exists. Unique artifacts appear on the relations map.')}>
              <input type="checkbox" checked={!!entry.unique} onChange={(e) => store.updateEntry(entry.id, { unique: e.target.checked || undefined })} />
              {t('Unique')}
            </label>
          )}
          {folders.length > 0 && (
            <select aria-label={t('Folder')} value={entry.folderId ?? ''} onChange={(e) => store.updateEntry(entry.id, { folderId: e.target.value || undefined, order: undefined })}>
              <option value="">{t('No folder')}</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>{folderPath(f, world.folders)}</option>
              ))}
            </select>
          )}
        </p>
        <div className="title-line">
          <AvatarField entry={entry} />
          <TitleField of={entry} in="entries" className="title" label={t('Main name')} />
        </div>
        <OtherNames entry={entry} />
        <SummaryField of={entry} in="entries" className="summary" label={t('Summary')} />
        {classId === 'character' && <Feature entry={entry} />}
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

/** Every name the entry goes by, whatever language is being written in. */
function OtherNames({ entry }: { entry: Entry }) {
  const { store, lang } = useCanon()
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [kind, setKind] = useState<AliasKind>('alias')
  const names = allNames(entry)
  const add = () => {
    const text = draft.trim()
    if (text && !names.some((n) => n.text === text)) store.updateEntry(entry.id, { aliases: [...entry.aliases, { text, kind }] })
    setDraft('')
  }
  // An alias may already be this language's name for the entry, only not marked as its main one.
  const candidates = textIn(entry, lang).title.trim() ? [] : entry.aliases.filter((a) => langOf(a.text) === lang)
  return (
    <>
      {candidates.length > 0 && (
        <p className="promote">
          {t('Use as the {language} name:', { language: languageName(lang) })}{' '}
          {candidates.map((a) => (
            <button key={a.text} lang={lang} onClick={() => store.promoteAlias(entry.id, a.text)}>{a.text}</button>
          ))}
        </p>
      )}
      <div className="names">
        {names.filter((n) => n.kind === 'main' && n.lang !== lang).map((n) => (
          <span key={n.lang} className="name" lang={n.lang}>
            {n.text}
            <em>{t('{language} name', { language: languageName(n.lang) })}</em>
          </span>
        ))}
        {entry.aliases.map((n) => (
          <span key={n.text} className="name">
            {n.text}
            {n.kind !== 'alias' && <em>{n.kind === 'former' ? t('former') : t('assumed')}</em>}
            <button aria-label={t('Remove {name}', { name: n.text })} onClick={() => store.updateEntry(entry.id, { aliases: entry.aliases.filter((x) => x !== n) })}>
              <Icon name="close" size={11} />
            </button>
          </span>
        ))}
        {adding ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              add()
            }}
          >
            <input autoFocus aria-label={t('Another name')} placeholder={t('Another name')} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <select aria-label={t('Kind of name')} value={kind} onChange={(e) => setKind(e.target.value as AliasKind)}>
              <option value="alias">{t('alias')}</option>
              <option value="former">{t('former')}</option>
              <option value="assumed">{t('assumed')}</option>
            </select>
            <button type="submit">{t('Add')}</button>
            <button type="button" className="text" onClick={() => setAdding(false)}>
              {t('Done')}
            </button>
          </form>
        ) : (
          <button className="text" onClick={() => setAdding(true)}>
            {t('Add a name')}
          </button>
        )}
      </div>
    </>
  )
}
