import { known, t } from '../i18n'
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
        {t('Reads as')}
        <input name="forward" required autoFocus defaultValue={words} placeholder={t('sworn to')} />
      </label>
      <label>
        {t('From the other side')}
        <input name="inverse" placeholder={t('The same words')} />
      </label>
      <label>
        {t('Class')}
        <select name="family" defaultValue={familyId ?? families.at(-1)!.id}>
          {families.map((f) => (
            <option key={f.id} value={f.id}>{known(f.name)}</option>
          ))}
        </select>
      </label>
      <p>
        <button type="submit">{t('Create')}</button>
        <button type="button" className="text" onClick={onCancel}>{t('Cancel')}</button>
      </p>
    </form>
  )
}

/** Every relation type and class in this world, beside the map. */
export function RelationTypes({ onClose }: { onClose(): void }) {
  const { store, world } = useCanon()
  const [open, setOpen] = useState<string | null>(null)
  const addType = (familyId: string) => {
    const type: RelationType = { id: crypto.randomUUID(), familyId, forward: t('new relation'), inverse: t('new relation'), from: ENTITY_CLASSES, to: ENTITY_CLASSES }
    store.add('relationTypes', type)
    setOpen(type.id)
  }
  return (
    <aside className="peek relation-types" aria-label={t('Relation types')}>
      <button className="close" aria-label={t('Close relation types')} onClick={onClose}>
        <Icon name="close" size={16} />
      </button>
      <h2 className="peek-title">{t('Relation types')}</h2>
      {world.relationFamilies.map((f) => (
        <Family key={f.id} family={f}>
          {world.relationTypes.filter((t) => t.familyId === f.id).map((t) => (
            <div key={t.id} className="relation-type">
              <button className="row" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>
                <span>{isMutual(t) ? known(t.forward) : `${known(t.forward)} / ${known(t.inverse)}`}</span>
                <small>{world.relations.filter((r) => r.typeId === t.id).length || ''}</small>
              </button>
              {open === t.id && <TypeForm type={t} />}
            </div>
          ))}
          <button className="text" onClick={() => addType(f.id)}>{t('Add a type')}</button>
        </Family>
      ))}
      <button onClick={() => store.add('relationFamilies', { id: crypto.randomUUID(), name: t('New class'), colour: (world.relationFamilies.length % 8) + 1 })}>{t('New class of relations')}</button>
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
      used
        ? t('Removed {name}. Its types are now under {other}.', { name: known(family.name), other: known(next!.name) })
        : t('Removed {name}.', { name: known(family.name) }),
    )
  }
  return (
    <section data-colour={family.colour}>
      <div className="family-head">
        <button
          className="swatch"
          aria-label={t('Change the colour of {name}', { name: known(family.name) })}
          title={t('Change colour')}
          onClick={() => store.patch('relationFamilies', family.id, { colour: (family.colour % 8) + 1 })}
        />
        <input aria-label={t('Name of this class')} value={known(family.name)} onChange={(e) => store.patch('relationFamilies', family.id, { name: e.target.value })} />
        {next && (
          <button className="text danger" aria-label={t('Remove {name}', { name: known(family.name) })} onClick={remove}>
            {t('Remove')}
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
          {t(CLASSES[c].name)}
        </label>
      ))}
    </fieldset>
  )
  return (
    <div className="type-form">
      <label>
        {t('Reads as')}
        <input value={known(type.forward)} onChange={(e) => patch({ forward: e.target.value, ...(mutual && { inverse: e.target.value }) })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={mutual} onChange={(e) => patch({ inverse: e.target.checked ? type.forward : t('{name} (reverse)', { name: type.forward }) })} />
        {t('Reads the same both ways')}
      </label>
      {!mutual && (
        <label>
          {t('From the other side')}
          <input value={known(type.inverse)} onChange={(e) => patch({ inverse: e.target.value })} />
        </label>
      )}
      <label>
        {t('Class')}
        <select value={type.familyId} onChange={(e) => patch({ familyId: e.target.value })}>
          {world.relationFamilies.map((f) => (
            <option key={f.id} value={f.id}>{known(f.name)}</option>
          ))}
        </select>
      </label>
      {classes('from', t('Starts from'))}
      {classes('to', t('Links to'))}
      {type.to.includes('group') && (
        <label className="check">
          <input type="checkbox" checked={!!type.inside} onChange={(e) => patch({ inside: e.target.checked || undefined })} />
          {t('Draw inside the group on the map')}
        </label>
      )}
      {uses > 0 && (
        <label>
          {uses === 1 ? t('When removed, its relation') : t('When removed, its {n} relations', { n: uses })}
          <select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
            <option value="">{t('will be removed too')}</option>
            {world.relationTypes.filter((x) => x.id !== type.id).map((x) => (
              <option key={x.id} value={x.id}>{t('become “{name}”', { name: known(x.forward) })}</option>
            ))}
          </select>
        </label>
      )}
      <button className="text danger" onClick={() => store.deleteRelationType(type.id, moveTo || undefined)}>{t('Remove this type')}</button>
    </div>
  )
}
