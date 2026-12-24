import { useState } from 'react'
import { formatRange } from '../data/dates'
import { eventsInvolving, holdsAt, momentText, relationsOf, scenesWith } from '../data/derive'
import { mentionedIn } from '../data/links'
import { isMutual, relationLabel, relationType, type RelationType } from '../data/relationKinds'
import { classOf, mainName, type Entry, type Relation } from '../data/types'
import { Combobox, type Option } from './Combobox'
import { useCanon } from './context'
import { EntryChip, EntryPicker, MomentField } from './pickers'
import { NewRelationType } from './RelationTypes'

/** What the other three systems know about an entry. */
export function Connections({ entry }: { entry: Entry }) {
  const { store, world, go } = useCanon()
  const events = eventsInvolving(world, entry.id)
  const scenes = scenesWith(world, entry.id)
  const mentions = mentionedIn(world, entry.id)
  const event = classOf(world, entry) === 'event'
  return (
    <div className="connections">
      {!event && <Relations entry={entry} />}
      {!event && <section>
        <h3>
          Events
          {events.length > 0 && <button className="text" onClick={() => go({ view: 'timeline', entryId: entry.id })}>See on timeline</button>}
        </h3>
        {events.map((e) => (
          <button key={e.id} className="row" data-entry-id={e.id} onClick={() => go({ entryId: e.id })}>
            <span>{mainName(e)}</span>
            <small>{formatRange(e.start, e.end, world.calendars) || 'No date'}</small>
          </button>
        ))}
        <EntryPicker
          label="Add an event"
          placeholder="Add an event"
          classes={['event']}
          exclude={events.map((e) => e.id)}
          onPick={(e) => store.updateEntry(e.id, { involved: [...(e.involved ?? []), entry.id] })}
        />
      </section>}
      <section>
        <h3>Scenes</h3>
        {scenes.map(({ scene, number }) => (
          <button key={scene.id} className="row" onClick={() => go({ view: 'story', sceneId: scene.id })}>
            <span>{scene.title}</span>
            <small>{number}</small>
          </button>
        ))}
        {!scenes.length && <p className="quiet">Not in the story yet. A scene appears here once it links to this entry.</p>}
      </section>
      {mentions.length > 0 && (
        <section>
          <h3>Mentioned in</h3>
          <div className="chips">
            {mentions.map((e) => (
              <EntryChip key={e.id} entry={e} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

/** A relation type read from one of its two sides. */
interface Side {
  type: RelationType
  forward: boolean
}

const reads = ({ type, forward }: Side) => relationLabel(type, forward)
/** The classes that may stand on this side, or on the other one. */
const own = ({ type, forward }: Side) => (forward ? type.from : type.to)
const other = ({ type, forward }: Side) => (forward ? type.to : type.from)

function Relations({ entry }: { entry: Entry }) {
  const { store, world, go, asOf } = useCanon()
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState<Side | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const relations = relationsOf(world, entry.id)
  const classId = classOf(world, entry)!
  const sides: Side[] = world.relationTypes.flatMap((type) => [{ type, forward: true }, ...(isMutual(type) ? [] : [{ type, forward: false }])])

  const options = (query: string): Option[] => {
    const q = query.trim().toLowerCase()
    const matching = sides.filter((s) => reads(s).toLowerCase().includes(q))
    const found: Option[] = matching
      .filter((s) => own(s).includes(classId))
      .map((s) => ({
        key: `${s.type.id}-${s.forward}`,
        label: reads(s),
        hint: world.relationFamilies.find((f) => f.id === s.type.familyId)?.name,
        pick: () => setDraft(s),
      }))
    const words = query.trim()
    if (!sides.some((s) => reads(s).toLowerCase() === q)) {
      found.push({ key: 'new', label: words ? `New type “${words}”` : 'New type of relation', pick: () => setNaming(words) })
    } else if (!found.some((o) => o.label.toLowerCase() === q)) {
      // The words exist, but not yet for this class of entry.
      const s = matching.find((m) => reads(m).toLowerCase() === q)!
      found.push({ key: 'widen', label: reads(s), hint: 'Allow it here', pick: () => setDraft(s) })
    }
    return found
  }

  const link = (target: Entry) => {
    const { type, forward } = draft!
    if (!own(draft!).includes(classId)) store.patch('relationTypes', type.id, forward ? { from: [...type.from, classId] } : { to: [...type.to, classId] })
    const [from, to] = forward ? [entry.id, target.id] : [target.id, entry.id]
    store.add('relations', { id: crypto.randomUUID(), from, to, typeId: type.id })
    setDraft(null)
  }

  return (
    <section>
      <h3>
        Relations
        {relations.length > 0 && <button className="text" onClick={() => go({ view: 'relations', entryId: entry.id })}>See on map</button>}
      </h3>
      {relations.map((r) => {
        const forward = r.from === entry.id
        const type = relationType(world, r.typeId)
        const linked = store.get(forward ? r.to : r.from)
        if (!linked || !type) return null
        const when = [r.start && `from ${momentText(r.start, world)}`, r.end && `until ${momentText(r.end, world)}`].filter(Boolean).join(', ')
        const label = relationLabel(type, forward)
        return (
          <div key={r.id} className={`relation${holdsAt(r, asOf, world) ? '' : ' past'}`}>
            <div className="relation-line">
              <span className="kind">{label}</span>
              <EntryChip entry={linked} />
              {r.secret && <span className="secret">secret</span>}
              <button className="text" aria-expanded={editing === r.id} aria-label={`Edit: ${label} ${mainName(linked)}`} onClick={() => setEditing(editing === r.id ? null : r.id)}>
                {editing === r.id ? 'Done' : 'Edit'}
              </button>
            </div>
            {when && editing !== r.id && <small className="quiet">{when}</small>}
            {editing === r.id && <RelationForm relation={r} side={{ type, forward }} entry={entry} linked={linked} sides={sides.filter((s) => own(s).includes(classId) || s.type === type)} />}
          </div>
        )
      })}
      <div className="add-relation">
        {naming !== null ? (
          <NewRelationType
            words={naming}
            from={classId}
            onCancel={() => setNaming(null)}
            onCreate={(type) => {
              setNaming(null)
              setDraft({ type, forward: true })
            }}
          />
        ) : draft ? (
          <>
            <button className="kind-draft" title="Choose a different relation" onClick={() => setDraft(null)}>
              {reads(draft)}
            </button>
            <EntryPicker label="Related entry" placeholder="Which entry?" classes={other(draft)} exclude={[entry.id]} onPick={link} />
          </>
        ) : (
          <Combobox label="Add a relation" placeholder="Add a relation" options={options} />
        )}
      </div>
    </section>
  )
}

const NEW = 'new'

function RelationForm({ relation, side, entry, linked, sides }: { relation: Relation; side: Side; entry: Entry; linked: Entry; sides: Side[] }) {
  const { store, world } = useCanon()
  const [naming, setNaming] = useState(false)
  const patch = (p: Partial<Relation>) => store.patch('relations', relation.id, p)
  const key = (s: Side) => `${s.forward ? 'f' : 'b'}:${s.type.id}`
  /** Keeps this entry on the side the words are read from. */
  const relate = (s: Side, target: Entry) =>
    patch({ typeId: s.type.id, from: s.forward ? entry.id : target.id, to: s.forward ? target.id : entry.id })
  const fits = other(side).includes(classOf(world, linked)!)
  return (
    <div className="relation-form">
      {naming ? (
        <NewRelationType
          words=""
          from={classOf(world, entry)!}
          onCancel={() => setNaming(false)}
          onCreate={(type) => {
            setNaming(false)
            relate({ type, forward: true }, linked)
          }}
        />
      ) : (
        <>
          <span className="label">Type</span>
          <select
            aria-label="Type of relation"
            value={key(side)}
            onChange={(e) => {
              if (e.target.value === NEW) return setNaming(true)
              relate(sides.find((s) => key(s) === e.target.value)!, linked)
            }}
          >
            {world.relationFamilies.map((f) => (
              <optgroup key={f.id} label={f.name}>
                {sides.filter((s) => s.type.familyId === f.id).map((s) => (
                  <option key={key(s)} value={key(s)}>{reads(s)}</option>
                ))}
              </optgroup>
            ))}
            <option value={NEW}>New type…</option>
          </select>
        </>
      )}
      <span className="label">With</span>
      <EntryPicker label="Change the linked entry" placeholder={mainName(linked)} classes={other(side)} exclude={[entry.id, linked.id]} onPick={(e) => relate(side, e)} />
      {!fits && <small className="error">“{reads(side)}” doesn’t usually link to this. Choose another entry, or allow it under Relation types on the map.</small>}
      <span className="label">Begins</span>
      <MomentField label="Begins" value={relation.start} onChange={(start) => patch({ start })} />
      <span className="label">Ends</span>
      <MomentField label="Ends" value={relation.end} onChange={(end) => patch({ end })} />
      <label className="check">
        <input type="checkbox" checked={!!relation.secret} onChange={(e) => patch({ secret: e.target.checked })} />
        Secret from the world
      </label>
      <button
        className="text danger"
        onClick={() => store.change((w) => ({ ...w, relations: w.relations.filter((r) => r.id !== relation.id) }), 'Removed the relation.')}
      >
        Remove relation
      </button>
    </div>
  )
}
