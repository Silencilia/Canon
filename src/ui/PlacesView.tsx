import { useState } from 'react'
import { blankMap } from '../data/atlas'
import { relationsOf } from '../data/derive'
import { placeText } from '../data/copy'
import { formName } from '../data/forms'
import { addGroup, assignMention, descriptionOf, formOf, groupAt, stagedIn, withGroups, type Staged } from '../data/staging'
import type { ClassId } from '../data/taxonomy'
import { classOf, isParticular, mainName, type Entry, type StagedGroup } from '../data/types'
import { t } from '../i18n'
import { Connections, Relations } from './Connections'
import { useCanon, usePreference } from './context'
import { CopyButton } from './CopyButton'
import { EntryFacts } from './EntryFacts'
import { EntryHead } from './EntryHead'
import { EntryImage } from './EntryImage'
import { EntryTree } from './EntryTree'
import { Icon } from './Icon'
import { EntryChip } from './pickers'
import { BodyField } from './Writing'

const PLACE_CLASS: ClassId[] = ['place']

/** The stage sets of the story: what each looks like, who and what is in it, and what happens there. */
export function PlacesView() {
  const { store, world, place } = useCanon()
  const open = store.get(place.entryId) ?? world.entries.find((e) => classOf(world, e) === 'place')
  return (
    <div className="entries-view">
      <PlacesNav currentId={open?.id} />
      <main className="page" key={open?.id}>
        {open ? <PlacePage entry={open} /> : <p className="quiet">{t('No places yet. A place is a stage set: its pictures, and the characters and items that its description puts there.')}</p>}
      </main>
    </div>
  )
}

/** The maps, and below them every place. A place can be dragged from here onto the open map. */
export function PlacesNav({ currentId, mapId }: { currentId?: string; mapId?: string }) {
  const { store, world, go, lang } = useCanon()
  const newMap = () => {
    const map = blankMap(lang === 'zh' ? '世界地图' : 'World map')
    store.add('maps', map)
    go({ view: 'map', mapId: map.id, entryId: undefined })
  }
  return (
    <nav className="tree" aria-label={t('Places')}>
      <div className="tree-top">
        <button onClick={newMap}>{t('New map')}</button>
        <button onClick={() => go({ entryId: store.createBlank(store.firstType('place')).id })}>{t('New place')}</button>
      </div>
      <div className="map-list">
        {world.maps.map((m) => (
          <button key={m.id} className="item" aria-current={(m.id === mapId && !currentId) || undefined} onClick={() => go({ view: 'map', mapId: m.id, entryId: undefined })}>
            <Icon name="map" size={16} />
            {m.name || t('Untitled map')}
          </button>
        ))}
      </div>
      <EntryTree currentId={currentId} classes={PLACE_CLASS} />
    </nav>
  )
}

function PlacePage({ entry }: { entry: Entry }) {
  const { store, world, go, lang } = useCanon()
  const [characters, setCharacters] = usePreference('copy-characters', true)
  const [items, setItems] = usePreference('copy-items', true)
  const cast = stagedIn(world, entry, 'character', lang)
  const props = stagedIn(world, entry, 'artifact', lang)
  const include = { characters: characters && cast.length > 0, items: items && props.length > 0 }
  return (
    <article className="entry place">
      <div className="place-head">
        <EntryHead entry={entry}>
          {cast.length > 0 && (
            <label className="check" title={t('Adds the full text of each involved character, in its form and number here')}>
              <input type="checkbox" checked={characters} onChange={(e) => setCharacters(e.target.checked)} />
              {t('Include characters')}
            </label>
          )}
          {props.length > 0 && (
            <label className="check" title={t('Adds the full text of each item in the description')}>
              <input type="checkbox" checked={items} onChange={(e) => setItems(e.target.checked)} />
              {t('Include items')}
            </label>
          )}
          <CopyButton
            key={`${lang}-${include.characters}-${include.items}`}
            title={t('Copies the place as a prompt for an image model or a brief for an artist')}
            text={() => placeText(store.world, store.get(entry.id)!, lang, include)}
          />
        </EntryHead>
        <EntryImage entry={entry} board />
      </div>
      <div className="entry-main">
        <BodyField
          key={lang}
          of={entry}
          in="entries"
          selfId={entry.id}
          label={t('Text of {name}', { name: mainName(entry, lang) })}
          placeholder={t('Describe the stage: what it looks like, who is there and what they are doing. Characters and items that you link appear beside the text.')}
        />
        <button
          className="text danger"
          onClick={() => {
            store.deleteEntry(entry.id, t('Deleted {name}.', { name: mainName(entry, lang) }))
            go({ entryId: undefined })
          }}
        >
          {t('Delete this place')}
        </button>
      </div>
      <aside className="entry-side">
        <section className="staging">
          <h3>{t('Involved characters')}</h3>
          {cast.map((s) => <StagedEntry key={s.entry.id} place={entry} staged={s} />)}
          {!cast.length && <p className="quiet">{t('Nobody yet. Link a character in the description, and it appears here.')}</p>}
        </section>
        {props.length > 0 && (
          <section className="staging">
            <h3>{t('Items')}</h3>
            {props.map((s) => <StagedEntry key={s.entry.id} place={entry} staged={s} />)}
          </section>
        )}
        <Connections entry={entry} />
        <Earlier entry={entry} />
      </aside>
    </article>
  )
}

/** One character or thing that the description links to, with how many there are and in which form. */
function StagedEntry({ place, staged: { entry, groups, mentions } }: { place: Entry; staged: Staged }) {
  const { store, world, lang } = useCanon()
  const generic = !isParticular(world, entry)
  const forms = entry.forms ?? []
  const save = (change: (groups: StagedGroup[]) => StagedGroup[], undoLabel?: string) => {
    const now = store.get(place.id)!
    // Something unique shows one group, but keeps any others it had while it was generic.
    store.updateEntry(place.id, withGroups(now, entry.id, change(now.staged?.[entry.id] ?? groups)), undoLabel)
  }
  const patch = (id: string, more: Partial<StagedGroup>) => save((all) => all.map((g) => (g.id === id ? { ...g, ...more } : g)))
  const name = mainName(entry, lang)
  const groupName = (group: StagedGroup) => {
    const form = formOf(entry, group)
    const what = form ? formName(form, forms.indexOf(form), lang) : t('Group {n}', { n: groups.indexOf(group) + 1 })
    return group.count === 'plural' ? t('{name}, several', { name: what }) : `${what} × ${group.count ?? 1}`
  }
  const assign = (nth: number, group: string) => {
    const { from, body } = descriptionOf(store.get(place.id)!, lang)
    if (body) store.replaceBody(place.id, assignMention(body, entry.id, nth, group), from)
  }
  return (
    <div className="staged">
      <p className="staged-name">
        <EntryChip entry={entry} />
        {!generic && <small className="quiet" title={t('To have several of them here, turn off Unique on its own page.')}>{t('unique')}</small>}
      </p>
      {(generic || forms.length > 0) &&
        groups.map((group) => (
          <div key={group.id} className="staged-group">
            {forms.length > 0 && (
              <select aria-label={t('Form of {name}', { name })} value={formOf(entry, group)!.id} onChange={(e) => patch(group.id, { formId: e.target.value })}>
                {forms.map((f, i) => <option key={f.id} value={f.id}>{formName(f, i, lang)}</option>)}
              </select>
            )}
            {generic && (
              <>
                {group.count !== 'plural' && <Count label={t('Number of {name}', { name })} value={group.count ?? 1} onChange={(count) => patch(group.id, { count })} />}
                <label className="check" title={t('More than one, without an exact number')}>
                  <input type="checkbox" checked={group.count === 'plural'} onChange={(e) => patch(group.id, { count: e.target.checked ? 'plural' : undefined })} />
                  {t('Plural')}
                </label>
              </>
            )}
            {groups.length > 1 && (
              <button className="remove" aria-label={t('Remove {name}', { name: groupName(group) })} onClick={() => save((all) => all.filter((g) => g.id !== group.id), t('Removed {name}.', { name: groupName(group) }))}>
                <Icon name="close" size={12} />
              </button>
            )}
          </div>
        ))}
      {generic && (
        <button className="text" onClick={() => save((all) => addGroup(all, forms.length > 1 ? { formId: (forms.find((f) => !all.some((g) => formOf(entry, g) === f)) ?? forms[0]).id } : {}))}>
          {forms.length > 1 ? t('Add another form') : t('Add another group')}
        </button>
      )}
      {groups.length > 1 && (
        <div className="mentions">
          <small className="quiet">{t('Who is meant in the description')}</small>
          {mentions.map((m) => (
            <label key={m.nth}>
              <span>{m.before}<b>{m.label}</b>{m.after}</span>
              <select value={groupAt(groups, m.group).id} onChange={(e) => assign(m.nth, e.target.value)}>
                {groups.map((g) => <option key={g.id} value={g.id}>{groupName(g)}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

/** A whole number from 1 up. The field may be empty while it is being typed in. */
function Count({ label, value, onChange }: { label: string; value: number; onChange(n: number): void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type="number"
      min={1}
      step={1}
      aria-label={label}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value)
        const n = e.target.valueAsNumber
        if (Number.isInteger(n) && n > 0) onChange(n)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

/** Dates and relations from when places were entries like any other. They still count elsewhere, so they can be seen and removed here. */
function Earlier({ entry }: { entry: Entry }) {
  const { world } = useCanon()
  if (!entry.start && !entry.end && !relationsOf(world, entry.id).length) return null
  return (
    <details className="earlier">
      <summary>{t('Earlier dates and relations')}</summary>
      <div className="fields">
        <EntryFacts entry={entry} />
      </div>
      <Relations entry={entry} />
    </details>
  )
}
