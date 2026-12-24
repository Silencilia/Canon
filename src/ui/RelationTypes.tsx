import { useState } from 'react'
import { isMutual, type RelationFamily, type RelationType } from '../data/relationKinds'
import { CLASSES, ENTITY_CLASSES, type ClassId } from '../data/taxonomy'
import { useCanon } from './context'
import { Icon } from './Icon'

/** Names a new relation type without leaving the entry it is needed for. */
export function NewRelationType({ words, from, familyId, onCreate, onCancel }: { words: string; from: ClassId[]; familyId?: string; onCreate(type: RelationType): void; onCancel(): void }) {
  const { store, world } = useCanon()
  const families = world.relationFamilies
  return (
    <form
      className="new-relation-type"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const forward = String(data.get('forward')).trim()
        if (!forward) return
        const inverse = String(data.get('inverse')).trim() || forward
        const type: RelationType = { id: crypto.randomUUID(), familyId: String(data.get('family')), forward, inverse, from, to: ENTITY_CLASSES }
        store.add('relationTypes', type)
        onCreate(type)
      }}
    >
      <label>
        Reads as
        <input name="forward" required autoFocus defaultValue={words} placeholder="sworn to" />
      </label>
      <label>
        From the other side
        <input name="inverse" placeholder="The same words" />
      </label>
      <label>
        Class
        <select name="family" defaultValue={familyId ?? families.at(-1)!.id}>
          {families.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
      </label>
      <p>
        <button type="submit">Create</button>
        <button type="button" className="text" onClick={onCancel}>Cancel</button>
      </p>
    </form>
  )
}

/** Every relation type and class in this world, beside the map. */
export function RelationTypes({ onClose }: { onClose(): void }) {
  const { store, world } = useCanon()
  const [open, setOpen] = useState<string | null>(null)
  const addType = (familyId: string) => {
    const type: RelationType = { id: crypto.randomUUID(), familyId, forward: 'new relation', inverse: 'new relation', from: ENTITY_CLASSES, to: ENTITY_CLASSES }
    store.add('relationTypes', type)
    setOpen(type.id)
  }
  return (
    <aside className="peek relation-types" aria-label="Relation types">
      <button className="close" aria-label="Close relation types" onClick={onClose}>
        <Icon name="close" size={16} />
      </button>
      <h2 className="peek-title">Relation types</h2>
      {world.relationFamilies.map((f) => (
        <Family key={f.id} family={f}>
          {world.relationTypes.filter((t) => t.familyId === f.id).map((t) => (
            <div key={t.id} className="relation-type">
              <button className="row" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>
                <span>{isMutual(t) ? t.forward : `${t.forward} / ${t.inverse}`}</span>
                <small>{world.relations.filter((r) => r.typeId === t.id).length || ''}</small>
              </button>
              {open === t.id && <TypeForm type={t} />}
            </div>
          ))}
          <button className="text" onClick={() => addType(f.id)}>Add a type</button>
        </Family>
      ))}
      <button onClick={() => store.add('relationFamilies', { id: crypto.randomUUID(), name: 'New class', colour: (world.relationFamilies.length % 8) + 1 })}>New class of relations</button>
    </aside>
  )
}

function Family({ family, children }: { family: RelationFamily; children: React.ReactNode }) {
  const { store, world } = useCanon()
  const next = world.relationFamilies.findLast((f) => f.id !== family.id)
  const remove = () => {
    const used = world.relationTypes.some((t) => t.familyId === family.id)
    store.change(
      (w) => ({
        ...w,
        relationFamilies: w.relationFamilies.filter((f) => f.id !== family.id),
        relationTypes: w.relationTypes.map((t) => (t.familyId === family.id ? { ...t, familyId: next!.id } : t)),
      }),
      `Removed ${family.name}.${used ? ` Its types are now under ${next!.name}.` : ''}`,
    )
  }
  return (
    <section data-colour={family.colour}>
      <div className="family-head">
        <button
          className="swatch"
          aria-label={`Change the colour of ${family.name}`}
          title="Change colour"
          onClick={() => store.patch('relationFamilies', family.id, { colour: (family.colour % 8) + 1 })}
        />
        <input aria-label="Name of this class" value={family.name} onChange={(e) => store.patch('relationFamilies', family.id, { name: e.target.value })} />
        {next && (
          <button className="text danger" aria-label={`Remove ${family.name}`} onClick={remove}>
            Remove
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

function TypeForm({ type }: { type: RelationType }) {
  const { store, world } = useCanon()
  const [moveTo, setMoveTo] = useState('')
  const patch = (p: Partial<RelationType>) => store.patch('relationTypes', type.id, p)
  const mutual = isMutual(type)
  const uses = world.relations.filter((r) => r.typeId === type.id).length
  const classes = (side: 'from' | 'to', label: string) => (
    <fieldset>
      <legend>{label}</legend>
      {ENTITY_CLASSES.map((c) => (
        <label key={c} className="check">
          <input
            type="checkbox"
            checked={type[side].includes(c)}
            onChange={(e) => patch({ [side]: ENTITY_CLASSES.filter((x) => (x === c ? e.target.checked : type[side].includes(x))) })}
          />
          {CLASSES[c].name}
        </label>
      ))}
    </fieldset>
  )
  return (
    <div className="type-form">
      <label>
        Reads as
        <input value={type.forward} onChange={(e) => patch({ forward: e.target.value, ...(mutual && { inverse: e.target.value }) })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={mutual} onChange={(e) => patch({ inverse: e.target.checked ? type.forward : `${type.forward} (reverse)` })} />
        Reads the same both ways
      </label>
      {!mutual && (
        <label>
          From the other side
          <input value={type.inverse} onChange={(e) => patch({ inverse: e.target.value })} />
        </label>
      )}
      <label>
        Class
        <select value={type.familyId} onChange={(e) => patch({ familyId: e.target.value })}>
          {world.relationFamilies.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
      </label>
      {classes('from', 'Starts from')}
      {classes('to', 'Links to')}
      {type.to.includes('group') && (
        <label className="check">
          <input type="checkbox" checked={!!type.inside} onChange={(e) => patch({ inside: e.target.checked || undefined })} />
          Draw inside the group on the map
        </label>
      )}
      {uses > 0 && (
        <label>
          When removed, its {uses === 1 ? 'relation' : `${uses} relations`}
          <select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
            <option value="">will be removed too</option>
            {world.relationTypes.filter((t) => t.id !== type.id).map((t) => (
              <option key={t.id} value={t.id}>become “{t.forward}”</option>
            ))}
          </select>
        </label>
      )}
      <button className="text danger" onClick={() => store.deleteRelationType(type.id, moveTo || undefined)}>Remove this type</button>
    </div>
  )
}
