import { known, t } from '../i18n'
import { useState } from 'react'
import { mapsWith, regionsAt } from '../data/atlas'
import { formatRange } from '../data/dates'
import { eventsInvolving, holdsAt, momentText, relationsOf, scenesWith } from '../data/derive'
import { mentionedIn } from '../data/links'
import { other, own, reads, relationLabel, relationType, sidesOf, widened, type Side } from '../data/relationKinds'
import { classOf, mainName, type Entry, type Relation } from '../data/types'
import { Combobox, type Option } from './Combobox'
import { Avatar } from './Avatar'
import { useCanon } from './context'
import { Name } from './Name'
import { EntryChip, EntryPicker, MomentField } from './pickers'
import { EntryTimeline } from './EntryTimeline'
import { NewRelationType } from './RelationTypes'

/** What the other three systems know about an entry. */
export function Connections({ entry }: { entry: Entry }) {
  const { store, world, place, go, lang } = useCanon()
  const maps = mapsWith(world, entry.id)
  const events = eventsInvolving(world, entry.id)
  const scenes = scenesWith(world, entry.id)
  const mentions = mentionedIn(world, entry.id)
  const event = classOf(world, entry) === 'event'
  const stage = classOf(world, entry) === 'place'
  return (
    <div className="connections">
      {place.view === 'relations' && <EntryTimeline entry={entry} />}
      {!event && !stage && <Relations entry={entry} />}
      {place.view !== 'map' && maps.length > 0 && (
        <section>
          <h3>{t('Maps')}</h3>
          {maps.map((m) => {
            const spot = m.places.find((p) => p.entryId === entry.id)
            const around = spot ? regionsAt(m, spot).flatMap((r) => store.get(r.entryId) ?? []) : []
            return (
              <button key={m.id} className="row" onClick={() => go({ view: 'map', mapId: m.id, entryId: entry.id })}>
                <span>{m.name || t('Untitled map')}</span>
                <small>{around.map((e) => mainName(e, lang)).reverse().join(t(', '))}</small>
              </button>
            )
          })}
        </section>
      )}
      {!event && <section>
        <h3>
          {t('Events')}
        </h3>
        {events.map((e) => (
          <button key={e.id} className="row" data-entry-id={e.id} onClick={() => go({ entryId: e.id })}>
            <span><Avatar entry={e} /><Name of={e} /></span>
            <small>{formatRange(e.start, e.end, world.calendars) || t('No date')}</small>
          </button>
        ))}
        <EntryPicker
          label={t('Add an event')}
          placeholder={t('Add an event')}
          classes={['event']}
          exclude={events.map((e) => e.id)}
          onPick={(e) => store.updateEntry(e.id, { involved: [...(e.involved ?? []), entry.id] })}
        />
      </section>}
      <section>
        <h3>{t('Scenes')}</h3>
        {scenes.map(({ scene, number }) => (
          <button key={scene.id} className="row" onClick={() => go({ view: 'story', sceneId: scene.id })}>
            <span><Name of={scene} /></span>
            <small>{number}</small>
          </button>
        ))}
        {!scenes.length && <p className="quiet">{stage ? t('Not in the story yet. A scene appears here once it is set in this place or links to it.') : t('Not in the story yet. A scene appears here once it links to this entry.')}</p>}
      </section>
      {mentions.length > 0 && (
        <section>
          <h3>{t('Mentioned in')}</h3>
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

export function Relations({ entry }: { entry: Entry }) {
  const { store, world, go, asOf, lang } = useCanon()
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState<Side | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const relations = relationsOf(world, entry.id)
  const classId = classOf(world, entry)!
  const sides = sidesOf(world)

  const options = (query: string): Option[] => {
    const q = query.trim().toLowerCase()
    const matching = sides.filter((s) => reads(s).toLowerCase().includes(q))
    const found: Option[] = matching
      .filter((s) => own(s).includes(classId))
      .map((s) => ({
        key: `${s.type.id}-${s.forward}`,
        label: reads(s),
        hint: known(world.relationFamilies.find((f) => f.id === s.type.familyId)?.name ?? ''),
        pick: () => setDraft(s),
      }))
    const words = query.trim()
    if (!sides.some((s) => reads(s).toLowerCase() === q)) {
      found.push({ key: 'new', label: words ? t('New type “{name}”', { name: words }) : t('New type of relation'), pick: () => setNaming(words) })
    } else if (!found.some((o) => o.label.toLowerCase() === q)) {
      // The words exist, but not yet for this class of entry.
      const s = matching.find((m) => reads(m).toLowerCase() === q)!
      found.push({ key: 'widen', label: reads(s), hint: t('Allow it here'), pick: () => setDraft(s) })
    }
    return found
  }

  const link = (target: Entry) => {
    const { type, forward } = draft!
    if (!own(draft!).includes(classId)) store.patch('relationTypes', type.id, widened(draft!, [classId], []))
    const [from, to] = forward ? [entry.id, target.id] : [target.id, entry.id]
    store.add('relations', { id: crypto.randomUUID(), from, to, typeId: type.id })
    setDraft(null)
  }

  return (
    <section>
      <h3>
        {t('Relations')}
        {relations.length > 0 && <button className="text" onClick={() => go({ view: 'relations', entryId: entry.id })}>{t('See on map')}</button>}
      </h3>
      {relations.map((r) => {
        const forward = r.from === entry.id
        const type = relationType(world, r.typeId)
        const linked = store.get(forward ? r.to : r.from)
        if (!linked || !type) return null
        const when = [r.start && t('from {name}', { name: momentText(r.start, world, lang) }), r.end && t('until {name}', { name: momentText(r.end, world, lang) })].filter(Boolean).join(t(', '))
        const label = relationLabel(type, forward)
        return (
          <div key={r.id} className={`relation${holdsAt(r, asOf, world) ? '' : ' past'}`}>
            <div className="relation-line">
              <span className="kind">{label}</span>
              <EntryChip entry={linked} />
              {r.secret && <span className="secret">{t('secret')}</span>}
              <button className="text" aria-expanded={editing === r.id} aria-label={t('Edit: {name} {name2}', { name: label, name2: mainName(linked, lang) })} onClick={() => setEditing(editing === r.id ? null : r.id)}>
                {editing === r.id ? t('Done') : t('Edit')}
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
            from={[classId]}
            onCancel={() => setNaming(null)}
            onCreate={(type) => {
              setNaming(null)
              setDraft({ type, forward: true })
            }}
          />
        ) : draft ? (
          <>
            <button className="kind-draft" title={t('Choose a different relation')} onClick={() => setDraft(null)}>
              {reads(draft)}
            </button>
            <EntryPicker label={t('Related entry')} placeholder={t('Which entry?')} classes={other(draft)} exclude={[entry.id]} onPick={link} />
          </>
        ) : (
          <Combobox label={t('Add a relation')} placeholder={t('Add a relation')} options={options} />
        )}
      </div>
    </section>
  )
}

const NEW = 'new'

function RelationForm({ relation, side, entry, linked, sides }: { relation: Relation; side: Side; entry: Entry; linked: Entry; sides: Side[] }) {
  const { store, world, lang } = useCanon()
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
          from={[classOf(world, entry)!]}
          onCancel={() => setNaming(false)}
          onCreate={(type) => {
            setNaming(false)
            relate({ type, forward: true }, linked)
          }}
        />
      ) : (
        <>
          <span className="label">{t('Type')}</span>
          <select
            aria-label={t('Type of relation')}
            value={key(side)}
            onChange={(e) => {
              if (e.target.value === NEW) return setNaming(true)
              relate(sides.find((s) => key(s) === e.target.value)!, linked)
            }}
          >
            {world.relationFamilies.map((f) => (
              <optgroup key={f.id} label={known(f.name)}>
                {sides.filter((s) => s.type.familyId === f.id).map((s) => (
                  <option key={key(s)} value={key(s)}>{reads(s)}</option>
                ))}
              </optgroup>
            ))}
            <option value={NEW}>{t('New type…')}</option>
          </select>
        </>
      )}
      <span className="label">{t('With')}</span>
      <EntryPicker label={t('Change the linked entry')} placeholder={mainName(linked, lang)} classes={other(side)} exclude={[entry.id, linked.id]} onPick={(e) => relate(side, e)} />
      {!fits && <small className="error">{t('“{name}” doesn’t usually link to this. Choose another entry, or allow it under Relation types on the map.', { name: reads(side) })}</small>}
      <span className="label">{t('Begins')}</span>
      <MomentField label={t('Begins')} value={relation.start} onChange={(start) => patch({ start })} />
      <span className="label">{t('Ends')}</span>
      <MomentField label={t('Ends')} value={relation.end} onChange={(end) => patch({ end })} />
      <label className="check">
        <input type="checkbox" checked={!!relation.secret} onChange={(e) => patch({ secret: e.target.checked })} />
        {t('Secret from the world')}
      </label>
      <button
        className="text danger"
        onClick={() => store.change((w) => ({ ...w, relations: w.relations.filter((r) => r.id !== relation.id) }), t('Removed the relation.'))}
      >
        {t('Remove relation')}
      </button>
    </div>
  )
}
