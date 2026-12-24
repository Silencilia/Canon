import { useState } from 'react'
import { formatRange } from '../data/dates'
import { datedEvents } from '../data/derive'
import { CLASSES, ENTITY_CLASSES, type ClassId } from '../data/taxonomy'
import { classOf, isNote, mainName, type Entry, type EntryName, type Folder, type NameKind } from '../data/types'
import { LinkedEditor } from '../editor/EntryEditor'
import { Connections } from './Connections'
import { useCanon, usePreference } from './context'
import { EntryFacts } from './EntryFacts'
import { EntryTimeline } from './EntryTimeline'
import { EntryImage } from './EntryImage'
import { EntryTree } from './EntryTree'
import { Icon } from './Icon'

export function EntriesView() {
  const { store, world, place } = useCanon()
  const entry = store.get(place.entryId) ?? world.entries.find(isNote) ?? world.entries.find((e) => classOf(world, e) !== 'event')
  return (
    <div className="entries-view">
      <nav className="tree" aria-label="Entries">
        <EntryTree currentId={entry?.id} classes={ENTITY_CLASSES} />
      </nav>
      <main className="page" key={entry?.id}>
        {!entry ? <p className="quiet">No entries yet. Use the plus beside a type to make one.</p> : isNote(entry) ? <Note entry={entry} /> : <EntryPage entry={entry} />}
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
      <small>{formatRange(e.start, e.end, world.calendars) || 'No date'}</small>
      <span>{mainName(e)}</span>
    </button>
  )
  return (
    <div className="entries-view">
      <nav className="tree" aria-label="Events">
        <div className="tree-top">
          <span className="segments" role="group" aria-label="Arrange events">
            <button aria-pressed={!byType} onClick={() => setByType(false)}>By date</button>
            <button aria-pressed={byType} onClick={() => setByType(true)}>By type</button>
          </span>
          <button onClick={() => go({ entryId: store.createEntry('New event', store.firstType('event')).id })}>New event</button>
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
        {event ? <EntryPage entry={event} /> : <p className="quiet">No events yet. An event joins the entries that take part in it, and places them on the timeline.</p>}
      </main>
    </div>
  )
}

function Text({ entry, placeholder }: { entry: Entry; placeholder: string }) {
  const { store, go } = useCanon()
  return (
    <LinkedEditor
      docId={`${entry.id}-${store.generation}`}
      selfId={entry.id}
      label={`Text of ${mainName(entry)}`}
      placeholder={placeholder}
      body={entry.body}
      onBody={(body) => store.updateEntry(entry.id, { body })}
      store={store}
      onOpen={(entryId) => go({ entryId })}
    />
  )
}

function Note({ entry }: { entry: Entry }) {
  return (
    <article className="note">
      <h1 className="title">{mainName(entry)}</h1>
      <Text entry={entry} placeholder="Write anything. Type a stored name, such as Mara or 玛拉, and press Tab to link it. Type @ to search every entry." />
    </article>
  )
}

/** A folder's name with its parents, such as "North / Miners". */
function folderPath(folder: Folder, folders: Folder[]): string {
  const parent = folders.find((f) => f.id === folder.parentId)
  return parent ? `${folderPath(parent, folders)} / ${folder.name}` : folder.name
}

function EntryPage({ entry }: { entry: Entry }) {
  const { store, world, go } = useCanon()
  const setNames = (names: EntryName[]) => store.updateEntry(entry.id, { names })
  const folders = world.folders.filter((f) => f.typeId === entry.typeId)
  const classId = classOf(world, entry)
  return (
    <article className="entry">
      <div className="entry-main">
        <p className="type" data-class={classId}>
          <i className="dot" />
          <select aria-label="Type" value={entry.typeId} onChange={(e) => store.setType(entry.id, e.target.value)}>
            {(classId === 'event' ? EVENT_CLASS : ENTITY_CLASSES).map((c) => (
              <optgroup key={c} label={CLASSES[c].name}>
                {world.types.filter((t) => t.classId === c).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
          {classId === 'artifact' && (
            <label className="check" title="Only one of it exists. Unique artifacts appear on the relations map.">
              <input type="checkbox" checked={!!entry.unique} onChange={(e) => store.updateEntry(entry.id, { unique: e.target.checked || undefined })} />
              Unique
            </label>
          )}
          {folders.length > 0 && (
            <select aria-label="Folder" value={entry.folderId ?? ''} onChange={(e) => store.updateEntry(entry.id, { folderId: e.target.value || undefined, order: undefined })}>
              <option value="">No folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>{folderPath(f, world.folders)}</option>
              ))}
            </select>
          )}
        </p>
        <input
          className="title"
          aria-label="Main name"
          value={entry.names.find((n) => n.kind === 'main')?.text ?? ''}
          placeholder="Untitled"
          onFocus={(e) => /^New (entry|event)$/.test(e.target.value) && e.target.select()}
          onChange={(e) => setNames(entry.names.map((n) => (n.kind === 'main' ? { ...n, text: e.target.value } : n)))}
        />
        <OtherNames names={entry.names} onChange={setNames} />
        <textarea
          className="summary"
          aria-label="Summary"
          rows={1}
          placeholder="A one-line summary, shown in link suggestions"
          value={entry.summary}
          onChange={(e) => store.updateEntry(entry.id, { summary: e.target.value })}
        />
        <Text entry={entry} placeholder="Write about this entry. Stored names link as you type." />
        <EntryTimeline entry={entry} />
        <button
          className="text danger"
          onClick={() => {
            store.deleteEntry(entry.id, `Deleted ${mainName(entry)}.`)
            go({ entryId: undefined })
          }}
        >
          Delete this {classId === 'event' ? 'event' : 'entry'}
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

function OtherNames({ names, onChange }: { names: EntryName[]; onChange(names: EntryName[]): void }) {
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [kind, setKind] = useState<NameKind>('alias')
  const add = () => {
    const text = draft.trim()
    if (text && !names.some((n) => n.text === text)) onChange([...names, { text, kind }])
    setDraft('')
  }
  return (
    <div className="names">
      {names.map(
        (n) =>
          n.kind !== 'main' && (
            <span key={n.text} className="name">
              {n.text}
              {n.kind !== 'alias' && <em>{n.kind}</em>}
              <button aria-label={`Remove ${n.text}`} onClick={() => onChange(names.filter((x) => x !== n))}>
                <Icon name="close" size={11} />
              </button>
            </span>
          ),
      )}
      {adding ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <input autoFocus aria-label="Another name" placeholder="Another name" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <select aria-label="Kind of name" value={kind} onChange={(e) => setKind(e.target.value as NameKind)}>
            <option value="alias">alias</option>
            <option value="former">former</option>
            <option value="assumed">assumed</option>
          </select>
          <button type="submit">Add</button>
          <button type="button" className="text" onClick={() => setAdding(false)}>
            Done
          </button>
        </form>
      ) : (
        <button className="text" onClick={() => setAdding(true)}>
          Add a name
        </button>
      )}
    </div>
  )
}
